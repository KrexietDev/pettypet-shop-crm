import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BundleContents, Card, Modal } from '../components'
import { Download, FileText, Plus, Search, ShoppingCart, Trash2, TrendingUp, DollarSign, Pencil, Wallet, Mail, Phone, Truck, Star, AtSign, NotebookText } from 'lucide-react'
import html2canvas from 'html2canvas'
import jsPDF from 'jspdf'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'

const ORDER_STATUSES = ['Прийнято', 'В роботі', 'Відправлено', 'Отримано', 'Скасовано']

const blankItem = { productId: '', variantId: '', name: '', volume: '', qty: 1, price: '', discount: '' }

const emptyOrder = {
  date: new Date().toISOString().slice(0, 10),
  clientId: '',
  client: '',
  phone: '',
  email: '',
  city: '',
  instagram: '',
  clientNotes: '',
  clientFavorite: 0,
  deliveryMethod: 'nova_post',
  novaPostBranch: '',
  ukrPostBranch: '',
  pickupPoint: '',
  shippingPhone: '',
  shippingDetails: '',
  acceptedByUserId: '',
  items: [{ ...blankItem }],
  status: 'Прийнято',
  paymentStatus: 'unpaid',
  salaryStatus: 'unpaid',
  discountClient: '0%',
  discount: '10%',
  insurance: 'Так',
  orderSalary: '',
  note: '',
}

const money = (value) => `${Number(value || 0).toLocaleString('uk-UA')} грн`
const moneyValue = (value) => Number(String(value || '').replace(/\s/g, '').replace(/[^\d,.-]/g, '').replace(',', '.')) || 0
const pctValue = (value) => Number(String(value || '').replace(/[^\d.,-]/g, '').replace(',', '.')) || 0
const itemGross = (item) => moneyValue(item.qty || 1) * moneyValue(item.price || 0)
const lineTotal = (item) => itemGross(item) - discountAmount(item.discount, itemGross(item))
const orderTotal = (items = []) => items.reduce((sum, item) => sum + lineTotal(item), 0)
const discountAmount = (value, total) => {
  const raw = String(value || '').trim()
  if (!raw) return 0
  const amount = raw.includes('%') ? total * pctValue(raw) / 100 : moneyValue(raw)
  return Math.min(total, Math.max(0, amount))
}
const invoiceItems = (invoice) => invoice?.items?.length ? invoice.items : [{ name: invoice?.product, qty: 1, price: invoice?.sum, total: invoice?.sum }]
const paymentLabel = (value) => value === 'paid' ? 'Оплачено' : 'Не оплачено'
const salaryLabel = (value) => value === 'paid' ? 'Виплачено' : 'Не виплачено'
const deliveryLabel = (value) => ({
  nova_post: 'Нова пошта',
  ukr_post: 'Укрпошта',
  pickup: 'Самовивіз',
})[value] || 'Нова пошта'

const deliveryAddress = (order) => {
  if (order.deliveryMethod === 'ukr_post') return order.ukrPostBranch || 'Укрпошта не вказана'
  if (order.deliveryMethod === 'pickup') return order.pickupPoint || 'Самовивіз не вказано'
  return order.novaPostBranch || 'Нова пошта не вказана'
}

const formatDate = (value) => {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('uk-UA')
}

const toneByStatus = (value) => {
  const status = String(value || '').toLowerCase()
  if (['отримано', 'завершено', 'завершен'].includes(status)) return 'green'
  if (['прийнято', 'новий'].includes(status)) return 'blue'
  if (['відправлено'].includes(status)) return 'blue'
  if (['скасовано'].includes(status)) return 'red'
  return 'orange'
}

const isCompletedOrder = (order) => toneByStatus(order.status) === 'green'

