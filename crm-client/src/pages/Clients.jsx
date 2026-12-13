import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, Table, Modal } from '../components'
import { Users, Search, Star, AtSign, NotebookText, ShoppingCart } from 'lucide-react'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'

const money = (value) => `${Number(value || 0).toLocaleString('uk-UA')} грн`
const orderTone = (value) => {
  const status = String(value || '').toLowerCase()
  if (['отримано', 'завершено', 'завершен'].includes(status)) return 'green'
  if (['скасовано'].includes(status)) return 'red'
  if (['прийнято', 'новий', 'відправлено'].includes(status)) return 'blue'
  return 'orange'
}

const emptyClient = {
  name: '',
  phone: '',
  email: '',
  city: '',
  instagram: '',
  notes: '',
  is_favorite: 0,
}

const normalizeInstagramLink = (value) => {
  const handle = String(value || '').trim().replace(/^@/, '')
  return handle ? `https://instagram.com/${handle}` : ''
}

export default function ClientsPage({ token, onCreateOrder }) {
  const [clients, setClients] = useState([])
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formData, setFormData] = useState(emptyClient)
  const [search, setSearch] = useState('')
  const [cityFilter, setCityFilter] = useState('all')
  const [favoriteFilter, setFavoriteFilter] = useState('all')

  const loadClients = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('clients.php', authHeaders(token))
      setClients(asArray(res.data))
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося завантажити клієнтів')
    } finally {
      setLoading(false)
    }
  }, [token])

  const loadOrders = useCallback(async () => {
    try {
      const res = await api.get('orders.php', authHeaders(token))
      setOrders(asArray(res.data))
    } catch {
      // order history is optional here
    }
  }, [token])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadClients()
      loadOrders()
    })
  }, [loadClients, loadOrders])

  const clientOrders = useMemo(() => {
    if (!editingId) return []
    return orders
      .filter((order) => String(order.clientId) === String(editingId))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.id) - Number(a.id))
  }, [orders, editingId])

  const clientOrdersTotal = useMemo(
    () => clientOrders.reduce((sum, order) => sum + Number(order.sum || 0), 0),
    [clientOrders]
  )

  const cities = useMemo(() => {
    return [...new Set(clients.map(client => String(client.city || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'uk'))
  }, [clients])

  const filteredClients = useMemo(() => {
    const query = search.trim().toLowerCase()

    return clients.filter(client => {
      const inSearch = !query || [
        client.name,
        client.phone,
        client.email,
        client.city,
        client.instagram,
        client.notes,
      ].some(value => String(value || '').toLowerCase().includes(query))

      const inCity = cityFilter === 'all' || (client.city || '') === cityFilter
      const inFavorite = favoriteFilter === 'all'
        || (favoriteFilter === 'favorite' && Number(client.is_favorite) === 1)
        || (favoriteFilter === 'regular' && Number(client.is_favorite) !== 1)

      return inSearch && inCity && inFavorite
    })
  }, [clients, search, cityFilter, favoriteFilter])

  const favoriteCount = useMemo(() => clients.filter(client => Number(client.is_favorite) === 1).length, [clients])

  const handleAdd = () => {
    setEditingId(null)
    setFormData(emptyClient)
    setFormError('')
    setShowModal(true)
  }

  const handleEdit = (client) => {
    setEditingId(client.id)
    setFormData({
      ...emptyClient,
      ...client,
      is_favorite: Number(client.is_favorite) ? 1 : 0,
    })
    setFormError('')
    setShowModal(true)
  }

  const handleDelete = async (id) => {
    if (!await confirmDialog('Видалити клієнта? Історія його замовлень залишиться.')) return
    try {
      await api.delete(`clients.php?id=${id}`, authHeaders(token))
      toast('Клієнта видалено')
      await loadClients()
    } catch {
      toast('Не вдалося видалити клієнта', 'error')
    }
  }

  const handleSave = async () => {
    if (!String(formData.name || '').trim()) return setFormError("Вкажіть ім'я клієнта")
    const payload = { ...formData, is_favorite: Number(formData.is_favorite) ? 1 : 0 }
    setSaving(true)
    setFormError('')
    try {
      if (editingId) await api.put('clients.php', { ...payload, id: editingId }, authHeaders(token))
      else await api.post('clients.php', payload, authHeaders(token))
      setShowModal(false)
      toast(editingId ? 'Клієнта оновлено' : 'Клієнта створено')
      await loadClients()
    } catch (err) {
      setFormError(err.response?.data?.error || 'Не вдалося зберегти клієнта')
    } finally {
      setSaving(false)
    }
  }

  const toggleFavorite = async (client) => {
    const payload = {
      ...client,
      is_favorite: Number(client.is_favorite) ? 0 : 1,
    }
    try {
      await api.put('clients.php', payload, authHeaders(token))
      await loadClients()
    } catch {
      toast('Не вдалося змінити зірочку', 'error')
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">CRM</p>
          <h2>Клієнти</h2>
          <p className="muted">Контакти покупців, нотатки по них та база для швидкого оформлення замовлень.</p>
        </div>
        <button onClick={handleAdd} className="btn-primary">Новий клієнт</button>
      </div>

      <div className="grid stats-grid">
        <Card title="Усього клієнтів" value={clients.length} icon={Users} color="blue" />
        <Card title="В обраному" value={favoriteCount} icon={Star} color="orange" />
        <Card title="Після фільтрів" value={filteredClients.length} icon={Search} color="green" />
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="card">
        <div className="clients-toolbar">
          <label className="field">
            <span className="label">Пошук</span>
            <span className="input-wrap">
              <Search size={18} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="input-field has-icon"
                placeholder="Ім'я, телефон, email, місто, Instagram, нотатки"
              />
            </span>
          </label>

          <label className="field">
            <span className="label">Місто</span>
            <select value={cityFilter} onChange={e => setCityFilter(e.target.value)} className="input-field">
              <option value="all">Усі міста</option>
              {cities.map(city => <option key={city} value={city}>{city}</option>)}
            </select>
          </label>

          <label className="field">
            <span className="label">Тип клієнта</span>
            <select value={favoriteFilter} onChange={e => setFavoriteFilter(e.target.value)} className="input-field">
              <option value="all">Усі</option>
              <option value="favorite">Тільки зірочки</option>
              <option value="regular">Без зірочки</option>
            </select>
          </label>
        </div>

        <Table
          columns={[
            {
              key: 'is_favorite',
              label: '★',
              render: (val) => <span className={`favorite-indicator ${Number(val) ? 'active' : ''}`}>{Number(val) ? '★' : '☆'}</span>,
            },
            { key: 'id', label: 'ID' },
            { key: 'name', label: 'Імʼя' },
            {
              key: 'phone',
              label: 'Телефон',
              render: (val) => val ? <a href={`tel:${val}`} className="link">{val}</a> : '—',
            },
            {
              key: 'email',
              label: 'Email',
              render: (val) => val ? <a href={`mailto:${val}`} className="link">{val}</a> : '—',
            },
            {
              key: 'instagram',
              label: 'Instagram',
              render: (val) => val ? <a href={normalizeInstagramLink(val)} target="_blank" rel="noreferrer" className="link">@{String(val).replace(/^@/, '')}</a> : '—',
            },
            { key: 'city', label: 'Місто' },
            {
              key: 'notes',
              label: 'Нотатки',
              render: (val) => val ? <span className="note-preview" title={val}>{val}</span> : '—',
            },
          ]}
          data={filteredClients}
          loading={loading}
          emptyText={clients.length ? 'Нічого не знайдено — змініть пошук або фільтри' : 'Клієнтів поки немає — додайте першого кнопкою «Новий клієнт»'}
          onEdit={handleEdit}
          onDelete={handleDelete}
          actions={(row) => (
            <button
              onClick={() => toggleFavorite(row)}
              className={`icon-btn ${Number(row.is_favorite) ? 'favorite-btn active' : 'favorite-btn'}`}
              aria-label={Number(row.is_favorite) ? 'Прибрати з обраних' : 'Додати в обране'}
              title={Number(row.is_favorite) ? 'Прибрати з обраних' : 'Додати в обране'}
            >
              <Star size={16} fill={Number(row.is_favorite) ? 'currentColor' : 'none'} />
            </button>
          )}
        />
      </section>

      <Modal isOpen={showModal} title={editingId ? 'Редагувати клієнта' : 'Новий клієнт'} onClose={() => setShowModal(false)} size="lg">
        <div className="settings-form">
          <div className="form-section">
            <div className="section-title"><span>Основне</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Імʼя</span><input placeholder="Як звертатись до клієнта" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Телефон</span><input type="tel" placeholder="+380..." value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Email</span><input type="email" placeholder="mail@example.com" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Місто</span><input placeholder="Напр. Київ" value={formData.city} onChange={e => setFormData({ ...formData, city: e.target.value })} className="input-field" /></label>
            </div>
          </div>

          <div className="form-section">
            <div className="section-title">Комунікація</div>
            <label className="field">
              <span className="label">Instagram</span>
              <span className="input-wrap">
                <AtSign size={18} />
                <input
                  placeholder="@nickname або посилання"
                  value={formData.instagram}
                  onChange={e => setFormData({ ...formData, instagram: e.target.value })}
                  className="input-field has-icon"
                />
              </span>
            </label>
            <label className="field">
              <span className="label">Нотатки</span>
              <span className="input-wrap">
                <NotebookText size={18} />
                <textarea
                  placeholder="Що любить клієнт, коли нагадати про себе, що подарувати або як краще комунікувати"
                  value={formData.notes}
                  onChange={e => setFormData({ ...formData, notes: e.target.value })}
                  className="input-field has-icon textarea-field"
                />
              </span>
            </label>
          </div>

          <label className="favorite-toggle">
            <input
              type="checkbox"
              checked={Boolean(Number(formData.is_favorite))}
              onChange={e => setFormData({ ...formData, is_favorite: e.target.checked ? 1 : 0 })}
            />
            <span>Позначити зірочкою як важливого клієнта</span>
          </label>

          {editingId && (
            <div className="form-section">
              <div className="page-head">
                <div className="section-title order-items-title"><span>Історія замовлень</span></div>
                {onCreateOrder && (
                  <button
                    onClick={() => { setShowModal(false); onCreateOrder(formData) }}
                    className="btn-secondary"
                  >
                    <ShoppingCart size={16} />Нове замовлення
                  </button>
                )}
              </div>
              {clientOrders.length === 0 && <p className="muted form-hint">Замовлень поки немає</p>}
              {clientOrders.length > 0 && (
                <>
                  <div className="items-subtotal">
                    <span>{clientOrders.length} замовлень за весь час</span>
                    <strong>{money(clientOrdersTotal)}</strong>
                  </div>
                  <div className="client-orders">
                    {clientOrders.slice(0, 6).map((order) => (
                      <div className="client-order" key={order.id}>
                        <span className="client-order-date">{order.date || '—'}</span>
                        <span className="client-order-product">{order.product || '—'}</span>
                        <span className={`status ${orderTone(order.status)}`}>{order.status || '—'}</span>
                        <strong>{order.sumLabel || money(order.sum)}</strong>
                      </div>
                    ))}
                    {clientOrders.length > 6 && <p className="muted form-hint">…і ще {clientOrders.length - 6} у вкладці «Замовлення»</p>}
                  </div>
                </>
              )}
            </div>
          )}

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
