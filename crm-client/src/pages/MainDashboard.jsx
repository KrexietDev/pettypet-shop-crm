import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Header, Sidebar, Toasts, Confirmer } from '../components'
import { api, asArray, authHeaders } from '../utils/api'

const Dashboard = lazy(() => import('./Dashboard'))
const Analytics = lazy(() => import('./Analytics'))
const Orders = lazy(() => import('./Orders'))
const WebsiteOrders = lazy(() => import('./WebsiteOrders'))
const Salary = lazy(() => import('./Salary'))
const Clients = lazy(() => import('./Clients'))
const Products = lazy(() => import('./Products'))
const Expenses = lazy(() => import('./Expenses'))
const Settings = lazy(() => import('./Settings'))
const Training = lazy(() => import('./Training'))
const Reviews = lazy(() => import('./Reviews'))
const Promotions = lazy(() => import('./Promotions'))

export default function MainDashboard({ token, user, onLogout }) {
  const [activeTab, setActiveTab] = useState('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [newLeadsCount, setNewLeadsCount] = useState(0)
  const [orderDraftClient, setOrderDraftClient] = useState(null)
  const [weakPassword, setWeakPassword] = useState(() => localStorage.getItem('pp_weak_password') === '1')

  const dismissWeakPassword = () => {
    localStorage.removeItem('pp_weak_password')
    setWeakPassword(false)
  }

  const loadNewLeadsCount = useCallback(async () => {
    try {
      const res = await api.get('website-orders.php', authHeaders(token))
      setNewLeadsCount(asArray(res.data).filter((order) => order.status === 'new').length)
    } catch {
      // badge only, not critical
    }
  }, [token])

  useEffect(() => {
    Promise.resolve().then(loadNewLeadsCount)
    const timer = setInterval(loadNewLeadsCount, 60000)
    return () => clearInterval(timer)
  }, [loadNewLeadsCount, activeTab])

  const createOrderForClient = (client) => {
    setOrderDraftClient(client)
    setActiveTab('orders')
  }

  const pages = {
    dashboard: <Dashboard token={token} />,
    analytics: <Analytics token={token} />,
    orders: <Orders token={token} draftClient={orderDraftClient} onDraftConsumed={() => setOrderDraftClient(null)} />,
    websiteOrders: <WebsiteOrders token={token} />,
    salary: <Salary token={token} />,
    clients: <Clients token={token} onCreateOrder={createOrderForClient} />,
    products: <Products token={token} />,
    promotions: <Promotions token={token} />,
    expenses: <Expenses token={token} />,
    reviews: <Reviews token={token} />,
    training: <Training />,
    settings: <Settings token={token} />
  }

  return (
    <div className="app-shell">
      <Header user={user} onLogout={onLogout} toggleSidebar={() => setSidebarOpen(true)} />
      {weakPassword && (
        <div className="alert global-alert">
          <span>У вашого акаунта занадто простий пароль. Змініть його у вкладці «Налаштування» (мінімум 8 символів).</span>
          <div className="global-alert-actions">
            <button className="btn-secondary" onClick={() => { setActiveTab('settings'); dismissWeakPassword() }}>До налаштувань</button>
            <button className="icon-btn" onClick={dismissWeakPassword} aria-label="Закрити попередження">✕</button>
          </div>
        </div>
      )}
      <div className="layout">
        <Sidebar
          isOpen={sidebarOpen}
          toggleSidebar={() => setSidebarOpen(false)}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          badges={{ websiteOrders: newLeadsCount }}
        />
        <main className="content">
          <Suspense fallback={<div className="page"><p className="eyebrow">Завантаження...</p></div>}>
            {pages[activeTab] || pages.dashboard}
          </Suspense>
        </main>
      </div>
      <Toasts />
      <Confirmer />
    </div>
  )
}
