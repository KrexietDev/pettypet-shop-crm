import { useEffect } from 'react'
import { X } from 'lucide-react'

export default function Modal({ isOpen, title, onClose, children, size = 'md', dismissible = false }) {
  useEffect(() => {
    if (!isOpen) return
    const onKey = (e) => { if (dismissible && e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [isOpen, onClose, dismissible])

  if (!isOpen) return null

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (dismissible && e.target === e.currentTarget) onClose() }}>
      <div className={`modal-panel ${size}`}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button onClick={onClose} className="icon-btn" aria-label="Закрити">
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
