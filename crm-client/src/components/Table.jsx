import { Trash2, Edit2 } from 'lucide-react'

export default function Table({ columns, data, onEdit, onDelete, actions, loading = false, emptyText = 'Даних поки немає' }) {
  if (loading) return <div className="empty-state">Завантаження...</div>
  if (data.length === 0) return <div className="empty-state">{emptyText}</div>

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map(col => <th key={col.key}>{col.label}</th>)}
            {(onEdit || onDelete || actions) && <th>Дії</th>}
          </tr>
        </thead>
        <tbody>
          {data.map(row => (
            <tr
              key={row.id}
              className={onEdit ? 'row-clickable' : undefined}
              onClick={onEdit ? (e) => { if (!e.target.closest('button, a, input, select, textarea')) onEdit(row) } : undefined}
            >
              {columns.map(col => (
                <td key={col.key} data-label={col.label}>{col.render ? col.render(row[col.key], row) : row[col.key]}</td>
              ))}
              {(onEdit || onDelete || actions) && (
                <td data-label="Дії">
                  <div className="row-actions">
                    {actions?.(row)}
                    {onEdit && (
                      <button onClick={() => onEdit(row)} className="icon-btn" aria-label="Редагувати">
                        <Edit2 size={16} />
                      </button>
                    )}
                    {onDelete && (
                      <button onClick={() => onDelete(row.id)} className="icon-btn tone-red" aria-label="Видалити">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
