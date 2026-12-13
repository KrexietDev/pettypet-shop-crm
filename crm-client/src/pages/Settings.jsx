import { useCallback, useEffect, useMemo, useState } from 'react'
import { Save, Settings as SettingsIcon, UserPlus, KeyRound } from 'lucide-react'
import { Card, Table } from '../components'
import { api, asArray, authHeaders } from '../utils/api'
import { toast, confirmDialog } from '../utils/notify'
import { jwtDecode } from 'jwt-decode'

const defaultSettings = {
  companyName: 'PettyPet CRM',
  email: '',
  phone: '',
  currency: 'UAH',
  timezone: 'Europe/Kyiv'
}

export default function Settings({ token }) {
  const [settings, setSettings] = useState(defaultSettings)
  const [users, setUsers] = useState([])
  const [message, setMessage] = useState('')
  const [newUser, setNewUser] = useState({ login: '', password: '' })
  const [passwords, setPasswords] = useState({})
  const [busy, setBusy] = useState(false)

  const currentUser = useMemo(() => {
    try { return jwtDecode(token) } catch { return null }
  }, [token])
  const isAdmin = currentUser?.login === 'admin'

  const loadUsers = useCallback(async () => {
    const res = await api.get('users.php', authHeaders(token))
    setUsers(asArray(res.data))
  }, [token])

  useEffect(() => {
    Promise.resolve().then(loadUsers).catch(() => setMessage('Не вдалося завантажити акаунти'))
  }, [loadUsers])

  useEffect(() => {
    api.get('settings.php', authHeaders(token))
      .then((res) => setSettings({ ...defaultSettings, ...res.data }))
      .catch(() => setMessage('Не вдалося завантажити налаштування'))
  }, [token])

  const handleChange = (key, value) => {
    setSettings(prev => ({ ...prev, [key]: value }))
  }

  const handleSave = async () => {
    setBusy(true)
    try {
      const res = await api.put('settings.php', settings, authHeaders(token))
      setSettings({ ...defaultSettings, ...res.data })
      toast('Налаштування збережено')
    } catch (err) {
      toast(err.response?.data?.error || 'Не вдалося зберегти налаштування', 'error')
    } finally {
      setBusy(false)
    }
  }

  const createUser = async () => {
    if (!isAdmin) return
    if (!newUser.login.trim()) return toast('Вкажіть логін', 'error')
    if (newUser.password.length < 8) return toast('Пароль має містити щонайменше 8 символів', 'error')
    setBusy(true)
    try {
      await api.post('users.php', { ...newUser, login: newUser.login.trim() }, authHeaders(token))
      setNewUser({ login: '', password: '' })
      await loadUsers()
      toast('Акаунт створено')
    } catch (err) {
      toast(err.response?.data?.error || 'Не вдалося створити акаунт', 'error')
    } finally {
      setBusy(false)
    }
  }

  const changePassword = async (userId) => {
    if (!isAdmin) return
    if ((passwords[userId] || '').length < 8) return toast('Пароль має містити щонайменше 8 символів', 'error')
    setBusy(true)
    try {
      await api.put('users.php', { id: userId, password: passwords[userId] }, authHeaders(token))
      setPasswords(prev => ({ ...prev, [userId]: '' }))
      toast('Пароль оновлено')
    } catch (err) {
      toast(err.response?.data?.error || 'Не вдалося змінити пароль', 'error')
    } finally {
      setBusy(false)
    }
  }

  const deleteUser = async (userId) => {
    if (!isAdmin || !await confirmDialog('Видалити акаунт? Користувач втратить доступ до CRM.')) return
    try {
      await api.delete(`users.php?id=${userId}`, authHeaders(token))
      await loadUsers()
      toast('Акаунт видалено')
    } catch (err) {
      toast(err.response?.data?.error || 'Не вдалося видалити акаунт', 'error')
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div className="page-title">
          <p className="eyebrow">Система</p>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 10 }}><SettingsIcon size={34} />Налаштування</h2>
          <p className="muted">Параметри робочої панелі та доступи команди.</p>
        </div>
      </div>

      {message && <div className="alert">{message}</div>}
      {!isAdmin && <div className="alert">Створення акаунтів і зміна паролів доступні тільки користувачу admin.</div>}

      <section className="card settings-form">
        <h3>Основні параметри</h3>
        <label className="field"><span className="label">Назва компанії</span><input value={settings.companyName} onChange={e => handleChange('companyName', e.target.value)} className="input-field" /></label>
        <label className="field"><span className="label">Email</span><input type="email" value={settings.email} onChange={e => handleChange('email', e.target.value)} className="input-field" /></label>
        <label className="field"><span className="label">Телефон</span><input type="tel" value={settings.phone} onChange={e => handleChange('phone', e.target.value)} className="input-field" /></label>
        <div className="form-grid">
          <label className="field"><span className="label">Валюта</span><select value={settings.currency} onChange={e => handleChange('currency', e.target.value)} className="input-field"><option>UAH</option><option>USD</option><option>EUR</option></select></label>
          <label className="field"><span className="label">Часовий пояс</span><select value={settings.timezone} onChange={e => handleChange('timezone', e.target.value)} className="input-field"><option>Europe/Kyiv</option><option>Europe/Berlin</option><option>UTC</option></select></label>
        </div>
        <p className="muted form-hint">Спільні для всієї команди. Змінювати може лише admin.</p>
        <button onClick={handleSave} disabled={busy || !isAdmin} className="btn-primary" style={{ justifySelf: 'end' }}><Save size={18} />{busy ? 'Зберігаю...' : 'Зберегти зміни'}</button>
      </section>

      <div className="grid two-grid">
        <Card title="Акаунтів" value={users.length} icon={UserPlus} color="blue" />
        <Card title="Доступ" value={isAdmin ? 'Admin' : 'Користувач'} icon={KeyRound} color={isAdmin ? 'green' : 'orange'} />
      </div>

      {isAdmin && (
        <section className="card settings-form">
          <h3>Новий акаунт</h3>
          <div className="form-grid">
            <label className="field"><span className="label">Логін</span><input placeholder="Напр. manager1" autoComplete="off" value={newUser.login} onChange={e => setNewUser({ ...newUser, login: e.target.value })} className="input-field" /></label>
            <label className="field"><span className="label">Пароль</span><input type="password" placeholder="Мін. 8 символів" autoComplete="new-password" value={newUser.password} onChange={e => setNewUser({ ...newUser, password: e.target.value })} className="input-field" /></label>
          </div>
          <button onClick={createUser} disabled={busy} className="btn-primary" style={{ justifySelf: 'start' }}>{busy ? 'Зберігаю...' : 'Створити акаунт'}</button>
        </section>
      )}

      <section className="card">
        <h3 style={{ marginBottom: 16 }}>Акаунти</h3>
        <Table
          columns={[
            { key: 'id', label: 'ID' },
            { key: 'login', label: 'Логін' },
            { key: 'created_at', label: 'Створено' },
            ...(isAdmin ? [{
              key: 'newPassword',
              label: 'Новий пароль',
              render: (_, { id }) => (
                <div className="row-actions password-cell">
                  <input type="password" placeholder="Новий пароль (мін. 8 символів)" aria-label="Новий пароль" autoComplete="new-password" value={passwords[id] || ''} onChange={e => setPasswords({ ...passwords, [id]: e.target.value })} className="input-field" />
                  <button onClick={() => changePassword(id)} disabled={busy || !passwords[id]} className="btn-secondary">Оновити</button>
                </div>
              )
            }] : [])
          ]}
          data={users}
          onDelete={isAdmin ? deleteUser : null}
        />
      </section>
    </div>
  )
}
