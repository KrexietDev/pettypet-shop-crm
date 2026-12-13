import { useCallback, useEffect, useState } from 'react'
import { Card, Modal, Table } from '../components'
import { MessageSquare, Star, Eye, EyeOff } from 'lucide-react'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'

const emptyReview = {
  id: null,
  authorName: '',
  authorRole: '',
  rating: 5,
  text: '',
  imageUrl: '',
  sortOrder: 0,
  isPublished: 1,
}

export default function ReviewsPage({ token }) {
  const [reviews, setReviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [formData, setFormData] = useState(emptyReview)

  const loadReviews = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('reviews.php', authHeaders(token))
      setReviews(asArray(res.data))
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося завантажити відгуки.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    Promise.resolve().then(loadReviews)
  }, [loadReviews])

  const saveReview = async () => {
    try {
      if (formData.id) {
        await api.put('reviews.php', formData, authHeaders(token))
      } else {
        await api.post('reviews.php', formData, authHeaders(token))
      }
      setShowModal(false)
      setFormData(emptyReview)
      toast('Відгук збережено')
      await loadReviews()
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося зберегти відгук.')
    }
  }

  const deleteReview = async (id) => {
    if (!await confirmDialog('Видалити відгук? Він зникне із сайту.')) return
    try {
      await api.delete(`reviews.php?id=${id}`, authHeaders(token))
      toast('Відгук видалено')
      await loadReviews()
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося видалити відгук.')
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Контент</p>
          <h2>Відгуки</h2>
          <p className="muted">Додавайте реальні відгуки клієнтів для головної сторінки сайту. Тут керуються текст, автор, рейтинг і порядок показу.</p>
        </div>
        <button onClick={() => { setFormData(emptyReview); setShowModal(true) }} className="btn-primary">Новий відгук</button>
      </div>

      <div className="grid stats-grid">
        <Card title="Усього відгуків" value={reviews.length} icon={MessageSquare} color="blue" />
        <Card title="Опубліковано" value={reviews.filter((item) => Number(item.isPublished) === 1).length} icon={Eye} color="green" />
        <Card title="Приховано" value={reviews.filter((item) => Number(item.isPublished) !== 1).length} icon={EyeOff} color="orange" />
        <Card title="Середній рейтинг" value={reviews.length ? (reviews.reduce((sum, item) => sum + Number(item.rating || 0), 0) / reviews.length).toFixed(1) : '—'} icon={Star} color="blue" />
      </div>

      {error && <div className="alert">{error}</div>}

      <section className="card">
        <Table
          columns={[
            { key: 'sortOrder', label: 'Порядок' },
            { key: 'authorName', label: 'Автор' },
            { key: 'authorRole', label: 'Роль / місто' },
            { key: 'rating', label: 'Рейтинг', render: (value) => `★ ${value}` },
            { key: 'text', label: 'Текст', render: (value) => String(value || '').slice(0, 120) + (String(value || '').length > 120 ? '…' : '') },
            { key: 'isPublished', label: 'Сайт', render: (value) => <span className={`status ${Number(value) ? 'green' : 'orange'}`}>{Number(value) ? 'Показується' : 'Приховано'}</span> },
          ]}
          data={reviews}
          loading={loading}
          onEdit={(row) => { setFormData(row); setShowModal(true) }}
          onDelete={deleteReview}
        />
      </section>

      <Modal isOpen={showModal} title={formData.id ? 'Редагувати відгук' : 'Новий відгук'} onClose={() => setShowModal(false)} size="lg">
        <div className="settings-form">
          <div className="form-grid">
            <label className="field"><span className="label">Ім'я автора</span><input placeholder="Напр. Олена" value={formData.authorName} onChange={e => setFormData({ ...formData, authorName: e.target.value })} className="input-field" /></label>
            <label className="field"><span className="label">Роль, салон або місто</span><input placeholder="Напр. грумер, Київ" value={formData.authorRole} onChange={e => setFormData({ ...formData, authorRole: e.target.value })} className="input-field" /></label>
            <label className="field"><span className="label">Рейтинг (1–5)</span><input type="number" min="1" max="5" value={formData.rating} onChange={e => setFormData({ ...formData, rating: Number(e.target.value || 5) })} className="input-field" /></label>
            <label className="field"><span className="label">Порядок показу</span><input type="number" value={formData.sortOrder} onChange={e => setFormData({ ...formData, sortOrder: Number(e.target.value || 0) })} className="input-field" /></label>
            <label className="field"><span className="label">Фото автора (URL)</span><input placeholder="Необов'язково" value={formData.imageUrl || ''} onChange={e => setFormData({ ...formData, imageUrl: e.target.value })} className="input-field" /></label>
            <label className="favorite-toggle"><input type="checkbox" checked={Boolean(Number(formData.isPublished))} onChange={e => setFormData({ ...formData, isPublished: e.target.checked ? 1 : 0 })} /><span>Показувати на сайті</span></label>
          </div>
          <label className="field"><span className="label">Текст відгуку</span><textarea placeholder="Що сподобалось клієнту" value={formData.text} onChange={e => setFormData({ ...formData, text: e.target.value })} className="input-field textarea-field" /></label>
          <div className="form-actions">
            <button onClick={saveReview} className="btn-primary">Зберегти</button>
            <button onClick={() => setShowModal(false)} className="btn-secondary">Скасувати</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
