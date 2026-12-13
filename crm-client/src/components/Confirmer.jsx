import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { registerConfirm } from '../utils/notify'

export default function Confirmer() {
  const [state, setState] = useState(null)

  useEffect(() => registerConfirm((opts) => new Promise((resolve) => {
    setState({ ...opts, resolve })
  })), [])

  const close = (result) => {
    state?.resolve(result)
    setState(null)
  }

  useEffect(() => {
    if (!state) return
    const onKey = (e) => {
      if (e.key === 'Escape') close(false)
      if (e.key === 'Enter') close(true)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  if (!state) return null

  return (
    <div className="modal-backdrop confirm-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false) }}>
      <div className="modal-panel sm confirm-panel">
        <div className="confirm-body">
          <div className="confirm-icon"><AlertTriangle size={22} /></div>
          {state.title && <h3>{state.title}</h3>}
          <p>{state.message}</p>
          <div className="form-actions">
            <button
              className={state.tone === 'primary' ? 'btn-primary' : 'btn-danger'}
              onClick={() => close(true)}
              autoFocus
            >
              {state.confirmLabel || 'Видалити'}
            </button>
            <button className="btn-secondary" onClick={() => close(false)}>Скасувати</button>
          </div>
        </div>
      </div>
    </div>
  )
}
