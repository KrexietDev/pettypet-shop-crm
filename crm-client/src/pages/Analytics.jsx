import { useCallback, useEffect, useMemo, useState } from 'react'
import ExcelJS from 'exceljs'
import {
  Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts'
import {
  ChevronLeft, ChevronRight, Download, HandCoins, ReceiptText, ShoppingCart, Wallet, Banknote, TrendingUp
} from 'lucide-react'
import { Card, Table } from '../components'
import { api, asArray, authHeaders } from '../utils/api'
import { toast } from '../utils/notify'

const money = (value) => `${Number(value || 0).toLocaleString('uk-UA', { maximumFractionDigits: 0 })} грн`
const isCompletedOrder = (order) => ['отримано', 'завершено', 'завершен'].includes(String(order.status || '').toLowerCase())
const pad2 = (n) => String(n).padStart(2, '0')
const toISO = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const formatUA = (iso) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}
const monthName = (key) => {
  const [year, month] = String(key || '').split('-').map(Number)
  if (!year || !month) return 'Без дати'
  return new Date(year, month - 1).toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' })
}

const PERIOD_OPTIONS = [
  { value: 'day', label: 'День' },
  { value: 'month', label: 'Місяць' },
  { value: 'year', label: 'Рік' },
  { value: 'custom', label: 'Довільний період' },
  { value: 'all', label: 'Весь час' },
]

const today = new Date()
const todayISO = toISO(today)

