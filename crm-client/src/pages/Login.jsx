import { useEffect, useRef, useState } from 'react'
import { Lock, Mail } from 'lucide-react'
import { api } from '../utils/api'

const TURNSTILE_SITE_KEY = import.meta.env.DEV ? '' : '0x4AAAAAADyH8JFrY3DHuQPv'

export default function Login({ onLogin }) {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')

  const turnstileBoxRef = useRef(null)
  const widgetIdRef = useRef(null)

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return

    const renderWidget = () => {
      if (!turnstileBoxRef.current || !window.turnstile || widgetIdRef.current) return
      widgetIdRef.current = window.turnstile.render(turnstileBoxRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => setCaptchaToken(token),
        'expired-callback': () => setCaptchaToken(''),
        'error-callback': () => setCaptchaToken(''),
      })
    }

    if (window.turnstile) {
      renderWidget()
      return
    }

    let script = document.getElementById('cf-turnstile-script')
    if (!script) {
      script = document.createElement('script')
      script.id = 'cf-turnstile-script'
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }
    script.addEventListener('load', renderWidget)
    return () => script.removeEventListener('load', renderWidget)
  }, [])

  const resetCaptcha = () => {
    setCaptchaToken('')
    if (window.turnstile && widgetIdRef.current) {
      window.turnstile.reset(widgetIdRef.current)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')

    if (!login.trim() || !password.trim()) {
      setError('Вкажіть логін і пароль')
      return
    }

    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setError('Підтвердіть, що ви не робот')
      return
    }

    setLoading(true)
    try {
      const res = await api.post('login.php', { login, password, turnstileToken: captchaToken })
      onLogin(res.data.token, res.data)
    } catch (err) {
      setError(err.response?.data?.error || 'Не вдалося увійти. Перевірте логін і пароль.')
      resetCaptcha()
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-hero">
        <div className="brand-mark">PP</div>
        <div>
          <h1 className="login-title">PettyPet CRM</h1>
          <p className="login-subtitle">Робочий простір для замовлень, клієнтів, товарів і накладних.</p>
        </div>
      </section>

      <section className="login-panel-wrap">
        <div className="login-card">
          <p className="eyebrow">Вхід</p>
          <h2 style={{ marginTop: 10, fontSize: 30 }}>Панель керування</h2>
          <p className="muted" style={{ marginTop: 8 }}>Увійдіть, щоб продовжити роботу</p>

          <form onSubmit={submit} className="form-stack">
            {error && <div className="alert">{error}</div>}
            <label className="field">
              <span className="label">Логін</span>
              <span className="input-wrap">
                <Mail size={19} />
                <input value={login} onChange={e => setLogin(e.target.value)} className="input-field has-icon" disabled={loading} autoComplete="username" />
              </span>
            </label>
            <label className="field">
              <span className="label">Пароль</span>
              <span className="input-wrap">
                <Lock size={19} />
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} className="input-field has-icon" disabled={loading} autoComplete="current-password" />
              </span>
            </label>
            {TURNSTILE_SITE_KEY && <div ref={turnstileBoxRef} />}
            <button type="submit" disabled={loading || (Boolean(TURNSTILE_SITE_KEY) && !captchaToken)} className="btn-primary">{loading ? 'Вхід...' : 'Увійти'}</button>
          </form>
        </div>
      </section>
    </main>
  )
}
