import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, LineChart, Line, ResponsiveContainer } from 'recharts'
import { Card } from '../components'
import { AlertTriangle, TrendingUp, CheckCircle, DollarSign, Wallet, HandCoins, ShoppingCart } from 'lucide-react'
import { api, asArray, authHeaders } from '../utils/api'

const statusTone = (value) => {
  const status = String(value || '').toLowerCase()
  if (['отримано', 'завершено', 'завершен'].includes(status)) return 'green'
  if (['прийнято', 'новий'].includes(status)) return 'blue'
  return 'orange'
}
const isCompletedOrder = (order) => statusTone(order.status) === 'green'
const isActiveOrder = (order) => !isCompletedOrder(order) && String(order.status || '').toLowerCase() !== 'скасовано'

const money = (value) => `${Number(value || 0).toLocaleString('uk-UA')} грн`

export default function Dashboard({ token }) {
  const [orders, setOrders] = useState([])
  const [expensesList, setExpensesList] = useState([])
  const [products, setProducts] = useState([])
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadDashboard = async () => {
      setError('')
      try {
        const [ordersRes, statsRes, expensesRes, productsRes] = await Promise.all([
          api.get('orders.php', authHeaders(token)),
          api.get('stats.php', authHeaders(token)),
          api.get('expenses.php', authHeaders(token)),
          api.get('products.php', authHeaders(token))
        ])
        setOrders(asArray(ordersRes.data))
        setStats(statsRes.data)
        setExpensesList(asArray(expensesRes.data))
        setProducts(asArray(productsRes.data))
      } catch {
        setError('Не вдалося оновити огляд. Спробуйте ще раз.')
      } finally {
        setLoading(false)
      }
    }
    Promise.resolve().then(loadDashboard)
  }, [token])

  const completedOrderRows = orders.filter(isCompletedOrder)
  const totalSum = stats?.totalSum ?? completedOrderRows.reduce((sum, order) => sum + Number(order.sum || 0), 0)
  const salaryPaid = Number(stats?.salaryPaid || 0)
  const manualExpenses = Number(stats?.expenses || 0) - salaryPaid
  const profit = Number(stats?.profit ?? (totalSum - manualExpenses - salaryPaid))
  const completedOrders = stats?.completedOrders ?? orders.filter(order => statusTone(order.status) === 'green').length
  const inProgressOrders = orders.filter(isActiveOrder).length
  const chartData = Object.values(completedOrderRows.reduce((months, order) => {
    const key = String(order.date || '').slice(0, 7)
    if (!key) return months
    months[key] ??= { key, date: new Date(`${key}-01T00:00:00`).toLocaleDateString('uk-UA', { month: 'short', year: '2-digit' }), sum: 0, count: 0 }
    months[key].sum += Number(order.sum || 0)
    months[key].count += 1
    return months
  }, {})).sort((a, b) => a.key.localeCompare(b.key))
  const tooltipStyle = { background: '#121a2b', border: '1px solid rgba(148,163,184,.18)', borderRadius: 8, color: '#fff' }
  const salaryByUser = stats?.salaryByUser || []
  const mySalary = stats?.mySalary
  const actionItems = useMemo(() => {
    const activeOrders = orders.filter(isActiveOrder)
    const missingDelivery = activeOrders.filter(order => !order.shippingPhone && !order.phone).length
    const missingAddress = activeOrders.filter(order => {
      if (order.deliveryMethod === 'pickup') return !order.pickupPoint
      if (order.deliveryMethod === 'ukr_post') return !order.ukrPostBranch
      return !order.novaPostBranch
    }).length
    const unpaidExpenses = expensesList.filter(item => item.status !== 'paid').length
    const lowStock = products.filter(item => Number(item.quantity || 0) <= 3).length
    return [
      missingDelivery ? { title: 'Замовлення без телефону', value: missingDelivery, text: 'перевірити контакти для відправки' } : null,
      missingAddress ? { title: 'Не заповнена доставка', value: missingAddress, text: 'додати відділення або самовивіз' } : null,
      unpaidExpenses ? { title: 'Неоплачені витрати', value: unpaidExpenses, text: 'закрити або уточнити платежі' } : null,
      lowStock ? { title: 'Низький залишок', value: lowStock, text: 'товари з кількістю 3 або менше' } : null,
      Number(stats?.salaryUnpaid || 0) > 0 ? { title: 'Зарплата до виплати', value: money(stats?.salaryUnpaid), text: 'перейти у вкладку зарплати' } : null
    ].filter(Boolean)
  }, [expensesList, orders, products, stats])

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">За весь час</p>
          <h2>Огляд продажів</h2>
        </div>
      </div>

      <div className="grid stats-grid">
        <Card title="Оборот завершених" value={money(totalSum)} hint={`${completedOrders} замовлень`} icon={DollarSign} color="blue" />
        <Card title="Витрати" value={money(manualExpenses)} hint="як на сторінці «Витрати»" icon={Wallet} color="red" />
        <Card title="Зарплата виплачена" value={money(salaryPaid)} hint="як на сторінці «Зарплата»" icon={HandCoins} color="purple" />
        <Card title="Прибуток" value={money(profit)} hint="оборот − витрати − виплачена ЗП" icon={TrendingUp} color={profit >= 0 ? 'green' : 'red'} />
        <Card title="У роботі" value={inProgressOrders} hint="ще не отримані клієнтом" icon={ShoppingCart} color="orange" />
      </div>

      {error && <div className="alert">{error}</div>}

      {Number(mySalary?.ordersCount) > 0 && (
        <section className="card">
          <h3>Мій заробіток</h3>
          <div className="grid stats-grid" style={{ marginTop: 16 }}>
            <Card title="Нараховано" value={money(mySalary.earned)} icon={HandCoins} color="purple" />
            <Card title="Виплачено" value={money(mySalary.paid)} icon={CheckCircle} color="green" />
            <Card title="Очікує виплати" value={money(mySalary.unpaid)} icon={Wallet} color="orange" />
            <Card title="Мої замовлення" value={mySalary.ordersCount} icon={ShoppingCart} color="blue" />
          </div>
        </section>
      )}

      {actionItems.length > 0 && (
        <section className="card">
          <div className="section-header">
            <div>
              <p className="eyebrow">Контроль</p>
              <h3>Що потребує уваги</h3>
            </div>
          </div>
          <div className="attention-grid">
            {actionItems.map(item => (
              <div className="attention-item" key={item.title}>
                <AlertTriangle size={20} />
                <div>
                  <strong>{item.title}</strong>
                  <span>{item.value} · {item.text}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid two-grid">
        <section className="card">
          <h3>Виручка по місяцях</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData}>
              <XAxis dataKey="date" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" tickFormatter={(value) => Number(value).toLocaleString('uk-UA')} />
              <Tooltip contentStyle={tooltipStyle} formatter={(value) => money(value)} />
              <Bar dataKey="sum" name="Виручка" fill="#38bdf8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>
        <section className="card">
          <h3>Динаміка замовлень</h3>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={chartData}>
              <XAxis dataKey="date" stroke="#94a3b8" />
              <YAxis stroke="#94a3b8" allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Line type="monotone" dataKey="count" name="Завершено замовлень" stroke="#34d399" strokeWidth={3} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </section>
      </div>

      <section className="card">
        <h3>Заробіток команди</h3>
        <div className="table-wrap" style={{ marginTop: 16 }}>
          <table>
            <thead><tr><th>Користувач</th><th>Замовлень</th><th>Нараховано</th><th>Виплачено</th><th>До виплати</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan="5">Завантаження...</td></tr>}
              {!loading && salaryByUser.length === 0 && <tr><td colSpan="5">Нарахувань поки немає</td></tr>}
              {salaryByUser.map(user => (
                <tr key={user.id}>
                  <td data-label="Користувач">{user.login}</td>
                  <td data-label="Замовлень">{user.ordersCount}</td>
                  <td data-label="Нараховано">{money(user.earned)}</td>
                  <td data-label="Виплачено">{money(user.paid)}</td>
                  <td data-label="До виплати"><span className={`status ${user.unpaid > 0 ? 'orange' : 'green'}`}>{money(user.unpaid)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h3>Останні замовлення</h3>
        <div className="table-wrap" style={{ marginTop: 16 }}>
          <table>
            <thead><tr><th>Дата</th><th>Клієнт</th><th>Товари</th><th>Сума</th><th>Прийняв</th><th>Зарплата</th><th>Статус</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan="7">Завантаження...</td></tr>}
              {!loading && orders.length === 0 && <tr><td colSpan="7">Замовлень поки немає</td></tr>}
              {orders.slice(0, 8).map(order => (
                <tr key={order.id}>
                  <td data-label="Дата">{order.date}</td>
                  <td data-label="Клієнт">{order.client}</td>
                  <td data-label="Товари">{order.product}</td>
                  <td data-label="Сума">{order.sumLabel || money(order.sum)}</td>
                  <td data-label="Прийняв">{order.acceptedByLogin || '-'}</td>
                  <td data-label="Зарплата">{money(order.cod)} <span className={`status ${order.salaryStatus === 'paid' ? 'green' : 'orange'}`}>{order.salaryStatus === 'paid' ? 'Виплачено' : 'Не виплачено'}</span></td>
                  <td data-label="Статус"><span className={`status ${statusTone(order.status)}`}>{order.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
