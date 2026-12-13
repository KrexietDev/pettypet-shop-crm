import { LogOut, Menu } from 'lucide-react'

export default function Header({ user, onLogout, toggleSidebar }) {
  return (
    <header className="header">
      <div className="header-title">
        <button onClick={toggleSidebar} className="icon-btn menu-toggle" aria-label="Відкрити меню">
          <Menu size={22} />
        </button>
        <div className="brand-mark" style={{ width: 38, height: 38 }}>PP</div>
        <h1>PettyPet CRM</h1>
      </div>
      <div className="header-actions">
        <span className="muted">Вітаю, {user?.login || 'admin'}</span>
        <button onClick={onLogout} className="btn-danger">
          <LogOut size={18} />
          Вийти
        </button>
      </div>
    </header>
  )
}
