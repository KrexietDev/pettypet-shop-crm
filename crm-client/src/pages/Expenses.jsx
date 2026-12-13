import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle, Clock3, Search, Wallet } from 'lucide-react'
import { Card, Modal, Table } from '../components'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'

const emptyExpense = {
  date: new Date().toISOString().slice(0, 10),
  title: '',
  category: '',
  amount: '',
  status: 'unpaid',
  userId: '',
  payee: '',
  note: ''
}

const CATEGORIES_STORAGE_KEY = 'crm.expenseCategories'

const loadStoredCategories = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(CATEGORIES_STORAGE_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter(Boolean) : []
  } catch {
    return []
  }
}

export default function Expenses({ token }) {
  const [expenses, setExpenses] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formData, setFormData] = useState(emptyExpense)
  const [categories, setCategories] = useState(loadStoredCategories)
  const [showNewCategory, setShowNewCategory] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')

  const loadExpenses = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [expensesRes, usersRes] = await Promise.all([
        api.get('expenses.php', authHeaders(token)),
        api.get('users.php', authHeaders(token))
      ])
      setExpenses(asArray(expensesRes.data))
      setUsers(asArray(usersRes.data))
    } catch {
      setError('Не вдалося завантажити витрати')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => { Promise.resolve().then(loadExpenses) }, [loadExpenses])

  const allCategories = useMemo(() => {
    const fromExpenses = expenses.map(item => item.category).filter(Boolean)
    return Array.from(new Set([...categories, ...fromExpenses])).sort((a, b) => a.localeCompare(b, 'uk'))
  }, [categories, expenses])

  const addCategory = (name) => {
    const value = name.trim()
    if (!value) return
    setCategories(prev => {
      if (prev.includes(value)) return prev
      const next = [...prev, value]
      localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(next))
      return next
    })
    setFormData(prev => ({ ...prev, category: value }))
    setNewCategory('')
    setShowNewCategory(false)
  }

  const months = useMemo(() => {
    const sums = {}
    expenses.forEach(item => {
      const key = String(item.date || '').slice(0, 7)
      if (key) sums[key] = (sums[key] || 0) + Number(item.amount || 0)
    })
    return Object.entries(sums).sort(([a], [b]) => b.localeCompare(a))
  }, [expenses])

  const filteredExpenses = useMemo(() => {
    const query = search.trim().toLowerCase()
    return expenses.filter(item => {
      const inSearch = !query || [item.title, item.category, item.payee, item.userLogin, item.note]
        .some(value => String(value || '').toLowerCase().includes(query))
      const inStatus = statusFilter === 'all' || (statusFilter === 'paid') === (item.status === 'paid')
      const inMonth = monthFilter === 'all' || String(item.date || '').startsWith(monthFilter)
      const inCategory = categoryFilter === 'all' || (item.category || '') === categoryFilter
      return inSearch && inStatus && inMonth && inCategory
    })
  }, [expenses, search, statusFilter, monthFilter, categoryFilter])

  const total = filteredExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0)
  const paid = filteredExpenses.filter(item => item.status === 'paid').reduce((sum, item) => sum + Number(item.amount || 0), 0)
  const unpaid = total - paid

  const handleAdd = () => { setEditingId(null); setFormData({ ...emptyExpense, date: new Date().toISOString().slice(0, 10) }); setFormError(''); setShowModal(true) }
  const handleEdit = (expense) => {
    setEditingId(expense.id)
    setFormData({ ...emptyExpense, ...expense, userId: expense.userId || '' })
    setFormError('')
    setShowModal(true)
  }
  const handleDelete = async (id) => {
    if (!await confirmDialog('Видалити витрату?')) return
    try {
      await api.delete(`expenses.php?id=${id}`, authHeaders(token))
      toast('Витрату видалено')
      await loadExpenses()
    } catch {
      toast('Не вдалося видалити витрату', 'error')
    }
  }
  const handleSave = async () => {
    if (!String(formData.title || '').trim()) return setFormError('Вкажіть, за що платимо')
    if (!(Number(String(formData.amount).replace(',', '.')) > 0)) return setFormError('Вкажіть суму більше нуля')
    setSaving(true)
    setFormError('')
    try {
      if (editingId) await api.put('expenses.php', { ...formData, id: editingId }, authHeaders(token))
      else await api.post('expenses.php', formData, authHeaders(token))
      setShowModal(false)
      toast(editingId ? 'Витрату оновлено' : 'Витрату створено')
      await loadExpenses()
    } catch (err) {
      setFormError(err.response?.data?.error || 'Не вдалося зберегти витрату')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Фінанси</p>
          <h2>Витрати</h2>
          <p className="muted">Облік оплат, боргів і витрат команди.</p>
        </div>
        <button onClick={handleAdd} className="btn-primary">Нова витрата</button>
      </div>

      <div className="grid stats-grid">
        <Card title="Усього витрат" value={`${total.toLocaleString('uk-UA')} грн`} icon={Wallet} color="red" />
        <Card title="Оплачено" value={`${paid.toLocaleString('uk-UA')} грн`} icon={CheckCircle} color="green" />
        <Card title="Не оплачено" value={`${unpaid.toLocaleString('uk-UA')} грн`} icon={Clock3} color="orange" />
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="card">
        <div className="clients-toolbar toolbar-4">
          <label className="field">
            <span className="label">Пошук</span>
            <span className="input-wrap">
              <Search size={18} />
              <input value={search} onChange={e => setSearch(e.target.value)} className="input-field has-icon" placeholder="Назва, категорія, кому, примітки" />
            </span>
          </label>
          <label className="field">
            <span className="label">Статус оплати</span>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="input-field">
              <option value="all">Усі</option>
              <option value="unpaid">Не оплачено</option>
              <option value="paid">Оплачено</option>
            </select>
          </label>
          <label className="field">
            <span className="label">Місяць</span>
            <select value={monthFilter} onChange={e => setMonthFilter(e.target.value)} className="input-field">
              <option value="all">Усі місяці</option>
              {months.map(([key, sum]) => (
                <option key={key} value={key}>
                  {new Date(`${key}-01T00:00:00`).toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' })} — {sum.toLocaleString('uk-UA')} грн
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="label">Категорія</span>
            <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="input-field">
              <option value="all">Усі категорії</option>
              <option value="">Без категорії</option>
              {allCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          </label>
        </div>
        <Table
          columns={[
            { key: 'date', label: 'Дата' },
            { key: 'title', label: 'Назва' },
            { key: 'category', label: 'Категорія' },
            { key: 'amount', label: 'Сума', render: (value, row) => row.amountLabel || `${Number(value || 0).toLocaleString('uk-UA')} грн` },
            { key: 'status', label: 'Статус', render: (value) => <span className={`status ${value === 'paid' ? 'green' : 'orange'}`}>{value === 'paid' ? 'Оплачено' : 'Не оплачено'}</span> },
            { key: 'payee', label: 'Кому', render: (value, row) => row.userLogin || value || '-' },
            { key: 'note', label: 'Примітки' }
          ]}
          data={filteredExpenses}
          loading={loading}
          emptyText={expenses.length ? 'Нічого не знайдено — змініть пошук або фільтр' : 'Витрат поки немає — додайте першу кнопкою «Нова витрата»'}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      </section>

      <Modal isOpen={showModal} title={editingId ? 'Редагувати витрату' : 'Нова витрата'} onClose={() => setShowModal(false)}>
        <div className="settings-form">
          <div className="form-grid">
            <label className="field"><span className="label">Дата</span><input type="date" value={formData.date || ''} onChange={e => setFormData({ ...formData, date: e.target.value })} className="input-field" /></label>
            <label className="field"><span className="label">Сума, грн</span><input placeholder="0" inputMode="decimal" value={formData.amount} onChange={e => setFormData({ ...formData, amount: e.target.value })} className="input-field" /></label>
            <label className="field"><span className="label">Назва</span><input placeholder="За що платимо" value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} className="input-field" /></label>
            <label className="field">
              <span className="label">Категорія</span>
              {showNewCategory ? (
                <div className="field-inline">
                  <input
                    autoFocus
                    placeholder="Назва нової категорії"
                    value={newCategory}
                    onChange={e => setNewCategory(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCategory(newCategory) } }}
                    className="input-field"
                  />
                  <button type="button" onClick={() => addCategory(newCategory)} className="btn-secondary">Додати</button>
                  <button type="button" onClick={() => { setShowNewCategory(false); setNewCategory('') }} className="btn-secondary">Скасувати</button>
                </div>
              ) : (
                <select
                  value={formData.category || ''}
                  onChange={e => {
                    if (e.target.value === '__new__') { setShowNewCategory(true); return }
                    setFormData({ ...formData, category: e.target.value })
                  }}
                  className="input-field"
                >
                  <option value="">Без категорії</option>
                  {allCategories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                  <option value="__new__">+ Нова категорія</option>
                </select>
              )}
            </label>
            <label className="field"><span className="label">Статус оплати</span><select value={formData.status} onChange={e => setFormData({ ...formData, status: e.target.value })} className="input-field">
              <option value="unpaid">Не оплачено</option>
              <option value="paid">Оплачено</option>
            </select></label>
            <label className="field"><span className="label">Кому з команди</span><select value={formData.userId || ''} onChange={e => setFormData({ ...formData, userId: e.target.value, payee: '' })} className="input-field">
              <option value="">Без привʼязки до користувача</option>
              {users.map(user => <option key={user.id} value={user.id}>{user.login}</option>)}
            </select></label>
          </div>
          <label className="field"><span className="label">Або кому/за що оплата</span><input placeholder="Отримувач поза командою" value={formData.payee || ''} onChange={e => setFormData({ ...formData, payee: e.target.value, userId: '' })} className="input-field" /></label>
          <label className="field"><span className="label">Примітки</span><input placeholder="Додатковий контекст" value={formData.note || ''} onChange={e => setFormData({ ...formData, note: e.target.value })} className="input-field" /></label>
          {formError && <div className="alert">{formError}</div>}
          <div className="form-actions">
            <button onClick={handleSave} disabled={saving} className="btn-primary">{saving ? 'Зберігаю...' : 'Зберегти'}</button>
            <button onClick={() => setShowModal(false)} className="btn-secondary">Скасувати</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
