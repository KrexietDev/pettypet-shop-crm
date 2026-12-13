import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle, HandCoins, ReceiptText, Wallet } from 'lucide-react'
import { Card } from '../components'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'

const money = (value) => `${Number(value || 0).toLocaleString('uk-UA')} грн`
const isCompletedOrder = (order) => ['отримано', 'завершено', 'завершен'].includes(String(order.status || '').toLowerCase())

export default function Salary({ token }) {
  const [orders, setOrders] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [paying, setPaying] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [ordersRes, usersRes] = await Promise.all([
        api.get('orders.php', authHeaders(token)),
        api.get('users.php', authHeaders(token))
      ])
      setOrders(asArray(ordersRes.data))
      setUsers(asArray(usersRes.data))
    } catch {
      setError('Не вдалося завантажити виплати')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    Promise.resolve().then(loadData)
  }, [loadData])

  const salaryGroups = useMemo(() => users.map(user => {
    const userOrders = orders.filter(order => Number(order.acceptedByUserId) === Number(user.id) && isCompletedOrder(order))
    const unpaidOrders = userOrders.filter(order => order.salaryStatus !== 'paid' && Number(order.cod || 0) > 0)
    return {
      ...user,
      ordersCount: userOrders.length,
      earned: userOrders.reduce((sum, order) => sum + Number(order.cod || 0), 0),
      paid: userOrders.filter(order => order.salaryStatus === 'paid').reduce((sum, order) => sum + Number(order.cod || 0), 0),
      unpaid: unpaidOrders.reduce((sum, order) => sum + Number(order.cod || 0), 0),
      unpaidOrders
    }
  }).filter(user => user.ordersCount > 0 || user.unpaid > 0), [orders, users])

  const totalEarned = salaryGroups.reduce((sum, user) => sum + user.earned, 0)
  const totalPaid = salaryGroups.reduce((sum, user) => sum + user.paid, 0)
  const totalUnpaid = salaryGroups.reduce((sum, user) => sum + user.unpaid, 0)
  const unpaidOrdersCount = salaryGroups.reduce((sum, user) => sum + user.unpaidOrders.length, 0)

  const payOrders = (orders) => api.post('salary-pay.php', { orderIds: orders.map((order) => order.id) }, authHeaders(token))

  const markSalaryPaid = async (order) => {
    const ok = await confirmDialog({
      message: `Відмітити виплату ${money(order.cod)} за замовлення №${order.id} (${order.client})?`,
      confirmLabel: 'Виплачено',
      tone: 'primary',
    })
    if (!ok) return
    setPaying(true)
    try {
      await payOrders([order])
      toast(`Виплату за замовлення №${order.id} відмічено`)
      await loadData()
    } catch {
      toast('Не вдалося відмітити виплату', 'error')
    } finally {
      setPaying(false)
    }
  }

  const markUserSalaryPaid = async (user) => {
    if (!user.unpaidOrders.length) return
    const ok = await confirmDialog({
      message: `Виплатити ${money(user.unpaid)} для ${user.login} (замовлень: ${user.unpaidOrders.length})?`,
      confirmLabel: 'Виплатити',
      tone: 'primary',
    })
    if (!ok) return
    setPaying(true)
    try {
      await payOrders(user.unpaidOrders)
      toast(`Виплачено ${money(user.unpaid)} для ${user.login}`)
      await loadData()
    } catch {
      toast('Не вдалося провести виплату', 'error')
      await loadData()
    } finally {
      setPaying(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Виплати</p>
          <h2>Зарплата</h2>
        </div>
      </div>

      <div className="grid stats-grid">
        <Card title="Нараховано" value={money(totalEarned)} icon={HandCoins} color="green" />
        <Card title="Виплачено" value={money(totalPaid)} icon={CheckCircle} color="blue" />
        <Card title="До виплати" value={money(totalUnpaid)} icon={Wallet} color="orange" />
        <Card title="Очікує замовлень" value={unpaidOrdersCount} icon={ReceiptText} color="purple" />
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="card salary-board">
        <div className="section-header">
          <div>
            <p className="eyebrow">Команда</p>
            <h3>Зарплата по прийнятих замовленнях</h3>
          </div>
        </div>
        <div className="salary-grid">
          {loading && <div className="empty-state">Завантаження...</div>}
          {!loading && salaryGroups.length === 0 && <div className="empty-state">Нарахувань поки немає</div>}
          {salaryGroups.map(user => (
            <div className="salary-card" key={user.id}>
              <div className="salary-card-head">
                <div>
                  <strong>{user.login}</strong>
                  <span>{user.ordersCount} замовлень</span>
                </div>
                <button className="btn-secondary" disabled={paying || !user.unpaidOrders.length} onClick={() => markUserSalaryPaid(user)}>
                  <CheckCircle size={16} /> Виплатити все
                </button>
              </div>
              <div className="salary-values">
                <span><small>Нараховано</small><b>{money(user.earned)}</b></span>
                <span><small>Виплачено</small><b>{money(user.paid)}</b></span>
                <span><small>До виплати</small><b>{money(user.unpaid)}</b></span>
              </div>
              <div className="salary-orders">
                {user.unpaidOrders.length > 0 && <div className="salary-note">Натисніть на замовлення, щоб відмітити виплату по ньому</div>}
                {user.unpaidOrders.map(order => (
                  <button key={order.id} className="salary-order" disabled={paying} title="Відмітити виплату за це замовлення" onClick={() => markSalaryPaid(order)}>
                    <span>#{order.id} · {order.client}</span>
                    <b>{money(order.cod)}</b>
                  </button>
                ))}
                {!user.unpaidOrders.length && <div className="salary-note">Усі виплати закриті</div>}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