export default function Analytics({ token }) {
  const [orders, setOrders] = useState([])
  const [expenses, setExpenses] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)

  const [periodType, setPeriodType] = useState('month')
  const [dayValue, setDayValue] = useState(todayISO)
  const [monthValue, setMonthValue] = useState(todayISO.slice(0, 7))
  const [yearValue, setYearValue] = useState(String(today.getFullYear()))
  const [customFrom, setCustomFrom] = useState(`${todayISO.slice(0, 8)}01`)
  const [customTo, setCustomTo] = useState(todayISO)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const [ordersRes, expensesRes, usersRes] = await Promise.all([
          api.get('orders.php', authHeaders(token)),
          api.get('expenses.php', authHeaders(token)),
          api.get('users.php', authHeaders(token)),
        ])
        setOrders(asArray(ordersRes.data))
        setExpenses(asArray(expensesRes.data))
        setUsers(asArray(usersRes.data))
      } catch {
        setError('Не вдалося завантажити аналітику')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [token])

  const range = useMemo(() => {
    if (periodType === 'day') return { from: dayValue, to: dayValue }
    if (periodType === 'month') {
      const [y, m] = monthValue.split('-').map(Number)
      const lastDay = new Date(y, m, 0).getDate()
      return { from: `${monthValue}-01`, to: `${monthValue}-${pad2(lastDay)}` }
    }
    if (periodType === 'year') return { from: `${yearValue}-01-01`, to: `${yearValue}-12-31` }
    if (periodType === 'custom') return { from: customFrom, to: customTo }
    return { from: null, to: null }
  }, [periodType, dayValue, monthValue, yearValue, customFrom, customTo])

  const rangeLabel = useMemo(() => {
    if (periodType === 'day') return new Date(dayValue).toLocaleDateString('uk-UA', { day: '2-digit', month: 'long', year: 'numeric' })
    if (periodType === 'month') return monthName(monthValue)
    if (periodType === 'year') return `${yearValue} рік`
    if (periodType === 'custom') return `${formatUA(customFrom)} — ${formatUA(customTo)}`
    return 'Весь час'
  }, [periodType, dayValue, monthValue, yearValue, customFrom, customTo])

  const rangeFileLabel = useMemo(() => {
    if (periodType === 'day') return dayValue
    if (periodType === 'month') return monthValue
    if (periodType === 'year') return yearValue
    if (periodType === 'custom') return `${customFrom}_${customTo}`
    return 'all-time'
  }, [periodType, dayValue, monthValue, yearValue, customFrom, customTo])

  const inRange = useCallback((dateStr) => {
    if (!range.from) return true
    if (!dateStr) return false
    const d = String(dateStr).slice(0, 10)
    return d >= range.from && d <= range.to
  }, [range])

  const ordersInRange = useMemo(() => orders.filter(o => inRange(o.date)), [orders, inRange])
  const expensesInRange = useMemo(() => expenses.filter(e => inRange(e.date)), [expenses, inRange])
  const completedOrders = useMemo(() => ordersInRange.filter(isCompletedOrder), [ordersInRange])

  const revenue = completedOrders.reduce((sum, o) => sum + Number(o.sum || 0), 0)
  const revenuePaid = completedOrders.filter(o => o.paymentStatus === 'paid').reduce((sum, o) => sum + Number(o.sum || 0), 0)
  const revenueUnpaid = revenue - revenuePaid
  const salaryAccrued = completedOrders.reduce((sum, o) => sum + Number(o.cod || 0), 0)
  const salaryPaid = completedOrders.filter(o => o.salaryStatus === 'paid').reduce((sum, o) => sum + Number(o.cod || 0), 0)
  const salaryUnpaid = salaryAccrued - salaryPaid
  const averageCheck = completedOrders.length ? revenue / completedOrders.length : 0

  const expensesTotal = expensesInRange.reduce((sum, e) => sum + Number(e.amount || 0), 0)
  const expensesPaid = expensesInRange.filter(e => e.status === 'paid').reduce((sum, e) => sum + Number(e.amount || 0), 0)
  const expensesUnpaid = expensesTotal - expensesPaid

  const netProfit = revenue - expensesTotal - salaryAccrued
  const cashFlow = revenuePaid - expensesPaid - salaryPaid

  const expensesByCategory = useMemo(() => {
    const map = new Map()
    expensesInRange.forEach(e => {
      const key = (e.category || '').trim() || 'Без категорії'
      const cur = map.get(key) || { id: key, category: key, total: 0, paid: 0, count: 0 }
      cur.total += Number(e.amount || 0)
      cur.paid += e.status === 'paid' ? Number(e.amount || 0) : 0
      cur.count += 1
      map.set(key, cur)
    })
    return [...map.values()].map(row => ({ ...row, unpaid: row.total - row.paid })).sort((a, b) => b.total - a.total)
  }, [expensesInRange])

  const salaryByUser = useMemo(() => {
    return users
      .map(user => {
        const userOrders = completedOrders.filter(o => Number(o.acceptedByUserId) === Number(user.id))
        const accrued = userOrders.reduce((sum, o) => sum + Number(o.cod || 0), 0)
        const paid = userOrders.filter(o => o.salaryStatus === 'paid').reduce((sum, o) => sum + Number(o.cod || 0), 0)
        return { id: user.id, login: user.login, ordersCount: userOrders.length, accrued, paid, unpaid: accrued - paid }
      })
      .filter(row => row.ordersCount > 0)
      .sort((a, b) => b.accrued - a.accrued)
  }, [users, completedOrders])

  const granularity = useMemo(() => {
    let from = range.from, to = range.to
    if (!from) {
      const dates = [...ordersInRange.map(o => o.date), ...expensesInRange.map(e => e.date)].filter(Boolean).sort()
      if (!dates.length) return 'month'
      from = dates[0]
      to = dates[dates.length - 1]
    }
    const spanDays = (new Date(to) - new Date(from)) / 86400000
    if (spanDays <= 31) return 'day'
    if (spanDays <= 730) return 'month'
    return 'year'
  }, [range, ordersInRange, expensesInRange])

  const bucketKey = useCallback((dateStr) => {
    if (!dateStr) return 'Без дати'
    if (granularity === 'day') return String(dateStr).slice(0, 10)
    if (granularity === 'month') return String(dateStr).slice(0, 7)
    return String(dateStr).slice(0, 4)
  }, [granularity])
  const bucketLabel = useCallback((key) => {
    if (key === 'Без дати') return key
    if (granularity === 'day') return new Date(key).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' })
    if (granularity === 'month') return monthName(key)
    return key
  }, [granularity])

  const trendRows = useMemo(() => {
    const map = new Map()
    const ensure = (key) => {
      if (!map.has(key)) map.set(key, { key, label: bucketLabel(key), revenue: 0, expenses: 0, salary: 0, orders: 0 })
      return map.get(key)
    }
    completedOrders.forEach(o => {
      const row = ensure(bucketKey(o.date))
      row.revenue += Number(o.sum || 0)
      row.salary += Number(o.cod || 0)
      row.orders += 1
    })
    expensesInRange.forEach(e => {
      const row = ensure(bucketKey(e.date))
      row.expenses += Number(e.amount || 0)
    })
    return [...map.values()]
      .map(row => ({ ...row, profit: row.revenue - row.expenses - row.salary }))
      .sort((a, b) => a.key.localeCompare(b.key))
  }, [completedOrders, expensesInRange, bucketKey, bucketLabel])

  const shiftDay = (delta) => { const d = new Date(dayValue); d.setDate(d.getDate() + delta); setDayValue(toISO(d)) }
  const shiftMonth = (delta) => {
    const [y, m] = monthValue.split('-').map(Number)
    const d = new Date(y, m - 1 + delta, 1)
    setMonthValue(`${d.getFullYear()}-${pad2(d.getMonth() + 1)}`)
  }
  const shiftYear = (delta) => setYearValue(String(Number(yearValue) + delta))

  const exportExcel = async () => {
    setExporting(true)
    try {
      const wb = new ExcelJS.Workbook()
      wb.creator = 'CRM'
      wb.created = new Date()

      const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }
      const headerFont = { color: { argb: 'FFFFFFFF' }, bold: true, size: 11 }
      const zebraFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
      const thinBorder = { style: 'thin', color: { argb: 'FFCBD5E1' } }
      const money2 = '#,##0.00 "грн"'

      const styleHeader = (row, cols) => {
        row.height = 22
        row.eachCell(cell => {
          cell.fill = headerFill
          cell.font = headerFont
          cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
          cell.border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder }
        })
        void cols
      }

      const buildSheet = (name, columns, rows, options = {}) => {
        const sheet = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
        sheet.columns = columns
        styleHeader(sheet.getRow(1))
        rows.forEach((data, i) => {
          const row = sheet.addRow(data)
          row.eachCell(cell => { cell.border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder } })
          if (i % 2 === 1) row.eachCell(cell => { cell.fill = zebraFill })
          columns.forEach(col => { if (col.numFmt) row.getCell(col.key).numFmt = col.numFmt })
          if (options.boldKeys?.includes(data.key)) row.font = { bold: true }
        })
        if (rows.length) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } }
        return sheet
      }

      const summary = wb.addWorksheet('Зведення', { views: [{ state: 'frozen', ySplit: 1 }] })
      summary.columns = [
        { header: 'Показник', key: 'label', width: 38 },
        { header: 'Значення', key: 'value', width: 22 },
      ]
      styleHeader(summary.getRow(1))
      const summaryData = [
        { label: 'Період', value: rangeLabel, bold: true },
        { label: '', value: '' },
        { label: 'Дохід (завершені замовлення)', value: revenue, money: true, bold: true },
        { label: '  оплачено клієнтами', value: revenuePaid, money: true },
        { label: '  не оплачено клієнтами', value: revenueUnpaid, money: true },
        { label: 'Витрати', value: expensesTotal, money: true, bold: true },
        { label: '  оплачено', value: expensesPaid, money: true },
        { label: '  не оплачено', value: expensesUnpaid, money: true },
        { label: 'Зарплата нарахована', value: salaryAccrued, money: true, bold: true },
        { label: '  виплачено', value: salaryPaid, money: true },
        { label: '  до виплати', value: salaryUnpaid, money: true },
        { label: '', value: '' },
        { label: 'Чистий прибуток', value: netProfit, money: true, bold: true },
        { label: 'Рух грошей (фактично отримано − фактично сплачено)', value: cashFlow, money: true, bold: true },
        { label: '', value: '' },
        { label: 'Замовлень всього', value: ordersInRange.length, bold: true },
        { label: '  завершено', value: completedOrders.length },
        { label: 'Середній чек', value: averageCheck, money: true },
      ]
      summaryData.forEach(item => {
        const row = summary.addRow({ label: item.label, value: item.value })
        row.eachCell(cell => { cell.border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder } })
        if (item.money) row.getCell('value').numFmt = money2
        if (item.bold) row.font = { bold: true }
      })

      buildSheet('Динаміка', [
        { header: 'Період', key: 'label', width: 20 },
        { header: 'Дохід', key: 'revenue', width: 16, numFmt: money2 },
        { header: 'Витрати', key: 'expenses', width: 16, numFmt: money2 },
        { header: 'Зарплата', key: 'salary', width: 16, numFmt: money2 },
        { header: 'Прибуток', key: 'profit', width: 16, numFmt: money2 },
        { header: 'Замовлень', key: 'orders', width: 12 },
      ], trendRows)

      buildSheet('Замовлення', [
        { header: 'Дата', key: 'date', width: 12 },
        { header: 'Клієнт', key: 'client', width: 24 },
        { header: 'Товари', key: 'product', width: 34 },
        { header: 'Сума', key: 'sum', width: 14, numFmt: money2 },
        { header: 'Оплата клієнта', key: 'paymentStatusLabel', width: 16 },
        { header: 'Зарплата', key: 'cod', width: 14, numFmt: money2 },
        { header: 'Виплата ЗП', key: 'salaryStatusLabel', width: 14 },
        { header: 'Хто прийняв', key: 'acceptedByLogin', width: 16 },
        { header: 'Статус', key: 'status', width: 16 },
      ], ordersInRange.map(o => ({
        date: formatUA(o.date),
        client: o.client || '',
        product: o.product || '',
        sum: Number(o.sum || 0),
        paymentStatusLabel: o.paymentStatusLabel || '',
        cod: Number(o.cod || 0),
        salaryStatusLabel: o.salaryStatusLabel || '',
        acceptedByLogin: o.acceptedByLogin || '',
        status: o.status || '',
      })))

      buildSheet('Витрати', [
        { header: 'Дата', key: 'date', width: 12 },
        { header: 'Назва', key: 'title', width: 26 },
        { header: 'Категорія', key: 'category', width: 20 },
        { header: 'Сума', key: 'amount', width: 14, numFmt: money2 },
        { header: 'Статус', key: 'statusLabel', width: 14 },
        { header: 'Кому', key: 'who', width: 18 },
        { header: 'Примітки', key: 'note', width: 30 },
      ], expensesInRange.map(e => ({
        date: formatUA(e.date),
        title: e.title || '',
        category: e.category || '',
        amount: Number(e.amount || 0),
        statusLabel: e.statusLabel || (e.status === 'paid' ? 'Оплачено' : 'Не оплачено'),
        who: e.userLogin || e.payee || '',
        note: e.note || '',
      })))

      buildSheet('Витрати за категоріями', [
        { header: 'Категорія', key: 'category', width: 26 },
        { header: 'Сума', key: 'total', width: 16, numFmt: money2 },
        { header: 'Оплачено', key: 'paid', width: 16, numFmt: money2 },
        { header: 'Не оплачено', key: 'unpaid', width: 16, numFmt: money2 },
        { header: 'Кількість', key: 'count', width: 12 },
      ], expensesByCategory)

      buildSheet('Зарплата по співробітниках', [
        { header: 'Співробітник', key: 'login', width: 20 },
        { header: 'Замовлень', key: 'ordersCount', width: 12 },
        { header: 'Нараховано', key: 'accrued', width: 16, numFmt: money2 },
        { header: 'Виплачено', key: 'paid', width: 16, numFmt: money2 },
        { header: 'До виплати', key: 'unpaid', width: 16, numFmt: money2 },
      ], salaryByUser)

      const buffer = await wb.xlsx.writeBuffer()
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `analytics-${rangeFileLabel}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      toast('Не вдалося сформувати Excel', 'error')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Аналітика</p>
          <h2>Фінансовий звіт</h2>
          <p className="muted">Дохід, витрати, зарплата та прибуток за будь-який період.</p>
        </div>
        <div className="page-actions">
          <button onClick={exportExcel} className="btn-primary" disabled={exporting || loading}>
            <Download size={18} />{exporting ? 'Формування...' : 'Excel'}
          </button>
        </div>
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="card period-toolbar">
        <div className="period-tabs">
          {PERIOD_OPTIONS.map(opt => (
            <button key={opt.value} className={periodType === opt.value ? 'active' : ''} onClick={() => setPeriodType(opt.value)}>
              {opt.label}
            </button>
          ))}
        </div>
        <div className="period-controls">
          {periodType === 'day' && (
            <>
              <button className="icon-btn" onClick={() => shiftDay(-1)} aria-label="Попередній день"><ChevronLeft size={18} /></button>
              <input type="date" value={dayValue} onChange={e => setDayValue(e.target.value)} className="input-field" />
              <button className="icon-btn" onClick={() => shiftDay(1)} aria-label="Наступний день"><ChevronRight size={18} /></button>
            </>
          )}
          {periodType === 'month' && (
            <>
              <button className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="Попередній місяць"><ChevronLeft size={18} /></button>
              <input type="month" value={monthValue} onChange={e => setMonthValue(e.target.value)} className="input-field" />
              <button className="icon-btn" onClick={() => shiftMonth(1)} aria-label="Наступний місяць"><ChevronRight size={18} /></button>
            </>
          )}
          {periodType === 'year' && (
            <>
              <button className="icon-btn" onClick={() => shiftYear(-1)} aria-label="Попередній рік"><ChevronLeft size={18} /></button>
              <input type="number" value={yearValue} onChange={e => setYearValue(e.target.value)} className="input-field" style={{ width: 110 }} />
              <button className="icon-btn" onClick={() => shiftYear(1)} aria-label="Наступний рік"><ChevronRight size={18} /></button>
            </>
          )}
          {periodType === 'custom' && (
            <>
              <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="input-field" />
              <span className="muted">—</span>
              <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="input-field" />
            </>
          )}
          {periodType === 'custom' && customFrom > customTo && <span className="tone-red">Початок пізніше за кінець — даних не буде</span>}
          {periodType === 'all' && <span className="muted">Дані за весь час роботи</span>}
          <span className="period-label">{rangeLabel}</span>
        </div>
      </section>

      <div className="grid stats-grid">
        <Card title="Дохід" value={money(revenue)} icon={TrendingUp} color="blue" />
        <Card title="Витрати" value={money(expensesTotal)} icon={ReceiptText} color="red" />
        <Card title="Зарплата нарахована" value={money(salaryAccrued)} icon={HandCoins} color="purple" />
        <Card title="Чистий прибуток" value={money(netProfit)} hint="оборот − витрати − нарахована ЗП" icon={Wallet} color={netProfit >= 0 ? 'green' : 'red'} />
        <Card title="Замовлень" value={`${completedOrders.length} / ${ordersInRange.length}`} icon={ShoppingCart} color="blue" />
        <Card title="Середній чек" value={money(averageCheck)} icon={ReceiptText} color="orange" />
        <Card title="Рух грошей" value={money(cashFlow)} icon={Banknote} color={cashFlow >= 0 ? 'green' : 'orange'} />
      </div>

      <section className="card">
        <div className="section-header">
          <div>
            <p className="eyebrow">Графік</p>
            <h3>Дохід, витрати та прибуток</h3>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={320}>
          <ComposedChart data={trendRows}>
            <CartesianGrid stroke="rgba(148,163,184,.12)" vertical={false} />
            <XAxis dataKey="label" stroke="#94a3b8" />
            <YAxis stroke="#94a3b8" tickFormatter={(value) => Number(value).toLocaleString('uk-UA')} />
            <Tooltip contentStyle={{ background: '#121a2b', border: '1px solid rgba(148,163,184,.18)', borderRadius: 8, color: '#fff' }} formatter={(value) => money(value)} />
            <Legend />
            <Bar dataKey="revenue" name="Дохід" fill="#38bdf8" radius={[6, 6, 0, 0]} />
            <Bar dataKey="expenses" name="Витрати" fill="#fb7185" radius={[6, 6, 0, 0]} />
            <Line type="monotone" dataKey="profit" name="Прибуток" stroke="#34d399" strokeWidth={3} dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </section>

      <div className="grid two-grid">
        <section className="card">
          <div className="section-header">
            <div>
              <p className="eyebrow">Витрати</p>
              <h3>За категоріями</h3>
            </div>
          </div>
          <Table
            columns={[
              { key: 'category', label: 'Категорія' },
              { key: 'total', label: 'Сума', render: (v) => money(v) },
              { key: 'unpaid', label: 'Не оплачено', render: (v) => money(v) },
              { key: 'count', label: 'К-сть' },
            ]}
            data={expensesByCategory}
            loading={loading}
          />
        </section>

        <section className="card">
          <div className="section-header">
            <div>
              <p className="eyebrow">Команда</p>
              <h3>Зарплата по співробітниках</h3>
            </div>
          </div>
          <Table
            columns={[
              { key: 'login', label: 'Співробітник' },
              { key: 'accrued', label: 'Нараховано', render: (v) => money(v) },
              { key: 'unpaid', label: 'До виплати', render: (v) => money(v) },
              { key: 'ordersCount', label: 'Замовлень' },
            ]}
            data={salaryByUser}
            loading={loading}
          />
        </section>
      </div>

      <section className="card">
        <div className="section-header">
          <div>
            <p className="eyebrow">Таблиця</p>
            <h3>Підсумки по періодах</h3>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Період</th><th>Замовлень</th><th>Дохід</th><th>Витрати</th><th>Зарплата</th><th>Прибуток</th></tr></thead>
            <tbody>
              {loading && <tr><td colSpan="6">Завантаження...</td></tr>}
              {!loading && trendRows.length === 0 && <tr><td colSpan="6">Даних поки немає</td></tr>}
              {[...trendRows].reverse().map(row => (
                <tr key={row.key}>
                  <td data-label="Період">{row.label}</td>
                  <td data-label="Замовлень">{row.orders}</td>
                  <td data-label="Дохід">{money(row.revenue)}</td>
                  <td data-label="Витрати">{money(row.expenses)}</td>
                  <td data-label="Зарплата">{money(row.salary)}</td>
                  <td data-label="Прибуток"><span className={`status ${row.profit >= 0 ? 'green' : 'orange'}`}>{money(row.profit)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