export default function OrdersPage({ token, draftClient, onDraftConsumed }) {
  const [orders, setOrders] = useState([])
  const [clients, setClients] = useState([])
  const [products, setProducts] = useState([])
  const [users, setUsers] = useState([])
  const [clientQuery, setClientQuery] = useState('')
  const [productQuery, setProductQuery] = useState('')
  const [activeItemIndex, setActiveItemIndex] = useState(0)
  const [listQuery, setListQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sortBy, setSortBy] = useState('date_desc')
  const [limit, setLimit] = useState(30)
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [invoice, setInvoice] = useState(null)
  const [invoiceEditing, setInvoiceEditing] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formData, setFormData] = useState(emptyOrder)
  const invoiceRef = useRef(null)

  const loadOrders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('orders.php', authHeaders(token))
      setOrders(asArray(res.data))
    } catch {
      setError('Не вдалося завантажити замовлення')
    } finally {
      setLoading(false)
    }
  }, [token])

  const loadLookups = useCallback(async () => {
    const [clientsRes, productsRes, usersRes] = await Promise.all([
      api.get('clients.php', authHeaders(token)),
      api.get('products.php', authHeaders(token)),
      api.get('users.php', authHeaders(token)),
    ])
    setClients(asArray(clientsRes.data))
    setProducts(asArray(productsRes.data))
    setUsers(asArray(usersRes.data))
  }, [token])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadOrders()
      loadLookups().catch(() => {})
    })
  }, [loadOrders, loadLookups])

  useEffect(() => {
    if (!draftClient) return
    Promise.resolve().then(() => {
      setEditingId(null)
      setFormData({
        ...emptyOrder,
        items: [{ ...blankItem }],
        clientId: draftClient.id || '',
        client: draftClient.name || '',
        phone: draftClient.phone || '',
        email: draftClient.email || '',
        city: draftClient.city || '',
        instagram: draftClient.instagram || '',
        clientNotes: draftClient.notes || '',
        clientFavorite: Number(draftClient.is_favorite) ? 1 : 0,
      })
      setClientQuery(draftClient.name || '')
      setProductQuery('')
      setActiveItemIndex(0)
      setFormError('')
      setShowModal(true)
      onDraftConsumed?.()
    })
  }, [draftClient, onDraftConsumed])

  const filteredClients = useMemo(() => {
    const q = clientQuery.trim().toLowerCase()
    return (
      q
        ? clients.filter((client) => [client.name, client.phone, client.email, client.city, client.instagram, client.notes].some((value) => String(value || '').toLowerCase().includes(q)))
        : clients
    ).slice(0, 8)
  }, [clients, clientQuery])

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase()
    return (q ? products.filter((product) => [product.name, product.category, product.price, ...(Array.isArray(product.variants) ? product.variants.map((variant) => variant?.label) : [])].some((value) => String(value || '').toLowerCase().includes(q))) : products).slice(0, 8)
  }, [products, productQuery])

  const productForItem = (item) => products.find((product) => String(product.id) === String(item.productId)) || null
  const variantsForItem = (item) => {
    const product = productForItem(item)
    return Array.isArray(product?.variants) ? product.variants.filter((variant) => variant?.label) : []
  }

  const resetForm = () => {
    setFormData({ ...emptyOrder, items: [{ ...blankItem }] })
    setClientQuery('')
    setProductQuery('')
    setActiveItemIndex(0)
    setFormError('')
  }

  const handleAdd = () => {
    setEditingId(null)
    resetForm()
    setShowModal(true)
  }

  const handleEdit = (order) => {
    const items = Array.isArray(order.items) && order.items.length
      ? order.items
      : [{ productId: order.productId || '', variantId: '', name: order.product, volume: '', qty: 1, price: order.sum || '' }]

    const autoOrderSalary = order.insurance === 'Так' ? Number(order.sum || 0) * pctValue(order.discount) / 100 : 0
    const manualSalary = Math.abs(Number(order.cod || 0) - autoOrderSalary) > 0.01 ? String(order.cod) : ''
    setEditingId(order.id)
    setFormData({
      ...emptyOrder,
      ...order,
      paymentStatus: order.paymentStatus || 'unpaid',
      salaryStatus: order.salaryStatus || 'unpaid',
      deliveryMethod: order.deliveryMethod || 'nova_post',
      novaPostBranch: order.novaPostBranch || '',
      ukrPostBranch: order.ukrPostBranch || '',
      pickupPoint: order.pickupPoint || '',
      shippingPhone: order.shippingPhone || order.phone || '',
      shippingDetails: order.shippingDetails || '',
      acceptedByUserId: order.acceptedByUserId || '',
      orderSalary: manualSalary,
      items,
    })
    setClientQuery(order.client || '')
    setProductQuery('')
    setActiveItemIndex(0)
    setFormError('')
    setShowModal(true)
  }

  const handleDelete = async (id) => {
    if (!await confirmDialog(`Видалити замовлення №${id}? Цю дію не можна скасувати.`)) return
    try {
      await api.delete(`orders.php?id=${id}`, authHeaders(token))
      toast('Замовлення видалено')
      await loadOrders()
    } catch {
      toast('Не вдалося видалити замовлення', 'error')
    }
  }

  const patchOrder = async (order, patch, message) => {
    const nextOrder = { ...order, ...patch }
    setOrders((current) => current.map((item) => item.id === order.id ? nextOrder : item))
    try {
      await api.put('orders.php', { ...nextOrder, id: order.id }, authHeaders(token))
      toast(message)
      await loadOrders()
    } catch {
      toast('Не вдалося оновити замовлення', 'error')
      await loadOrders()
    }
  }

  const updateOrderStatus = (order, status) => patchOrder(order, { status }, `Замовлення №${order.id}: ${status}`)
  const togglePayment = (order) => {
    const paymentStatus = order.paymentStatus === 'paid' ? 'unpaid' : 'paid'
    return patchOrder(order, { paymentStatus }, `Замовлення №${order.id}: ${paymentLabel(paymentStatus).toLowerCase()}`)
  }

  const updateItem = (index, patch) => {
    const items = formData.items.map((item, idx) => idx === index ? { ...item, ...patch } : item)
    setFormData({ ...formData, items })
  }

  const addItem = () => {
    setFormData({ ...formData, items: [...formData.items, { ...blankItem }] })
    setActiveItemIndex(formData.items.length)
    setProductQuery('')
  }

  const removeItem = (index) => {
    const items = formData.items.filter((_, idx) => idx !== index)
    setFormData({ ...formData, items: items.length ? items : [{ ...blankItem }] })
    setActiveItemIndex(0)
  }

  const selectClient = (client) => {
    setFormData({
      ...formData,
      clientId: client.id,
      client: client.name,
      phone: client.phone || '',
      email: client.email || '',
      city: client.city || '',
      instagram: client.instagram || '',
      clientNotes: client.notes || '',
      clientFavorite: Number(client.is_favorite) ? 1 : 0,
    })
    setClientQuery(client.name)
  }

  const selectProduct = (index, product) => {
    const defaultVariant = Array.isArray(product.variants) ? product.variants.find((variant) => variant?.label) : null
    updateItem(index, {
      productId: product.id,
      variantId: defaultVariant?.id || '',
      name: product.name,
      volume: defaultVariant?.label || '',
      price: defaultVariant?.price || product.price || '',
    })
    setProductQuery('')
  }

  const ensureClient = async () => {
    if (formData.clientId || !String(formData.client || '').trim()) return formData.clientId
    const res = await api.post('clients.php', {
      name: formData.client,
      phone: formData.phone,
      email: formData.email,
      city: formData.city,
      instagram: formData.instagram,
      notes: formData.clientNotes,
      is_favorite: formData.clientFavorite,
    }, authHeaders(token))
    await loadLookups()
    return res.data.id
  }

  const handleSave = async () => {
    if (!String(formData.client || '').trim()) {
      setFormError("Вкажіть ім'я клієнта")
      return
    }
    const validItems = formData.items.filter((item) => String(item.name || '').trim() !== '')
    if (!validItems.length) {
      setFormError('Додайте хоча б один товар із назвою')
      return
    }
    setSaving(true)
    setFormError('')
    setError('')
    try {
      const clientId = await ensureClient()
      const basePayload = { ...formData }
      delete basePayload.cod
      const payload = { ...basePayload, clientId, items: validItems, sum: currentTotal }
      if (String(formData.orderSalary || '').trim() !== '') {
        payload.orderSalary = formData.orderSalary
      } else {
        delete payload.orderSalary
      }
      if (editingId) await api.put('orders.php', { ...payload, id: editingId }, authHeaders(token))
      else await api.post('orders.php', payload, authHeaders(token))
      setShowModal(false)
      toast(editingId ? 'Замовлення оновлено' : 'Замовлення створено')
      await loadOrders()
    } catch {
      setFormError('Не вдалося зберегти замовлення. Перевірте з\'єднання і спробуйте ще раз')
    } finally {
      setSaving(false)
    }
  }

  const saveInvoicePdf = async () => {
    if (!invoiceRef.current || !invoice) return
    const canvas = await html2canvas(invoiceRef.current, {
      scale: 2,
      backgroundColor: '#ffffff',
      onclone: (doc) => doc.querySelector('.invoice-sheet')?.classList.remove('is-editing'),
    })
    const imgData = canvas.toDataURL('image/png')
    const pdf = new jsPDF('p', 'mm', 'a4')
    const pageWidth = pdf.internal.pageSize.getWidth()
    const imgWidth = pageWidth - 20
    const imgHeight = (canvas.height * imgWidth) / canvas.width
    pdf.addImage(imgData, 'PNG', 10, 10, imgWidth, imgHeight)
    pdf.save(`nakladna-${invoice.id}.pdf`)
  }

  const visibleOrders = useMemo(() => {
    const q = listQuery.trim().toLowerCase()
    const filtered = orders.filter((order) => {
      if (statusFilter && String(order.status || 'Прийнято') !== statusFilter) return false
      if (!q) return true
      return [order.client, order.product, order.phone, order.shippingPhone, order.email, order.city, order.novaPostBranch, order.ukrPostBranch, order.note, order.id]
        .some((value) => String(value || '').toLowerCase().includes(q))
    })
    return filtered.sort((a, b) => {
      if (sortBy === 'date_asc') return String(a.date || '').localeCompare(String(b.date || '')) || Number(a.id) - Number(b.id)
      if (sortBy === 'sum_desc') return Number(b.sum || 0) - Number(a.sum || 0)
      if (sortBy === 'sum_asc') return Number(a.sum || 0) - Number(b.sum || 0)
      return String(b.date || '').localeCompare(String(a.date || '')) || Number(b.id) - Number(a.id)
    })
  }, [orders, listQuery, statusFilter, sortBy])

  const completedOrders = orders.filter(isCompletedOrder)
  const totalSum = completedOrders.reduce((sum, order) => sum + Number(order.sum || 0), 0)
  const unpaidSalary = completedOrders.filter((order) => order.salaryStatus !== 'paid').reduce((sum, order) => sum + Number(order.cod || 0), 0)
  const inWork = orders.filter((order) => toneByStatus(order.status) !== 'green').length
  const currentSubtotal = orderTotal(formData.items)
  const currentDiscount = discountAmount(formData.discountClient, currentSubtotal)
  const currentTotal = Math.max(0, currentSubtotal - currentDiscount)
  const autoSalary = formData.insurance === 'Так' ? currentTotal * pctValue(formData.discount) / 100 : 0
  const currentSalary = String(formData.orderSalary || '').trim() !== '' ? moneyValue(formData.orderSalary) : autoSalary
  const invItems = invoice ? invoiceItems(invoice) : []
  const invGross = invItems.reduce((sum, item) => sum + itemGross(item), 0)
  const invSubtotal = orderTotal(invItems)
  const invOrderDiscount = discountAmount(invoice?.discountClient, invSubtotal)
  const invDiscount = invGross - invSubtotal + invOrderDiscount
  const invHasDiscount = invDiscount > 0.005
  const invRatio = invSubtotal > 0 ? invOrderDiscount / invSubtotal : 0
  const closeInvoice = () => { setInvoice(null); setInvoiceEditing(false) }

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Продажі</p>
          <h2>Замовлення</h2>
        </div>
        <div className="page-actions">
          <span className="input-wrap">
            <Search size={18} />
            <input
              value={listQuery}
              onChange={(e) => { setListQuery(e.target.value); setLimit(30) }}
              className="input-field has-icon"
              placeholder="Пошук: клієнт, товар, телефон..."
            />
          </span>
          <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setLimit(30) }} className="input-field status-filter" aria-label="Фільтр за статусом">
            <option value="">Всі статуси</option>
            {ORDER_STATUSES.map(status => <option key={status}>{status}</option>)}
          </select>
          <select value={sortBy} onChange={(e) => { setSortBy(e.target.value); setLimit(30) }} className="input-field" aria-label="Сортування">
            <option value="date_desc">Спочатку нові</option>
            <option value="date_asc">Спочатку старі</option>
            <option value="sum_desc">Сума: більша</option>
            <option value="sum_asc">Сума: менша</option>
          </select>
          <button onClick={handleAdd} className="btn-primary"><Plus size={16} />Нове замовлення</button>
        </div>
      </div>

      <div className="grid stats-grid">
        <Card title="Усього замовлень" value={orders.length} icon={ShoppingCart} color="blue" />
        <Card title="Оборот" value={money(totalSum)} icon={DollarSign} color="green" />
        <Card title="У роботі" value={inWork} icon={TrendingUp} color="orange" />
        <Card title="До виплати" value={money(unpaidSalary)} icon={Wallet} color="purple" />
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="orders-list">
        {loading && <div className="empty-state">Завантаження...</div>}
        {!loading && orders.length === 0 && <div className="empty-state">Даних поки немає</div>}
        {!loading && orders.length > 0 && visibleOrders.length === 0 && <div className="empty-state">Нічого не знайдено за фільтрами</div>}
        {visibleOrders.slice(0, limit).map((order) => (
          <article className={`order-card tone-${toneByStatus(order.status)}`} key={order.id}>
            <div className="order-main">
              <div className="order-date">
                <strong>{String(order.date || '').slice(8, 10) || '-'}</strong>
                <span>{String(order.date || '').slice(0, 7)}</span>
              </div>
              <div className="order-info">
                <button type="button" className="order-title order-title-btn" onClick={() => handleEdit(order)}>{order.product}</button>
                <div className="order-meta">
                  <span>{order.client}</span>
                  <span className="meta-chip"><Truck size={14} />{deliveryLabel(order.deliveryMethod)}</span>
                  <span>{deliveryAddress(order)}</span>
                  {order.shippingPhone && <span className="meta-chip"><Phone size={14} />{order.shippingPhone}</span>}
                  {order.email && <span className="meta-chip"><Mail size={14} />{order.email}</span>}
                </div>
              </div>
            </div>
            <div className="order-badges">
              <select
                value={order.status || 'Прийнято'}
                onChange={(e) => updateOrderStatus(order, e.target.value)}
                className={`status-select ${toneByStatus(order.status)}`}
                aria-label="Статус замовлення"
              >
                {ORDER_STATUSES.map(status => <option key={status}>{status}</option>)}
              </select>
              <button
                type="button"
                onClick={() => togglePayment(order)}
                className={`status status-toggle ${order.paymentStatus === 'paid' ? 'green' : 'orange'}`}
                title={order.paymentStatus === 'paid' ? 'Позначити як не оплачене' : 'Позначити як оплачене'}
              >
                {paymentLabel(order.paymentStatus)}
              </button>
            </div>
            <div className="order-money">
              <strong>{order.sumLabel || money(order.sum)}</strong>
              <span>{order.acceptedByLogin || '-'} · {isCompletedOrder(order) ? money(order.cod) : 'зарплата після завершення'}</span>
              {isCompletedOrder(order) && <span className={`status ${order.salaryStatus === 'paid' ? 'green' : 'orange'}`}>{salaryLabel(order.salaryStatus)}</span>}
            </div>
            <div className="row-actions">
              <button onClick={() => setInvoice(order)} className="icon-btn" aria-label="Накладна"><FileText size={16} /></button>
              <button onClick={() => handleEdit(order)} className="icon-btn" aria-label="Редагувати"><Pencil size={16} /></button>
              <button onClick={() => handleDelete(order.id)} className="icon-btn tone-red" aria-label="Видалити"><Trash2 size={16} /></button>
            </div>
          </article>
        ))}
        {visibleOrders.length > limit && (
          <button onClick={() => setLimit(limit + 30)} className="btn-secondary load-more">
            Показати ще {Math.min(30, visibleOrders.length - limit)} із {visibleOrders.length - limit}
          </button>
        )}
      </section>

      <Modal isOpen={showModal} title={editingId ? `Редагувати замовлення №${editingId}` : 'Нове замовлення'} onClose={() => setShowModal(false)} size="xl">
        <div className="settings-form order-form">
          <div className="form-section">
            <div className="section-title"><span>Основне</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Дата</span><input type="date" value={formData.date || ''} onChange={e => setFormData({ ...formData, date: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Статус замовлення</span><select value={formData.status} onChange={e => setFormData({ ...formData, status: e.target.value })} className="input-field">{ORDER_STATUSES.map(status => <option key={status}>{status}</option>)}</select></label>
            </div>
          </div>

          <div className="form-section">
            <div className="section-title"><span>Клієнт</span></div>
            <div className="lookup">
              <label className="field">
                <span className="label">Пошук клієнта</span>
                <span className="input-wrap">
                  <Search size={18} />
                  <input
                    value={clientQuery}
                    onChange={e => { setClientQuery(e.target.value); setFormData({ ...formData, client: e.target.value, clientId: '', clientFavorite: 0 }) }}
                    className="input-field has-icon"
                    placeholder="Ім'я, телефон, email, місто, Instagram або нотатки"
                  />
                </span>
              </label>
              {!formData.clientId && clientQuery.trim() !== '' && filteredClients.length > 0 && (
                <div className="lookup-list">
                  {filteredClients.map((client) => (
                    <button key={client.id} onClick={() => selectClient(client)} className="lookup-item lookup-item-client">
                      <div className="lookup-client-main">
                        <strong>{Number(client.is_favorite) ? '★ ' : ''}{client.name}</strong>
                        <span>{client.phone || 'без телефону'}{client.city ? ` · ${client.city}` : ''}</span>
                      </div>
                      <div className="lookup-client-side">
                        {client.instagram && <small>@{String(client.instagram).replace(/^@/, '')}</small>}
                        {client.notes && <small>{client.notes}</small>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="form-grid">
              <input placeholder="Ім'я клієнта" value={formData.client} onChange={e => setFormData({ ...formData, client: e.target.value, clientId: '' })} className="input-field" />
              <input placeholder="Телефон" value={formData.phone || ''} onChange={e => setFormData({ ...formData, phone: e.target.value })} className="input-field" />
              <input placeholder="Email" value={formData.email || ''} onChange={e => setFormData({ ...formData, email: e.target.value })} className="input-field" />
              <input placeholder="Місто" value={formData.city || ''} onChange={e => setFormData({ ...formData, city: e.target.value })} className="input-field" />
            </div>
            <div className="form-grid">
              <label className="field">
                <span className="label">Instagram</span>
                <span className="input-wrap">
                  <AtSign size={18} />
                  <input placeholder="@nickname" value={formData.instagram || ''} onChange={e => setFormData({ ...formData, instagram: e.target.value, clientId: '' })} className="input-field has-icon" />
                </span>
              </label>
              <label className="favorite-toggle">
                <input type="checkbox" checked={Boolean(Number(formData.clientFavorite))} onChange={e => setFormData({ ...formData, clientFavorite: e.target.checked ? 1 : 0, clientId: '' })} />
                <span><Star size={16} />Важливий клієнт</span>
              </label>
            </div>
            <label className="field">
              <span className="label">Нотатки по клієнту</span>
              <span className="input-wrap">
                <NotebookText size={18} />
                <textarea placeholder="Що любить клієнт, що йому нагадати, як краще комунікувати" value={formData.clientNotes || ''} onChange={e => setFormData({ ...formData, clientNotes: e.target.value, clientId: '' })} className="input-field has-icon textarea-field" />
              </span>
            </label>
          </div>

          <div className="form-section">
            <div className="order-items">
              <div className="page-head">
                <div className="section-title order-items-title"><span>Товари в замовленні</span></div>
                <button onClick={addItem} className="btn-secondary"><Plus size={16} />Додати товар</button>
              </div>
              <div className="item-head">
                <span>Товар</span><span>Об'єм</span><span>К-сть</span><span>Ціна</span><span>Знижка</span><span>Сума</span><span />
              </div>
              {formData.items.map((item, index) => {
                const variants = variantsForItem(item)
                const showLookup = index === activeItemIndex && !item.productId && productQuery.trim() !== '' && filteredProducts.length > 0
                return (
                  <div className="item-block" key={index}>
                    <div className="item-row">
                      <input
                        placeholder="Почніть вводити назву товару..."
                        value={item.name}
                        onFocus={() => { setActiveItemIndex(index); setProductQuery(item.productId ? '' : item.name) }}
                        onChange={e => { updateItem(index, { name: e.target.value, productId: '', variantId: '', volume: '' }); setProductQuery(e.target.value) }}
                        className="input-field"
                      />
                      {item.bundleItems?.length ? (
                        <span className="input-field bundle-volume">Набір</span>
                      ) : variants.length > 0 ? (
                        <select
                          value={item.volume || ''}
                          onFocus={() => setActiveItemIndex(index)}
                          onChange={e => {
                            const nextVolume = e.target.value
                            const nextVariant = variants.find((variant) => String(variant.label) === String(nextVolume))
                            updateItem(index, { variantId: nextVariant?.id || '', volume: nextVolume, price: nextVariant?.price || item.price || '' })
                          }}
                          className="input-field"
                        >
                          <option value="">Об'єм</option>
                          {variants.map((variant) => (
                            <option key={variant.label} value={variant.label}>{variant.label}{variant.price ? ` · ${money(variant.price)}` : ''}</option>
                          ))}
                        </select>
                      ) : (
                        <input placeholder="Об'єм" value={item.volume || ''} onFocus={() => setActiveItemIndex(index)} onChange={e => updateItem(index, { variantId: '', volume: e.target.value })} className="input-field" />
                      )}
                      <input type="number" min="1" placeholder="К-сть" value={item.qty} onFocus={() => setActiveItemIndex(index)} onChange={e => updateItem(index, { qty: e.target.value })} className="input-field" />
                      <input placeholder="Ціна" inputMode="decimal" value={item.price} onFocus={() => setActiveItemIndex(index)} onChange={e => updateItem(index, { price: e.target.value })} className="input-field" />
                      <input placeholder="Знижка" title="Напр. 10% або 50 (грн)" value={item.discount || ''} onFocus={() => setActiveItemIndex(index)} onChange={e => updateItem(index, { discount: e.target.value })} className="input-field" />
                      <span className="item-total">{money(lineTotal(item))}</span>
                      <button onClick={() => removeItem(index)} className="icon-btn tone-red" aria-label="Видалити товар" disabled={formData.items.length === 1 && !item.name}><Trash2 size={16} /></button>
                    </div>
                    <BundleContents items={item.bundleItems} />
                    {showLookup && (
                      <div className="lookup-list item-lookup">
                        {filteredProducts.map(product => (
                          <button key={product.id} onClick={() => selectProduct(index, product)} className="lookup-item">
                            <strong>{product.name}</strong>
                            <span>{Array.isArray(product.variants) && product.variants.length ? product.variants.filter((variant) => variant?.label).map((variant) => variant.label).join(', ') : money(product.price)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              <div className="items-subtotal">
                <span>Разом за товари</span>
                <strong>{money(currentSubtotal)}</strong>
              </div>
            </div>
          </div>

          <div className="form-section">
            <div className="section-title"><span>Сума і відсоток</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Сума товарів</span><input value={money(currentSubtotal)} readOnly className="input-field" /></label>
              <label className="field"><span className="label">Знижка клієнту</span><input placeholder="Напр. 10% або 150 грн" value={formData.discountClient} onChange={e => setFormData({ ...formData, discountClient: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">До оплати</span><input value={money(currentTotal)} readOnly className="input-field" /></label>
              <label className="field"><span className="label">Нараховувати зарплату</span><select value={formData.insurance} onChange={e => setFormData({ ...formData, insurance: e.target.value })} className="input-field"><option>Так</option><option>Ні</option></select></label>
              <label className="field"><span className="label">Ставка зарплати, %</span><input placeholder="Напр. 10%, 12.5%, 0%" value={formData.discount} onChange={e => setFormData({ ...formData, discount: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Зарплата вручну</span><input placeholder={`Авто: ${money(autoSalary)}`} value={formData.orderSalary || ''} onChange={e => setFormData({ ...formData, orderSalary: e.target.value })} className="input-field" /></label>
            </div>
            <div className="order-calculation">
              <span>Знижка: <b>{money(currentDiscount)}</b></span>
              <span>Зарплата до нарахування: <b>{money(currentSalary)}</b></span>
            </div>
          </div>

          <div className="form-section">
            <div className="section-title"><span>Доставка і оплата</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Оплата замовлення</span><select value={formData.paymentStatus} onChange={e => setFormData({ ...formData, paymentStatus: e.target.value })} className="input-field"><option value="unpaid">Не оплачено</option><option value="paid">Оплачено</option></select></label>
              <label className="field"><span className="label">Спосіб доставки</span><select value={formData.deliveryMethod || 'nova_post'} onChange={e => setFormData({ ...formData, deliveryMethod: e.target.value })} className="input-field"><option value="nova_post">Нова пошта</option><option value="ukr_post">Укрпошта</option><option value="pickup">Самовивіз</option></select></label>
              <label className="field"><span className="label">Телефон для відправки</span><input placeholder="+380..." value={formData.shippingPhone || ''} onChange={e => setFormData({ ...formData, shippingPhone: e.target.value })} className="input-field" /></label>
              {(formData.deliveryMethod || 'nova_post') === 'nova_post' && (
                <label className="field"><span className="label">Відділення Нової пошти</span><input placeholder="Місто, номер або адреса відділення" value={formData.novaPostBranch || ''} onChange={e => setFormData({ ...formData, novaPostBranch: e.target.value })} className="input-field" /></label>
              )}
              {formData.deliveryMethod === 'ukr_post' && (
                <label className="field"><span className="label">Відділення Укрпошти</span><input placeholder="Індекс, місто, відділення або адреса" value={formData.ukrPostBranch || ''} onChange={e => setFormData({ ...formData, ukrPostBranch: e.target.value })} className="input-field" /></label>
              )}
              {formData.deliveryMethod === 'pickup' && (
                <label className="field"><span className="label">Самовивіз</span><input placeholder="Адреса, час або точка видачі" value={formData.pickupPoint || ''} onChange={e => setFormData({ ...formData, pickupPoint: e.target.value })} className="input-field" /></label>
              )}
              <label className="field"><span className="label">Дані для відправки</span><textarea placeholder="ПІБ отримувача, коментар кур'єру, уточнення адреси" value={formData.shippingDetails || ''} onChange={e => setFormData({ ...formData, shippingDetails: e.target.value })} className="input-field textarea-field" /></label>
            </div>
            <div className="delivery-preview">
              <span><Truck size={16} />{deliveryLabel(formData.deliveryMethod)}</span>
              <b>{formData.shippingPhone || formData.phone || 'телефон не вказаний'}</b>
              <small>{formData.shippingDetails || deliveryAddress(formData)}</small>
            </div>
          </div>

          <div className="form-section">
            <div className="section-title"><span>Команда і зарплата</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Хто прийняв замовлення</span><select value={formData.acceptedByUserId || ''} onChange={e => setFormData({ ...formData, acceptedByUserId: e.target.value })} className="input-field"><option value="">Поточний аккаунт</option>{users.map(user => <option key={user.id} value={user.id}>{user.login}</option>)}</select></label>
              <label className="field"><span className="label">Виплата зарплати</span><select value={formData.salaryStatus} onChange={e => setFormData({ ...formData, salaryStatus: e.target.value })} className="input-field"><option value="unpaid">Не виплачена</option><option value="paid">Виплачена</option></select></label>
            </div>
          </div>

          <label className="field">
            <span className="label">Примітки до замовлення</span>
            <input placeholder="Внутрішній коментар, який не бачить клієнт" value={formData.note || ''} onChange={e => setFormData({ ...formData, note: e.target.value })} className="input-field" />
          </label>
          {formError && <div className="alert">{formError}</div>}
          <div className="form-actions order-form-actions">
            <button onClick={handleSave} disabled={saving} className="btn-primary">{saving ? 'Зберігаю...' : `Зберегти · ${money(currentTotal)}`}</button>
            <button onClick={() => setShowModal(false)} className="btn-secondary">Скасувати</button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={Boolean(invoice)} title="Видаткова накладна" onClose={closeInvoice} size="lg" dismissible={!invoiceEditing}>
        {invoice && (
          <div className="invoice">
            {invoiceEditing && <p className="invoice-hint">Клацніть по будь-якому тексту накладної та змініть його. Зміни потраплять у PDF і друк, але не зберігаються в замовленні.</p>}
            <div
              ref={invoiceRef}
              className={`invoice-sheet${invoiceEditing ? ' is-editing' : ''}`}
              contentEditable={invoiceEditing}
              suppressContentEditableWarning
            >
              <div className="invoice-topline">
                <span>Постачальник: PettyPet</span>
                <span>Дата складання: {formatDate(invoice.date)}</span>
              </div>
              <h2 className="invoice-title">Видаткова накладна № {invoice.id}</h2>
              <div className="invoice-parties">
                <div>
                  <span>Постачальник</span>
                  <strong>PettyPet</strong>
                  <p>Інтернет-магазин товарів для тварин</p>
                </div>
                <div>
                  <span>Покупець</span>
                  <strong>{invoice.client || '-'}</strong>
                  <p>{invoice.shippingPhone || invoice.phone || ''}{invoice.email ? `, ${invoice.email}` : ''}</p>
                </div>
              </div>
              <div className="invoice-details">
                <span>Підстава</span><strong>Замовлення № {invoice.id} від {formatDate(invoice.date)}</strong>
                <span>Доставка</span><strong>{deliveryLabel(invoice.deliveryMethod)}: {deliveryAddress(invoice)}</strong>
                {invoice.shippingDetails && <><span>Дані відправки</span><strong>{invoice.shippingDetails}</strong></>}
              </div>
              <table className="invoice-table">
                <thead>
                  <tr>
                    <th>№</th>
                    <th>Найменування товару</th>
                    <th>Од.</th>
                    <th>К-сть</th>
                    <th>Ціна, грн</th>
                    {invHasDiscount && <th>Ціна зі знижкою, грн</th>}
                    <th>Сума, грн</th>
                  </tr>
                </thead>
                <tbody>
                  {invItems.map((item, idx) => {
                    const qty = moneyValue(item.qty || 1)
                    const price = moneyValue(item.price)
                    const lineSum = lineTotal(item) * (1 - invRatio)
                    const finalPrice = qty > 0 ? lineSum / qty : price
                    return (
                      <tr key={idx}>
                        <td>{idx + 1}</td>
                        <td>
                          {item.name}{item.volume ? ` / ${item.volume}` : ''}
                          {item.bundleItems?.length > 0 && (
                            <ul className="invoice-bundle">
                              {item.bundleItems.map((part, partIdx) => (
                                <li key={partIdx}>{part.name}{part.volume ? ` / ${part.volume}` : ''} × {part.qty || 1}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td>шт</td>
                        <td>{item.qty}</td>
                        <td>{price.toFixed(2)}</td>
                        {invHasDiscount && <td>{finalPrice.toFixed(2)}</td>}
                        <td>{lineSum.toFixed(2)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {invHasDiscount && (
                <div className="invoice-discount">
                  <span>Сума без знижки: {money(invGross)}</span>
                  <strong>Знижка{invOrderDiscount > 0 ? ` (у т.ч. на замовлення ${invoice.discountClient})` : ''}: -{money(invDiscount)}</strong>
                </div>
              )}
              <div className="invoice-summary">
                <span>Всього найменувань: {invItems.length}</span>
                <strong>Разом до сплати: {invoice.sumLabel || money(invoice.sum)}</strong>
              </div>
              {invoice.note && <p className="invoice-note">Примітка до замовлення: {invoice.note}</p>}
              <div className="invoice-signatures">
                <div><span>Відвантажив(ла)</span><b /></div>
                <div><span>Отримав(ла)</span><b /></div>
              </div>
            </div>
            <div className="form-actions">
              <button onClick={() => setInvoiceEditing((value) => !value)} className="btn-secondary"><Pencil size={18} />{invoiceEditing ? 'Готово' : 'Редагувати текст'}</button>
              <button onClick={saveInvoicePdf} className="btn-primary"><Download size={18} />PDF</button>
              <button onClick={() => window.print()} className="btn-secondary">Друк</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
