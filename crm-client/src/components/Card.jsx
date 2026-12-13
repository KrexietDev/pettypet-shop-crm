export default function Card({ title, value, hint, icon: Icon, color = 'blue' }) {
  return (
    <div className="card metric-card">
      <div>
        <p className="metric-label">{title}</p>
        <p className="metric-value">{value}</p>
        {hint && <p className="metric-hint">{hint}</p>}
      </div>
      {Icon && (
        <div className={`metric-icon tone-${color}`}>
          <Icon size={30} />
        </div>
      )}
    </div>
  )
}
