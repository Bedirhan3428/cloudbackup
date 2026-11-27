import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { api, getKey, clearKey } from './api'
import Login from './pages/Login'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Files from './pages/Files'
import Settings from './pages/Settings'
import Logs from './pages/Logs'
import SystemMap from './pages/SystemMap'
import IncomingFiles from './pages/IncomingFiles'

const SESSION_TIMEOUT_MS = 30 * 60 * 1000

function Protected({ children }) {
  return getKey() ? children : <Navigate to="/login" replace />
}

export default function App() {
  const [stage, setStage] = useState(() => {
    const s1 = sessionStorage.getItem('__v_stage1') === 'true'
    const s2 = sessionStorage.getItem('__v_stage2') === 'true'
    const exp = Number(sessionStorage.getItem('__v_expires') || 0)
    if (s1 && s2 && exp > Date.now()) return 'ready'
    if (s1) return 'gate2'
    return 'camouflage'
  })

  // Stage 1 (Deployment Not Found camouflage)
  const [passwordInput, setPasswordInput] = useState('')
  const [showInput, setShowInput] = useState(false)

  // Stage 2 (Firebase Security Password)
  const [gate2Input, setGate2Input] = useState('')
  const [gate2Error, setGate2Error] = useState('')
  const [gate2Loading, setGate2Loading] = useState(false)
  const [lockoutSecs, setLockoutSecs] = useState(0)

  // Lockout countdown timer
  useEffect(() => {
    const checkLock = () => {
      const until = Number(localStorage.getItem('__v_lockout_until') || 0)
      if (until > Date.now()) {
        setLockoutSecs(Math.ceil((until - Date.now()) / 1000))
      } else {
        setLockoutSecs(0)
      }
    }
    checkLock()
    const t = setInterval(checkLock, 1000)
    return () => clearInterval(t)
  }, [])

  // Inactivity / session timeout layer
  useEffect(() => {
    if (stage !== 'ready') return
    const refreshActivity = () => {
      sessionStorage.setItem('__v_expires', String(Date.now() + SESSION_TIMEOUT_MS))
    }
    const checkSession = () => {
      const exp = Number(sessionStorage.getItem('__v_expires') || 0)
      if (Date.now() > exp) {
        sessionStorage.removeItem('__v_stage1')
        sessionStorage.removeItem('__v_stage2')
        sessionStorage.removeItem('__v_expires')
        clearKey()
        setStage('camouflage')
      }
    }
    window.addEventListener('mousedown', refreshActivity)
    window.addEventListener('keydown', refreshActivity)
    const interval = setInterval(checkSession, 15000)
    return () => {
      window.removeEventListener('mousedown', refreshActivity)
      window.removeEventListener('keydown', refreshActivity)
      clearInterval(interval)
    }
  }, [stage])

  const handlePasswordChange = (e) => {
    const val = e.target.value
    setPasswordInput(val)
    if (val === 'ashfir_admin') {
      sessionStorage.setItem('__v_stage1', 'true')
      setPasswordInput('')
      setStage('gate2')
    }
  }

  const handleGate2Submit = async (e) => {
    e.preventDefault()
    if (lockoutSecs > 0 || gate2Loading) return
    if (!gate2Input.trim()) {
      setGate2Error('Şifre boş olamaz.')
      return
    }
    setGate2Loading(true)
    setGate2Error('')
    try {
      const res = await api.verifyGatePassword(gate2Input.trim())
      if (res.ok) {
        localStorage.removeItem('__v_failed_attempts')
        localStorage.removeItem('__v_lockout_until')
        sessionStorage.setItem('__v_stage2', 'true')
        sessionStorage.setItem('__v_expires', String(Date.now() + SESSION_TIMEOUT_MS))
        setGate2Input('')
        setStage('ready')
      } else {
        const failed = Number(localStorage.getItem('__v_failed_attempts') || 0) + 1
        localStorage.setItem('__v_failed_attempts', String(failed))
        if (failed >= 5) {
          localStorage.setItem('__v_lockout_until', String(Date.now() + 60000))
          setGate2Error('Çok fazla hatalı deneme. 60 saniye kilitlendi.')
        } else {
          setGate2Error(res.error || `Hatalı şifre. Kalan hak: ${5 - failed}`)
        }
      }
    } catch {
      setGate2Error('Doğrulama bağlantısı kurulamadı.')
    }
    setGate2Loading(false)
  }

  if (stage === 'camouflage') {
    return (
      <div
        style={{
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
          background: '#000',
          color: '#fff',
          height: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          margin: 0,
          padding: '20px',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ maxWidth: '600px', width: '100%', padding: '40px 20px' }}>
          <div style={{ marginBottom: '40px' }} onClick={() => setShowInput(!showInput)}>
            <svg width="40" height="35" viewBox="0 0 76 65" fill="#fff">
              <path d="M37.5274 0L75.0548 65H0L37.5274 0Z" />
            </svg>
          </div>

          <h1 style={{ fontSize: '24px', fontWeight: 600, marginBottom: '16px', letterSpacing: '-0.02em' }}>
            DEPLOYMENT_NOT_FOUND
          </h1>

          <p style={{ color: '#888', fontSize: '15px', lineHeight: '1.6', marginBottom: '24px' }}>
            The deployment you tried to access does not exist or has been deleted. If you are the owner, please log in to Vercel to check the status of your deployment.
          </p>

          <hr style={{ border: 'none', borderTop: '1px solid #333', margin: '24px 0' }} />

          <div style={{ display: 'flex', gap: '20px', fontSize: '13px', color: '#666' }}>
            <div>
              <span style={{ color: '#444' }}>Code:</span> DEPLOYMENT_NOT_FOUND
            </div>
            <div>
              <span style={{ color: '#444' }}>ID:</span> sfo1::4f9a8c12b
            </div>
          </div>
        </div>

        <div
          style={{
            position: 'absolute',
            bottom: '20px',
            right: '20px',
            opacity: showInput ? 1 : 0.02,
          }}
        >
          <input
            type="password"
            placeholder="..."
            value={passwordInput}
            onChange={handlePasswordChange}
            autoComplete="off"
            style={{
              background: '#111',
              color: '#fff',
              border: '1px solid #333',
              outline: 'none',
              padding: '4px 8px',
              fontSize: '11px',
              width: '90px',
              borderRadius: '4px',
              fontFamily: 'monospace'
            }}
          />
        </div>
      </div>
    )
  }

  if (stage === 'gate2') {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-[#0a0a0a] border border-neutral-800 rounded-lg p-6">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3 mb-5">
            <h2 className="text-xs font-mono font-bold tracking-widest uppercase text-white">
              GÜVENLİK DOĞRULAMASI
            </h2>
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem('__v_stage1')
                setStage('camouflage')
              }}
              className="text-[11px] font-mono text-neutral-500 hover:text-white"
            >
              İptal
            </button>
          </div>

          <form onSubmit={handleGate2Submit} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono font-bold text-neutral-400 uppercase tracking-widest mb-2">
                Erişim Şifresi
              </label>
              <input
                type="password"
                className="inp"
                placeholder="••••••••"
                value={gate2Input}
                onChange={(e) => { setGate2Input(e.target.value); setGate2Error('') }}
                disabled={lockoutSecs > 0 || gate2Loading}
                autoFocus
                autoComplete="off"
              />
            </div>

            {gate2Error && (
              <div className="text-xs font-mono text-red-400 bg-red-950/30 border border-red-900/50 rounded p-2">
                {gate2Error}
              </div>
            )}

            <button
              type="submit"
              disabled={lockoutSecs > 0 || gate2Loading || !gate2Input.trim()}
              className="w-full btn-primary"
            >
              {lockoutSecs > 0
                ? `KİLİTLİ (${lockoutSecs}s)`
                : (gate2Loading ? 'KONTROL EDİLİYOR...' : 'DOĞRULA')}
            </button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Protected><Layout /></Protected>}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="files" element={<Files />} />
          <Route path="incoming-files" element={<IncomingFiles />} />
          <Route path="settings" element={<Settings />} />
          <Route path="logs" element={<Logs />} />
          <Route path="system-map" element={<SystemMap />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
