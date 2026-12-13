import { useCallback, useEffect, useState } from 'react'
import { Card, Table, Modal } from '../components'
import { Package, Boxes, Globe, Plus, RefreshCw, Trash2, BadgePercent } from 'lucide-react'
import { api, asArray, authHeaders } from '../utils/api'
import ProductDescriptionEditor from '../components/ProductDescriptionEditor'
import { toast, confirmDialog } from '../utils/notify'
import { salePercentOf, salePriceOf, toDateTimeInput, variantPercent, windowStatus } from '../utils/sale'

const emptyProduct = {
  name: '',
  slug: '',
  category: '',
  description: '',
  name_en: '',
  category_en: '',
  description_en: '',
  image_url: '',
  image_gallery: [],
  variants: [{ label: '', price: '', quantity: 0, sku: '' }],
  merchant_title: '',
  merchant_description: '',
  merchant_title_en: '',
  merchant_description_en: '',
  price: '',
  quantity: '',
  is_published: 1,
  sort_order: 0,
  sale_enabled: 0,
  sale_starts_at: '',
  sale_ends_at: '',
}

export default function ProductsPage({ token }) {
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formData, setFormData] = useState(emptyProduct)
  const [merchantStatus, setMerchantStatus] = useState('')
  const [merchantRefreshing, setMerchantRefreshing] = useState(false)
  const [bulkPercent, setBulkPercent] = useState('')

  const loadProducts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('products.php', authHeaders(token))
      setProducts(asArray(res.data))
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося завантажити товари')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => { Promise.resolve().then(loadProducts) }, [loadProducts])

  const handleAdd = () => { setEditingId(null); setFormData(emptyProduct); setBulkPercent(''); setShowModal(true) }
  const handleEdit = (product) => {
    setEditingId(product.id)
    setFormData({
      ...emptyProduct,
      ...product,
      image_gallery: Array.isArray(product.image_gallery) ? product.image_gallery : [],
      variants: Array.isArray(product.variants) && product.variants.length
        ? product.variants.map((variant) => ({
          ...variant,
          salePrice: Number(variant.salePrice) > 0 ? variant.salePrice : '',
          salePercent: Number(variant.salePercent) > 0 ? variant.salePercent : '',
        }))
        : [{ label: '', price: '', quantity: 0, sku: '' }],
      sale_starts_at: toDateTimeInput(product.sale_starts_at),
      sale_ends_at: toDateTimeInput(product.sale_ends_at),
    })
    setBulkPercent('')
    setShowModal(true)
  }
  const handleDelete = async (id) => {
    if (!await confirmDialog('Видалити товар? Він зникне і з сайту.')) return
    try {
      await api.delete(`products.php?id=${id}`, authHeaders(token))
      toast('Товар видалено')
      await loadProducts()
    } catch {
      toast('Не вдалося видалити товар', 'error')
    }
  }
  const refreshMerchantFeed = async () => {
    setMerchantRefreshing(true)
    setMerchantStatus('')
    try {
      const res = await api.post('refresh-merchant-feed.php', {}, authHeaders(token))
      setMerchantStatus(`Merchant feed оновлено: ${res.data.file || 'google-merchant-feed.xml'}`)
    } catch (err) {
      setMerchantStatus(err.response?.data?.error || 'Не вдалося оновити Merchant feed')
    } finally {
      setMerchantRefreshing(false)
    }
  }
  const handleSave = async () => {
    if (!String(formData.name || '').trim()) {
      setError('Вкажіть назву товару')
      return
    }
    if (Number(formData.sale_enabled) && !formData.variants.some((variant) => variantPercent(variant) > 0)) {
      setError('Для акції вкажіть нову ціну, меншу за звичайну, хоча б для одного обʼєму')
      return
    }
    if (formData.sale_starts_at && formData.sale_ends_at && formData.sale_starts_at >= formData.sale_ends_at) {
      setError('Кінець акції має бути пізніше за початок')
      return
    }
    const gallery = Array.isArray(formData.image_gallery)
      ? formData.image_gallery.map((item) => String(item).trim()).filter(Boolean)
      : []
    const payload = {
      ...formData,
      image_url: gallery[0] || String(formData.image_url || '').trim(),
      image_gallery: gallery,
      variants: Array.isArray(formData.variants) ? formData.variants : [],
      is_published: Number(formData.is_published) ? 1 : 0,
      sort_order: Number(formData.sort_order || 0),
      sale_enabled: Number(formData.sale_enabled) ? 1 : 0,
    }
    try {
      if (editingId) await api.put('products.php', { ...payload, id: editingId }, authHeaders(token))
      else await api.post('products.php', payload, authHeaders(token))
      setShowModal(false)
      toast(editingId ? 'Товар оновлено' : 'Товар створено')
      await loadProducts()
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося зберегти товар')
    }
  }

  const updateVariant = (index, patch) => {
    setFormData((current) => ({
      ...current,
      variants: current.variants.map((item, idx) => idx === index ? { ...item, ...patch } : item),
    }))
  }

  const applyBulkPercent = () => {
    if (!salePercentOf({ salePercent: bulkPercent })) return
    setFormData((current) => ({
      ...current,
      variants: current.variants.map((variant) => ({ ...variant, salePercent: bulkPercent, salePrice: '' })),
    }))
  }

  const addVariant = () => {
    setFormData((current) => ({
      ...current,
      variants: [...(Array.isArray(current.variants) ? current.variants : []), { label: '', price: '', quantity: 0, sku: '' }],
    }))
  }

  const removeVariant = (index) => {
    setFormData((current) => {
      const next = (Array.isArray(current.variants) ? current.variants : []).filter((_, idx) => idx !== index)
      return {
        ...current,
        variants: next.length ? next : [{ label: '', price: '', quantity: 0, sku: '' }],
      }
    })
  }

  const uploadImages = async (files) => {
    const list = Array.from(files || [])
    if (!list.length) return

    const uploaded = []
    for (const file of list) {
      const body = new FormData()
      body.append('file', file)
      const res = await api.post('upload-image.php', body, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
      uploaded.push(res.data.url)
    }

    setFormData((current) => {
      const currentGallery = Array.isArray(current.image_gallery) ? current.image_gallery : []
      const nextGallery = [...currentGallery, ...uploaded]
      return {
        ...current,
        image_url: current.image_url || nextGallery[0] || '',
        image_gallery: nextGallery,
      }
    })
  }

  const publishedCount = products.filter(item => Number(item.is_published) === 1).length
  const onSaleCount = products.filter(item => item.sale_active).length

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Склад</p>
          <h2>Товари</h2>
          <p className="muted">CRM-каталог, який одночасно працює для замовлень і для сайту.</p>
        </div>
        <div className="page-actions">
          <button onClick={refreshMerchantFeed} className="btn-secondary" disabled={merchantRefreshing}>
            <RefreshCw size={16} />{merchantRefreshing ? 'Оновлення...' : 'Оновити Merchant'}
          </button>
          <button onClick={handleAdd} className="btn-primary">Новий товар</button>
        </div>
      </div>
      <div className="grid stats-grid">
        <Card title="Усього товарів" value={products.length} icon={Package} color="blue" />
        <Card title="Опубліковано на сайті" value={publishedCount} icon={Globe} color="green" />
        <Card title="Залишок на складі" value={products.reduce((sum, item) => sum + Number(item.quantity || 0), 0)} icon={Boxes} color="orange" />
        <Card title="Зараз на акції" value={onSaleCount} icon={BadgePercent} color="red" />
      </div>
      {error && <div className="alert">{error}</div>}
      {merchantStatus && <div className={`alert ${merchantStatus.includes('оновлено') ? 'success' : ''}`}>{merchantStatus}</div>}
      <section className="card">
        <Table
          columns={[
            { key: 'image_url', label: 'Фото', render: (value) => value ? <img src={value} alt="" className="thumb" loading="lazy" /> : <span className="thumb thumb-empty"><Package size={16} /></span> },
            { key: 'id', label: 'ID' },
            { key: 'sort_order', label: 'Порядок' },
            { key: 'name', label: 'Назва' },
            { key: 'slug', label: 'Slug' },
            { key: 'category', label: 'Категорія' },
            { key: 'variants', label: 'Обʼєми', render: (value) => Array.isArray(value) ? value.length : 0 },
            { key: 'price', label: 'Ціна від', render: (value) => `${Number(value || 0).toLocaleString('uk-UA')} грн` },
            { key: 'quantity', label: 'Кількість' },
            {
              key: 'sale_enabled',
              label: 'Акція',
              render: (value, row) => {
                if (!Number(value)) return <span className="muted">—</span>
                const status = windowStatus(true, row.sale_starts_at, row.sale_ends_at)
                const best = Math.max(0, ...(row.variants || []).map(variantPercent))
                return <span className={`status ${status.tone}`}>−{best}% · {status.label}</span>
              },
            },
            { key: 'is_published', label: 'Сайт', render: (value) => <span className={`status ${Number(value) ? 'green' : 'orange'}`}>{Number(value) ? 'Опубліковано' : 'Приховано'}</span> },
          ]}
          data={products}
          loading={loading}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      </section>
      <Modal isOpen={showModal} title={editingId ? 'Редагувати товар' : 'Новий товар'} onClose={() => setShowModal(false)} size="xl">
        <div className="settings-form">
          <div className="form-section">
            <div className="section-title"><span>Основне</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Назва</span><input placeholder="Назва товару" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Категорія</span><input placeholder="Напр. Шампуні" value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Slug</span><input placeholder="Порожній — згенерується автоматично" value={formData.slug || ''} onChange={e => setFormData({ ...formData, slug: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Порядок на сайті</span><input type="number" placeholder="0" value={formData.sort_order} onChange={e => setFormData({ ...formData, sort_order: e.target.value })} className="input-field" /></label>
            </div>
            <label className="favorite-toggle"><input type="checkbox" checked={Boolean(Number(formData.is_published))} onChange={e => setFormData({ ...formData, is_published: e.target.checked ? 1 : 0 })} /><span>Показувати на сайті</span></label>
          </div>
          <div className="form-section">
            <div className="page-head">
              <div className="section-title order-items-title"><span>Варіанти / обʼєми</span></div>
              <button onClick={addVariant} className="btn-secondary"><Plus size={16} />Додати обʼєм</button>
            </div>
            <div className="order-items">
              <div className="variant-head">
                <span>Обʼєм</span><span>Ціна</span><span>Кількість</span><span>SKU</span><span />
              </div>
              {formData.variants.map((variant, index) => (
                <div className="variant-row" key={index}>
                  <input placeholder="Напр. 400 мл" value={variant.label} onChange={e => updateVariant(index, { label: e.target.value })} className="input-field" />
                  <input placeholder="Ціна, грн" inputMode="decimal" value={variant.price} onChange={e => updateVariant(index, { price: e.target.value })} className="input-field" />
                  <input type="number" placeholder="0" value={variant.quantity} onChange={e => updateVariant(index, { quantity: e.target.value })} className="input-field" />
                  <input placeholder="SKU для Merchant" value={variant.sku || ''} onChange={e => updateVariant(index, { sku: e.target.value })} className="input-field" />
                  <button onClick={() => removeVariant(index)} className="icon-btn tone-red" aria-label="Видалити варіант"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          </div>
          <div className="form-section">
            <div className="section-title"><span>Акція</span></div>
            <label className="favorite-toggle">
              <input type="checkbox" checked={Boolean(Number(formData.sale_enabled))} onChange={e => setFormData({ ...formData, sale_enabled: e.target.checked ? 1 : 0 })} />
              <span><BadgePercent size={16} />Товар на акції</span>
            </label>
            {Boolean(Number(formData.sale_enabled)) && (
              <>
                <div className="form-grid">
                  <label className="field"><span className="label">Початок акції</span><input type="datetime-local" value={formData.sale_starts_at || ''} onChange={e => setFormData({ ...formData, sale_starts_at: e.target.value })} className="input-field" /></label>
                  <label className="field"><span className="label">Кінець акції</span><input type="datetime-local" value={formData.sale_ends_at || ''} onChange={e => setFormData({ ...formData, sale_ends_at: e.target.value })} className="input-field" /></label>
                  <label className="field">
                    <span className="label">Знижка на всі обʼєми, %</span>
                    <span className="sale-bulk">
                      <input placeholder="Напр. 15" inputMode="decimal" value={bulkPercent} onChange={e => setBulkPercent(e.target.value)} className="input-field" />
                      <button type="button" onClick={applyBulkPercent} className="btn-secondary">Застосувати</button>
                    </span>
                  </label>
                </div>
                <p className="muted sale-hint">Порожні дати — акція діє одразу і без кінця. Час — київський.</p>
                <div className="order-items">
                  <div className="sale-head"><span>Обʼєм</span><span>Стара ціна</span><span>Знижка, %</span><span>Нова ціна</span><span /></div>
                  {formData.variants.map((variant, index) => {
                    const pct = variantPercent(variant)
                    const byPercent = salePercentOf(variant) > 0
                    const name = variant.label || `обʼєму ${index + 1}`
                    return (
                      <div className="sale-row" key={index}>
                        <span>{variant.label || `Обʼєм ${index + 1}`}</span>
                        <span className="sale-old">{Number(variant.price) ? `${Number(variant.price).toLocaleString('uk-UA')} грн` : '—'}</span>
                        <input placeholder="Напр. 15" inputMode="decimal" value={variant.salePercent ?? ''} onChange={e => updateVariant(index, { salePercent: e.target.value, salePrice: '' })} className="input-field" aria-label={`Знижка у відсотках для ${name}`} />
                        <input placeholder="Або ціна" inputMode="decimal" value={byPercent ? salePriceOf(variant) : (variant.salePrice ?? '')} onChange={e => updateVariant(index, { salePrice: e.target.value, salePercent: '' })} className="input-field" aria-label={`Нова ціна для ${name}`} />
                        <span className={pct ? 'status green' : 'muted'}>{pct ? `−${pct}%` : '—'}</span>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>
          <div className="form-section">
            <div className="section-title"><span>Фото</span></div>
            <label className="field">
              <span className="label">Завантажити фото</span>
              <input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e => uploadImages(e.target.files).catch(() => setError('Не вдалося завантажити фото'))} className="input-field" />
            </label>
            <label className="field">
              <span className="label">Головне фото (URL)</span>
              <input
                placeholder="https://..."
                value={formData.image_url || ''}
                onChange={e => setFormData({
                  ...formData,
                  image_url: e.target.value,
                  image_gallery: [e.target.value, ...(Array.isArray(formData.image_gallery) ? formData.image_gallery.slice(1) : [])],
                })}
                className="input-field"
              />
            </label>
            <label className="field">
              <span className="label">Галерея фото</span>
              <textarea
                placeholder="Кожне посилання з нового рядка"
                value={Array.isArray(formData.image_gallery) ? formData.image_gallery.join('\n') : ''}
                onChange={e => setFormData({
                  ...formData,
                  image_gallery: e.target.value.split(/\r?\n/).map(item => item.trim()).filter(Boolean),
                })}
                className="input-field textarea-field"
              />
            </label>
          </div>
          <div className="form-section">
            <div className="section-title"><span>Google Merchant</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Merchant title</span><input placeholder="Заголовок для фіда" value={formData.merchant_title || ''} onChange={e => setFormData({ ...formData, merchant_title: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Посилання на сайті</span><input value={formData.slug ? `/products/${formData.slug}/` : 'Slug буде згенеровано автоматично'} readOnly className="input-field" /></label>
            </div>
            <label className="field">
              <span className="label">Merchant description</span>
              <textarea placeholder="Опис для фіда" value={formData.merchant_description || ''} onChange={e => setFormData({ ...formData, merchant_description: e.target.value })} className="input-field textarea-field" />
            </label>
          </div>
          <div className="form-section">
            <div className="section-title"><span>Опис для сайту</span></div>
            <ProductDescriptionEditor
              value={formData.description || ''}
              onChange={(description) => setFormData({ ...formData, description })}
            />
          </div>
          <div className="form-section">
            <div className="section-title"><span>English translation</span></div>
            <div className="form-grid">
              <label className="field"><span className="label">Product name</span><input placeholder="English product name" value={formData.name_en || ''} onChange={e => setFormData({ ...formData, name_en: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Category</span><input placeholder="English category" value={formData.category_en || ''} onChange={e => setFormData({ ...formData, category_en: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Merchant title</span><input placeholder="English Merchant title" value={formData.merchant_title_en || ''} onChange={e => setFormData({ ...formData, merchant_title_en: e.target.value })} className="input-field" /></label>
              <label className="field"><span className="label">Merchant description</span><input placeholder="English Merchant description" value={formData.merchant_description_en || ''} onChange={e => setFormData({ ...formData, merchant_description_en: e.target.value })} className="input-field" /></label>
            </div>
            <ProductDescriptionEditor
              value={formData.description_en || ''}
              onChange={(description_en) => setFormData({ ...formData, description_en })}
            />
          </div>
          <div className="form-actions order-form-actions">
            <button onClick={handleSave} className="btn-primary">Зберегти</button>
            <button onClick={() => setShowModal(false)} className="btn-secondary">Скасувати</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
