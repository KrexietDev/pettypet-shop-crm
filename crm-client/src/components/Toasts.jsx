import { useEffect, useState } from 'react'
import { CheckCircle, AlertTriangle } from 'lucide-react'
import { subscribeToToasts } from '../utils/notify'

export default function Toasts() {
  const [items, setItems] = useState([])

  useEffect(() => subscribeToToasts((item) => {
    setItems((current) => [...current.slice(-3), item])
    setTimeout(() => {
      setItems((current) => current.filter((entry) => entry.id !== item.id))
    }, 3200)
  }), [])

  if (!items.length) return null

  return (
    <div className="toasts">
      {items.map((item) => (
        <div key={item.id} className={`toast ${item.tone}`}>
          {item.tone === 'error' ? <AlertTriangle size={18} /> : <CheckCircle size={18} />}
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  )
}
