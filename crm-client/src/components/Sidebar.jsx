import { BarChart3, LayoutDashboard, Users, ShoppingCart, Package, Settings, X, ReceiptText, HandCoins, Globe, BookOpen, MessageSquareQuote, Gift } from 'lucide-react'

const groups = [
  {
    label: 'Продажі',
    tabs: [
      { id: 'dashboard', label: 'Огляд', icon: LayoutDashboard },
      { id: 'orders', label: 'Замовлення', icon: ShoppingCart },
      { id: 'websiteOrders', label: 'Заявки із сайту', icon: Globe },
      { id: 'analytics', label: 'Аналітика', icon: BarChart3 },
    ],
  },
  {
    label: 'База',
    tabs: [
      { id: 'clients', label: 'Клієнти', icon: Users },
      { id: 'products', label: 'Товари', icon: Package },
      { id: 'promotions', label: 'Акції та набори', icon: Gift },
      { id: 'reviews', label: 'Відгуки', icon: MessageSquareQuote },
    ],
  },
  {
    label: 'Фінанси',
    tabs: [
      { id: 'salary', label: 'Зарплата', icon: HandCoins },
      { id: 'expenses', label: 'Витрати', icon: ReceiptText },
    ],
  },
  {
    label: 'Система',
    tabs: [
      { id: 'training', label: 'Навчання', icon: BookOpen },
      { id: 'settings', label: 'Налаштування', icon: Settings },
    ],
  },
]

export default function Sidebar({ isOpen, toggleSidebar, activeTab, onTabChange, badges = {} }) {
  return (
    <>
      {isOpen && <button className="mobile-overlay" onClick={toggleSidebar} aria-label="Закрити меню" />}
      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-head">
          <strong>Меню</strong>
          <button onClick={toggleSidebar} className="icon-btn" aria-label="Закрити меню">
            <X size={20} />
          </button>
        </div>
        <nav className="nav">
          {groups.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-group-label">{group.label}</span>
              {group.tabs.map((tab) => {
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      onTabChange(tab.id)
                      if (window.innerWidth < 980) toggleSidebar()
                    }}
                    className={`nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                  >
                    <Icon size={20} />
                    <span>{tab.label}</span>
                    {Number(badges[tab.id]) > 0 && <span className="nav-badge">{badges[tab.id]}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
      </aside>
    </>
  )
}
