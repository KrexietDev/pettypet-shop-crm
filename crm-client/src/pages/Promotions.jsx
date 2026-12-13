import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, Modal, Table } from '../components'
import { Gift, BadgePercent, Eye, Plus, Trash2 } from 'lucide-react'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'
import { toDateTimeInput, windowStatus } from '../utils/sale'

const blankLine = { productId: '', variantId: '', qty: 1 }

const emptyBundle = {
  id: null,
  name: '',
  nameEn: '',
  description: '',
  descriptionEn: '',
  imageUrl: '',
  items: [{ ...blankLine }],
  price: '',
  isPublished: 1,
  startsAt: '',
  endsAt: '',
  sortOrder: 0,
}

const money = (value) => `${Number(value || 0).toLocaleString('uk-UA')} грн`

const currentVariantPrice = (product, variant) => {
  const status = windowStatus(Number(product?.sale_enabled), product?.sale_starts_at, product?.sale_ends_at)
  const sale = Number(variant?.salePrice) || 0
  return status.tone === 'green' && sale > 0 && sale < Number(variant?.price) ? sale : Number(variant?.price) || 0
}

export default function PromotionsPage({ token }) {
  const [bundles, setBundles] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [formData, setFormData] = useState(emptyBundle)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [bundlesRes, productsRes] = await Promise.all([
        api.get('bundles.php', authHeaders(token)),
        api.get('products.php', authHeaders(token)),
      ])
      setBundles(asArray(bundlesRes.data))
      setProducts(asArray(productsRes.data))
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося завантажити акції.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    Promise.resolve().then(loadData)
  }, [loadData])

  const productById = useMemo(() => new Map(products.map((product) => [String(product.id), product])), [products])
  const variantsOf = (productId) => (productById.get(String(productId))?.variants || []).filter((variant) => variant?.label)

  const linePrice = (line) => {
    const product = productById.get(String(line.productId))
    const variant = variantsOf(line.productId).find((item) => String(item.id) === String(line.variantId))
    return variant ? currentVariantPrice(product, variant) * Math.max(1, Number(line.qty) || 1) : 0
  }
  const regularTotal = formData.items.reduce((sum, line) => sum + linePrice(line), 0)
  const savings = Math.max(0, regularTotal - (Number(String(formData.price).replace(',', '.')) || 0))

  const openNew = () => {
    setFormData({ ...emptyBundle, items: [{ ...blankLine }] })
    setFormError('')
    setShowModal(true)
  }

  const openEdit = (bundle) => {
    setFormData({
      ...emptyBundle,
      ...bundle,
      items: bundle.items?.length ? bundle.items.map(({ productId, variantId, qty }) => ({ productId, variantId, qty })) : [{ ...blankLine }],
      startsAt: toDateTimeInput(bundle.startsAt),
      endsAt: toDateTimeInput(bundle.endsAt),
    })
    setFormError('')
    setShowModal(true)
  }

  const updateLine = (index, patch) => setFormData((current) => ({
    ...current,
    items: current.items.map((line, idx) => idx === index ? { ...line, ...patch } : line),
  }))

  const removeLine = (index) => setFormData((current) => {
    const items = current.items.filter((_, idx) => idx !== index)
    return { ...current, items: items.length ? items : [{ ...blankLine }] }
  })

  const uploadImage = async (file) => {
    if (!file) return
    const body = new FormData()
    body.append('file', file)
    try {
      const res = await api.post('upload-image.php', body, authHeaders(token))
      setFormData((current) => ({ ...current, imageUrl: res.data.url }))
    } catch {
      setFormError('Не вдалося завантажити фото')
    }
  }

  const save = async () => {
    const items = formData.items.filter((line) => line.productId && line.variantId)
    if (!String(formData.name).trim()) return setFormError('Вкажіть назву набору')
    if (!items.length) return setFormError('Додайте в набір хоча б один товар і оберіть обʼєм')
    if (!(Number(String(formData.price).replace(',', '.')) > 0)) return setFormError('Вкажіть ціну набору')
    if (formData.startsAt && formData.endsAt && formData.startsAt >= formData.endsAt) return setFormError('Кінець акції має бути пізніше за початок')

    setSaving(true)
    setFormError('')
    try {
      const payload = { ...formData, items }
      if (formData.id) await api.put('bundles.php', payload, authHeaders(token))
      else await api.post('bundles.php', payload, authHeaders(token))
      setShowModal(false)
      toast(formData.id ? 'Набір оновлено' : 'Набір створено')
      await loadData()
    } catch (err) {
      setFormError(err.response?.data?.error || 'Не вдалося зберегти набір')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (bundle) => {
    if (!await confirmDialog(`Видалити набір «${bundle.name}»? Він зникне з сайту.`)) return
    try {
      await api.delete(`bundles.php?id=${bundle.id}`, authHeaders(token))
      toast('Набір видалено')
      await loadData()
    } catch {
      toast('Не вдалося видалити набір', 'error')
    }
  }

  const productsOnSale = products.filter((product) => product.sale_active).length

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Маркетинг</p>
          <h2>Акції та набори</h2>
          <p className="muted">Набори показуються на сайті в розділі «Акції». Знижки на окремі товари — у картці товару, блок «Акція».</p>
        </div>
        <div className="page-actions">
          <button onClick={openNew} className="btn-primary"><Plus size={16} />Новий набір</button>
        </div>
      </div>

      <div className="grid stats-grid">
        <Card title="Наборів усього" value={bundles.length} icon={Gift} color="blue" />
        <Card title="Діють зараз" value={bundles.filter((bundle) => bundle.isActive).length} icon={Eye} color="green" />
        <Card title="Товарів на акції" value={productsOnSale} icon={BadgePercent} color="red" />
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="card">
        <Table
          columns={[
            { key: 'imageUrl', label: 'Фото', render: (value) => value ? <img src={value} alt="" className="thumb" loading="lazy" /> : <span className="thumb thumb-empty"><Gift size={16} /></span> },
            { key: 'name', label: 'Набір' },
            { key: 'items', label: 'Склад', render: (items) => (items || []).map((item) => `${item.name}${item.volume ? ` ${item.volume}` : ''}${item.qty > 1 ? ` ×${item.qty}` : ''}`).join(' + ') || '—' },
            { key: 'oldPrice', label: 'Окремо', render: (value) => <s className="muted">{money(value)}</s> },
            { key: 'price', label: 'Ціна набору', render: (value) => <b>{money(value)}</b> },
            { key: 'savings', label: 'Економія', render: (value) => value > 0 ? <span className="status green">−{money(value)}</span> : '—' },
            {
              key: 'isActive',
              label: 'Статус',
              render: (_, row) => {
                const status = windowStatus(Number(row.isPublished), row.startsAt, row.endsAt)
                return <span className={`status ${status.tone}`}>{Number(row.isPublished) ? status.label : 'Приховано'}</span>
              },
            },
          ]}
          data={bundles}
          loading={loading}
          onEdit={openEdit}
          onDelete={(id) => remove(bundles.find((bundle) => bundle.id === id) || { id, name: '' })}
        />
      </section>

      <Modal isOpen={showModal} title={formData.id ? 'Редагувати набір' : 'Новий набір'} onClose={() => setShowModal(false)} size="xl">
        <div className="settings-form">
          <div className="form-section">
            <div className="section-title"><span>Основне</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Назва набору</span><input placeholder="Напр. Набір для купання" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Name (English)</span><input placeholder="Bath set" value={formData.nameEn || ''} onChange={e => setFormData({ ...formData, nameEn: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Порядок на сайті</span><input type="number" value={formData.sortOrder} onChange={e => setFormData({ ...formData, sortOrder: e.target.value })} className="input-field" /></label>
            </div>
            <div className="form-grid">
              <label className="field"><span className="label">Опис</span><textarea placeholder="Що входить і для кого цей набір" value={formData.description || ''} onChange={e => setFormData({ ...formData, description: e.target.value })} className="input-field textarea-field" /></label>
              <label className="field"><span className="label">Description (English)</span><textarea value={formData.descriptionEn || ''} onChange={e => setFormData({ ...formData, descriptionEn: e.target.value })} className="input-field textarea-field" /></label>
            </div>
            <label className="favorite-toggle"><input type="checkbox" checked={Boolean(Number(formData.isPublished))} onChange={e => setFormData({ ...formData, isPublished: e.target.checked ? 1 : 0 })} /><span>Показувати на сайті</span></label>
          </div>

          <div className="form-section">
            <div className="page-head">
              <div className="section-title order-items-title"><span>Склад набору</span></div>
              <button onClick={() => setFormData({ ...formData, items: [...formData.items, { ...blankLine }] })} className="btn-secondary"><Plus size={16} />Додати товар</button>
            </div>
            <div className="order-items">
              <div className="bundle-head"><span>Товар</span><span>Обʼєм</span><span>К-сть</span><span>Ціна</span><span /></div>
              {formData.items.map((line, index) => {
                const variants = variantsOf(line.productId)
                return (
                  <div className="bundle-row" key={index}>
                    <select value={line.productId} onChange={e => {
                      const first = variantsOf(e.target.value)[0]
                      updateLine(index, { productId: e.target.value, variantId: first?.id || '' })
                    }} className="input-field" aria-label="Товар">
                      <option value="">Оберіть товар</option>
                      {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                    </select>
                    <select value={line.variantId} onChange={e => updateLine(index, { variantId: e.target.value })} className="input-field" disabled={!variants.length} aria-label="Обʼєм">
                      {!variants.length && <option value="">—</option>}
                      {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.label}</option>)}
                    </select>
                    <input type="number" min="1" value={line.qty} onChange={e => updateLine(index, { qty: e.target.value })} className="input-field" aria-label="Кількість" />
                    <span className="item-total">{money(linePrice(line))}</span>
                    <button onClick={() => removeLine(index)} className="icon-btn tone-red" aria-label="Прибрати товар з набору"><Trash2 size={16} /></button>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="form-section">
            <div className="section-title"><span>Ціна і термін дії</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Ціна набору, грн</span><input inputMode="decimal" placeholder="Напр. 990" value={formData.price} onChange={e => setFormData({ ...formData, price: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Початок</span><input type="datetime-local" value={formData.startsAt || ''} onChange={e => setFormData({ ...formData, startsAt: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Кінець</span><input type="datetime-local" value={formData.endsAt || ''} onChange={e => setFormData({ ...formData, endsAt: e.target.value })} className="input-field" /></label>
            </div>
            <div className="bundle-summary">
              <span>Окремо: <s>{money(regularTotal)}</s></span>
              <span>У наборі: <b>{money(formData.price)}</b></span>
              <span className={savings > 0 ? 'tone-green' : 'muted'}>Клієнт економить: <b>{money(savings)}</b></span>
            </div>
            <p className="muted sale-hint">Порожні дати — набір діє одразу і без кінця. Час — київський.</p>
          </div>

          <div className="form-section">
            <div className="section-title"><span>Фото</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Завантажити фото</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => uploadImage(e.target.files?.[0])} className="input-field" /></label>
              <label className="field"><span className="label">Або посилання</span><input placeholder="https://..." value={formData.imageUrl || ''} onChange={e => setFormData({ ...formData, imageUrl: e.target.value })} className="input-field" /></label>
            </div>
            {formData.imageUrl && <img src={formData.imageUrl} alt="" className="thumb" />}
          </div>

          {formError && <div className="alert">{formError}</div>}
          <div className="form-actions order-form-actions">
            <button onClick={save} disabled={saving} className="btn-primary">{saving ? 'Зберігаю...' : 'Зберегти'}</button>
            <button onClick={() => setShowModal(false)} className="btn-secondary">Скасувати</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
