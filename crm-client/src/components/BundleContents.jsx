import { Gift } from 'lucide-react'

export default function BundleContents({ items }) {
  if (!Array.isArray(items) || !items.length) return null
  return (
    <div className="bundle-contents">
      <span className="bundle-contents-title"><Gift size={14} />Склад набору</span>
      <ul>
        {items.map((item, idx) => (
          <li key={idx}>
            <span>{item.name}{item.volume ? ` · ${item.volume}` : ''}</span>
            <b>×{item.qty || 1}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}
