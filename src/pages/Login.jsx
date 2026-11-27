import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, setKey } from '../api'
import { KeyRound, ShieldCheck } from 'lucide-react'

export default function Login() {
  const [key, setKeyInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const nav = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    if (!key.trim()) return
    setLoading(true)
    setError('')
    try {
      const res = await api.auth(key.trim())
      if (res.ok) {
        sessionStorage.removeItem('__v_intro_shown')
        setKey(key.trim())
        nav('/dashboard')
      } else {
        setError(res.error || 'Erişim reddedildi. Geçersiz anahtar.')
      }
    } catch {
      setError('Bağlantı hatası.')
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold tracking-widest text-white font-mono">
            ASHFIR
          </h1>
        </div>

        <div className="bg-[#0a0a0a] border border-neutral-800 rounded-lg p-6">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-[11px] font-mono font-bold text-neutral-400 uppercase tracking-widest mb-2">
                Erişim Anahtarı
              </label>
              <div className="flex items-center bg-black border border-neutral-800 focus-within:border-white rounded-md overflow-hidden">
                <div className="pl-3.5 pr-2.5 py-2.5 border-r border-neutral-800">
                  <KeyRound className="w-4 h-4 text-neutral-400" />
                </div>
                <input
                  className="w-full bg-transparent text-white placeholder-neutral-700 px-3 py-2.5 text-sm font-mono tracking-wider outline-none"
                  placeholder="ASH-XXXXXXXX"
                  value={key}
                  onChange={(e) => { setKeyInput(e.target.value.toUpperCase()); setError('') }}
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              {error && (
                <p className="mt-3 text-red-400 text-xs font-mono bg-red-950/30 p-2 rounded border border-red-900/50">
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !key.trim()}
              className="w-full btn-primary flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'DOĞRULANIYOR...' : 'GİRİŞ YAP'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
