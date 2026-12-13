import { useCallback, useEffect, useMemo, useState } from 'react'
import { BundleContents, Card, Modal, Table } from '../components'
import { Globe, Filter, CheckCheck, RefreshCw, Plus, Trash2 } from 'lucide-react'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'

const blankItem = { productId: '', variantId: '', name: '', volume: '', qty: 1, price: '' }

const emptyForm = {
  id: null,
  customerName: '',
  contact: '',
  product: '',
  volume: '',
  quantity: 1,
  unitPrice: '',
  totalPrice: 0,
  items: [{ ...blankItem }],
  notes: '',
  locale: '',
  status: 'new',
  linkedOrderId: null,
}

const statusLabel = {
  new: 'Нова',
  processing: 'В роботі',
  approved: 'Підтверджена',
  rejected: 'Відхилена',
}

const money = (value) => `${Number(value || 0).toLocaleString('uk-UA')} грн`
const itemsLabel = (items) => Array.isArray(items) && items.length
  ? items.map((item) => `${item.name}${item.volume ? ` / ${item.volume}` : ''}${Number(item.qty || 0) > 1 ? ` x ${item.qty}` : ''}`).join(', ')
  : '—'
const totalQty = (items = []) => items.reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0)
const totalSum = (items = []) => items.reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)) * Number(item.price || 0), 0)

export default function WebsiteOrdersPage({ token }) {
  const [orders, setOrders] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState(emptyForm)
  const [productQuery, setProductQuery] = useState('')
  const [activeItemIndex, setActiveItemIndex] = useState(0)

  const loadOrders = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('website-orders.php', authHeaders(token))
      setOrders(asArray(res.data))
    } catch {
      setError('Не вдалося завантажити заявки із сайту.')
    } finally {
      setLoading(false)
    }
  }, [token])

  const loadProducts = useCallback(async () => {
    try {
      const res = await api.get('products.php', authHeaders(token))
      setProducts(asArray(res.data))
    } catch {
      // lookup only, page still works
    }
  }, [token])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadOrders()
      loadProducts()
    })
  }, [loadOrders, loadProducts])

  const filteredOrders = useMemo(() => (
    statusFilter === 'all' ? orders : orders.filter((order) => order.status === statusFilter)
  ), [orders, statusFilter])

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase()
    const source = q
      ? products.filter((product) => [product.name, product.category, ...(Array.isArray(product.variants) ? product.variants.map((variant) => variant?.label) : [])]
          .some((value) => String(value || '').toLowerCase().includes(q)))
      : products
    return source.slice(0, 8)
  }, [products, productQuery])

  const variantsForItem = (item) => {
    const product = products.find((entry) => String(entry.id) === String(item.productId))
    return Array.isArray(product?.variants) ? product.variants.filter((variant) => variant?.label) : []
  }

  const openOrder = (order) => {
    const items = Array.isArray(order.items) && order.items.length
      ? order.items.map((item) => ({
          bundleId: item.bundleId || '',
          productId: item.productId || '',
          variantId: item.variantId || '',
          name: item.name || '',
          volume: item.volume || '',
          bundleItems: item.bundleItems || [],
          qty: item.qty || 1,
          price: item.price || '',
        }))
      : [{ ...blankItem }]

    setFormData({
      ...emptyForm,
      ...order,
      unitPrice: String(order.unitPrice ?? ''),
      items,
      quantity: totalQty(items),
      totalPrice: totalSum(items),
    })
    setActiveItemIndex(0)
    setProductQuery('')
    setShowModal(true)
  }

  const syncTotals = (items) => ({
    items,
    quantity: totalQty(items),
    totalPrice: totalSum(items),
  })

  const updateItem = (index, patch) => {
    const items = formData.items.map((item, idx) => (
      idx === index ? { ...item, ...patch } : item
    ))
    setFormData((current) => ({ ...current, ...syncTotals(items) }))
  }

  const addItem = () => {
    const items = [...formData.items, { ...blankItem }]
    setFormData((current) => ({ ...current, ...syncTotals(items) }))
    setActiveItemIndex(items.length - 1)
    setProductQuery('')
  }

  const removeItem = (index) => {
    const nextItems = formData.items.filter((_, idx) => idx !== index)
    const items = nextItems.length ? nextItems : [{ ...blankItem }]
    setFormData((current) => ({ ...current, ...syncTotals(items) }))
    setActiveItemIndex(0)
  }

  const selectProduct = (index, product) => {
    const firstVariant = Array.isArray(product?.variants) ? product.variants.find((variant) => variant?.label) : null
    updateItem(index, {
      productId: product.id,
      variantId: firstVariant?.id || '',
      name: product.name,
      volume: firstVariant?.label || '',
      price: firstVariant?.price || product.price || '',
    })
    setProductQuery('')
  }

  const saveOrder = async (action = 'save') => {
    setSaving(true)
    setError('')
    try {
      await api.put('website-orders.php', {
        ...formData,
        quantity: Number(formData.quantity || 1),
        unitPrice: formData.unitPrice,
        items: formData.items
          .filter((item) => (item.productId && item.variantId) || item.bundleId)
          .map((item) => ({
            bundleId: item.bundleId || undefined,
            productId: item.productId,
            variantId: item.variantId,
            quantity: Number(item.qty || 1),
          })),
        action,
      }, authHeaders(token))
      setShowModal(false)
      toast(action === 'approve' ? 'Заявку підтверджено — замовлення створено в CRM' : 'Заявку збережено')
      await loadOrders()
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося зберегти заявку.')
    } finally {
      setSaving(false)
    }
  }

  const quickApprove = async (order) => {
    if (!await confirmDialog({
      message: `Підтвердити заявку #${order.id} (${order.customerName}) і створити замовлення в CRM?`,
      confirmLabel: 'Підтвердити',
      tone: 'primary',
    })) return
    try {
      await api.put('website-orders.php', { id: order.id, action: 'approve' }, authHeaders(token))
      toast('Заявку підтверджено — замовлення створено в CRM')
      await loadOrders()
    } catch (err) {
      toast(err.response?.data?.error || 'Не вдалося підтвердити заявку', 'error')
    }
  }

  const deleteOrder = async (id) => {
    if (!await confirmDialog('Видалити заявку із сайту?')) return
    try {
      await api.delete(`website-orders.php?id=${id}`, authHeaders(token))
      toast('Заявку видалено')
      await loadOrders()
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося видалити заявку.')
    }
  }

  const newCount = orders.filter((order) => order.status === 'new').length
  const processingCount = orders.filter((order) => order.status === 'processing').length
  const approvedCount = orders.filter((order) => order.status === 'approved').length

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">CRM</p>
          <h2>Заявки із сайту</h2>
          <p className="muted">Окрема черга заявок, які менеджер перевіряє, підтверджує або відхиляє перед перенесенням у CRM.</p>
        </div>
        <button onClick={loadOrders} className="btn-secondary"><RefreshCw size={16} />Оновити</button>
      </div>

      <div className="grid stats-grid">
        <Card title="Усього заявок" value={orders.length} icon={Globe} color="blue" />
        <Card title="Нові" value={newCount} icon={Filter} color="orange" />
        <Card title="В роботі" value={processingCount} icon={Filter} color="blue" />
        <Card title="Підтверджені" value={approvedCount} icon={CheckCheck} color="green" />
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="card">
        <div className="clients-toolbar">
          <label className="field">
            <span className="label">Статус</span>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="input-field">
              <option value="all">Усі</option>
              <option value="new">Нові</option>
              <option value="processing">В роботі</option>
              <option value="approved">Підтверджені</option>
              <option value="rejected">Відхилені</option>
            </select>
          </label>
        </div>

        <Table
          columns={[
            { key: 'id', label: 'ID' },
            { key: 'customerName', label: 'Клієнт' },
            { key: 'contact', label: 'Контакт' },
            {
              key: 'product',
              label: 'Товари',
              render: (_, row) => itemsLabel(row.items),
            },
            { key: 'quantity', label: 'К-сть' },
            {
              key: 'totalPrice',
              label: 'Сума',
              render: (value) => money(value),
            },
            {
              key: 'status',
              label: 'Статус',
              render: (value) => <span className={`status ${value === 'approved' ? 'green' : value === 'rejected' ? 'red' : value === 'processing' ? 'orange' : 'blue'}`}>{statusLabel[value] || value}</span>,
            },
            {
              key: 'linkedOrderId',
              label: 'Замовлення CRM',
              render: (value) => value ? `#${value}` : '—',
            },
          ]}
          data={filteredOrders}
          loading={loading}
          onEdit={openOrder}
          onDelete={deleteOrder}
          actions={(row) => !row.linkedOrderId && row.status !== 'rejected' && (
            <button type="button" onClick={() => quickApprove(row)} className="icon-btn tone-green" aria-label="Підтвердити й створити замовлення" title="Підтвердити й створити замовлення">
              <CheckCheck size={16} />
            </button>
          )}
        />
      </section>

      <Modal isOpen={showModal} title={formData.id ? `Заявка #${formData.id}` : 'Заявка'} onClose={() => setShowModal(false)} size="xl">
        <div className="settings-form">
          <div className="form-section">
            <div className="section-title">Клієнт</div>
            <div className="form-grid">
              <label className="field">
                <span className="label">Ім’я</span>
                <input value={formData.customerName} onChange={e => setFormData({ ...formData, customerName: e.target.value })} className="input-field" />
              </label>
              <label className="field">
                <span className="label">Контакт</span>
                <input value={formData.contact} onChange={e => setFormData({ ...formData, contact: e.target.value })} className="input-field" />
              </label>
              <label className="field">
                <span className="label">Позицій у заявці</span>
                <input value={formData.quantity} readOnly className="input-field" />
              </label>
              <label className="field">
                <span className="label">Сума заявки</span>
                <input value={money(formData.totalPrice)} readOnly className="input-field" />
              </label>
            </div>
          </div>

          <div className="form-section">
            <div className="page-head">
              <div className="section-title">Товари</div>
              <button type="button" onClick={addItem} className="btn-secondary"><Plus size={16} />Додати товар</button>
            </div>

            <div className="order-items">
              <div className="item-head">
                <span>Товар</span><span>Об'єм</span><span>К-сть</span><span>Ціна</span><span>Сума</span><span />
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
                        onChange={e => { updateItem(index, { name: e.target.value, productId: '', variantId: '', volume: '', price: '' }); setProductQuery(e.target.value) }}
                        className="input-field"
                      />
                      {item.bundleItems?.length ? <span className="input-field bundle-volume">Набір</span> : <select
                        value={item.volume || ''}
                        onFocus={() => setActiveItemIndex(index)}
                        onChange={e => {
                          const nextVariant = variants.find((variant) => String(variant.label) === String(e.target.value))
                          updateItem(index, {
                            variantId: nextVariant?.id || '',
                            volume: e.target.value,
                            price: nextVariant?.price || item.price || '',
                          })
                        }}
                        className="input-field"
                        disabled={!variants.length}
                      >
                        <option value="">Об'єм</option>
                        {variants.map((variant) => (
                          <option key={variant.id || variant.label} value={variant.label}>
                            {variant.label}{variant.price ? ` · ${money(variant.price)}` : ''}
                          </option>
                        ))}
                      </select>}
                      <input type="number" min="1" value={item.qty} onFocus={() => setActiveItemIndex(index)} onChange={e => updateItem(index, { qty: e.target.value })} className="input-field" />
                      <input inputMode="decimal" value={item.price} onFocus={() => setActiveItemIndex(index)} onChange={e => updateItem(index, { price: e.target.value })} className="input-field" />
                      <span className="item-total">{money(Math.max(1, Number(item.qty || 1)) * Number(item.price || 0))}</span>
                      <button type="button" onClick={() => removeItem(index)} className="icon-btn tone-red" aria-label="Видалити товар">
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <BundleContents items={item.bundleItems} />
                    {showLookup && (
                      <div className="lookup-list item-lookup">
                        {filteredProducts.map((product) => (
                          <button key={product.id} type="button" onClick={() => selectProduct(index, product)} className="lookup-item">
                            <strong>{product.name}</strong>
                            <span>{Array.isArray(product.variants) && product.variants.length ? product.variants.map((variant) => variant.label).join(', ') : money(product.price)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              <div className="items-subtotal">
                <span>Разом за товари</span>
                <strong>{money(formData.totalPrice)}</strong>
              </div>
            </div>
            <p className="muted form-hint">Товар обов'язково обирайте з каталогу — введені вручну рядки без прив'язки до товару і об'єму не потраплять у замовлення.</p>
          </div>

          <div className="form-section">
            <div className="section-title">Обробка</div>
            <div className="form-grid">
              <label className="field">
                <span className="label">Статус заявки</span>
                <select value={formData.status} onChange={e => setFormData({ ...formData, status: e.target.value })} className="input-field">
                  <option value="new">Нова</option>
                  <option value="processing">В роботі</option>
                  <option value="rejected">Відхилена</option>
                  <option value="approved">Підтверджена</option>
                </select>
              </label>
              <label className="field">
                <span className="label">CRM замовлення</span>
                <input value={formData.linkedOrderId ? `Замовлення CRM #${formData.linkedOrderId}` : 'Ще не перенесено в CRM'} readOnly className="input-field" />
              </label>
            </div>
            <label className="field">
              <span className="label">Нотатки</span>
              <textarea value={formData.notes || ''} onChange={e => setFormData({ ...formData, notes: e.target.value })} className="input-field textarea-field" />
            </label>
          </div>

          <div className="form-actions order-form-actions">
            <button onClick={() => saveOrder('approve')} disabled={saving || Boolean(formData.linkedOrderId)} className="btn-primary">
              {formData.linkedOrderId ? 'Уже перенесено' : 'Підтвердити й створити замовлення'}
            </button>
            <button onClick={() => saveOrder('save')} disabled={saving} className="btn-secondary">Зберегти зміни</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
