import { useEffect, useState, useRef } from 'react'
import { api } from '../api'
import { RefreshCw, Play, Pause, Terminal, ChevronRight, Lock, Unlock, Upload, Copy, Check, Search, ShieldCheck } from 'lucide-react'

const LEVELS = {
  success: 'text-emerald-400',
  error:   'text-red-400',
  warn:    'text-amber-400',
  ai:      'text-purple-400',
  skip:    'text-cyan-800',
  info:    'text-cyan-600',
}

const LEVEL_PREFIX = {
  success: '[  OK  ]',
  error:   '[ERROR ]',
  warn:    '[ WARN ]',
  ai:      '[  AI  ]',
  skip:    '[ SKIP ]',
  info:    '[ INFO ]',
}

const FILTERS = [
  { key: 'all',     label: 'ALL' },
  { key: 'success', label: 'OK' },
  { key: 'skip',    label: 'SKIP' },
  { key: 'error',   label: 'ERR' },
  { key: 'warn',    label: 'WARN' },
]

export default function Logs() {
  const [activeTab, setActiveTab] = useState('live') // 'live' | 'decrypter'
  const [logs, setLogs]       = useState([])
  const [lines, setLines]     = useState(200)
  const [filter, setFilter]   = useState('all')
  const [autoRefresh, setAuto] = useState(true)
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)
  const containerRef = useRef(null)

  // Decrypter state
  const [agents, setAgents] = useState([])
  const [computerName, setComputerName] = useState('')
  const [encryptedInput, setEncryptedInput] = useState('')
  const [decryptedLogs, setDecryptedLogs] = useState([])
  const [decrypting, setDecrypting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [decryptedStats, setDecryptedStats] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')

  async function load() {
    setLoading(true)
    try {
      const d = await api.getLogs(lines)
      // En yeni loglar en üstte görünsün
      setLogs(d.logs || [])
    } catch {}
    setLoading(false)
  }

  useEffect(() => {
    load()
    api.getAgents().then(d => {
      const list = d.agents || []
      setAgents(list)
      if (list.length > 0 && !computerName) {
        setComputerName(list[0].machine || 'DESKTOP-TE9M0C5')
      }
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (activeTab !== 'live') return
    load()
    if (!autoRefresh) return
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [lines, autoRefresh, activeTab])

  // File Upload Handler for Decrypter
  function handleFileUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (evt) => {
      setEncryptedInput(evt.target.result || '')
    }
    reader.readAsText(file)
  }

  // Decrypt Function using Web Crypto API (AES-256 GCM)
  async function handleDecrypt() {
    if (!computerName.trim()) {
      alert('Lütfen Bilgisayar Adını (Computer Name) girin veya listeden seçin.')
      return
    }
    if (!encryptedInput.trim()) {
      alert('Lütfen şifreli log metnini yapıştırın veya bir ashfir.log dosyası yükleyin.')
      return
    }

    setDecrypting(true)
    try {
      const enc = new TextEncoder()
      const keyHash = await window.crypto.subtle.digest('SHA-256', enc.encode(computerName.trim()))
      const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        keyHash,
        { name: 'AES-GCM' },
        false,
        ['decrypt']
      )

      const rawLines = encryptedInput.split('\n').map(l => l.trim()).filter(Boolean)
      const results = []
      let successCount = 0
      let failCount = 0

      for (const line of rawLines) {
        try {
          // If line is already plain unencrypted text
          if (line.includes('[INFO]') || line.includes('[ERROR]') || line.includes('[WARN]') || line.includes('Ashfir')) {
            results.push({ text: line, isEncrypted: false, level: 'info' })
            successCount++
            continue
          }

          const bin = atob(line)
          const bytes = new Uint8Array(bin.length)
          for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i)
          }

          if (bytes.length < 28) {
            results.push({ text: line, isEncrypted: false, level: 'info' })
            continue
          }

          const nonce = bytes.slice(0, 12)
          const tag = bytes.slice(12, 28)
          const ciphertext = bytes.slice(28)

          const combined = new Uint8Array(ciphertext.length + tag.length)
          combined.set(ciphertext)
          combined.set(tag, ciphertext.length)

          const decBuffer = await window.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: nonce, tagLength: 128 },
            cryptoKey,
            combined
          )

          const decText = new TextDecoder().decode(decBuffer).trim()
          let lvl = 'info'
          if (decText.includes('[ERROR]')) lvl = 'error'
          else if (decText.includes('[WARN]')) lvl = 'warn'
          else if (decText.includes('başarıyla') || decText.includes('aktif') || decText.includes('✅') || decText.includes('☁️')) lvl = 'success'

          results.push({ text: decText, isEncrypted: true, level: lvl })
          successCount++
        } catch (err) {
          failCount++
          results.push({ text: `[Çözülemedi - Hatalı Anahtar / Bozuk Satır] ${line.substring(0, 40)}...`, isEncrypted: true, level: 'error' })
        }
      }

      setDecryptedLogs(results)
      setDecryptedStats({ total: rawLines.length, success: successCount, fail: failCount })
    } catch (e) {
      alert('Şifre çözme hatası: ' + e.message)
    }
    setDecrypting(false)
  }

  function handleCopyDecrypted() {
    const text = decryptedLogs.map(l => l.text).join('\n')
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const filteredLive = filter === 'all' ? logs : logs.filter(l => {
    const level = l.level || (typeof l === 'string' && l.includes('[ERROR]') ? 'error' : 
                   typeof l === 'string' && l.includes('[WARN]') ? 'warn' : 'info')
    return level === filter
  })

  const filteredDecrypted = decryptedLogs.filter(l => {
    if (!searchQuery) return true
    return l.text.toLowerCase().includes(searchQuery.toLowerCase())
  })

  return (
    <div className="p-6 h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 animate-fade-in">
        <div>
          <h1 className="text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-emerald-400 tracking-widest flex items-center gap-3">
            <Terminal className="w-6 h-6 text-cyan-400" />
            TERMINAL & LOG CENTER
          </h1>
          <p className="text-[10px] font-mono text-cyan-600 uppercase tracking-[0.2em] mt-1">
            Canlı Log Akışı ve AES-256 Şifreli Log Çözümleyici
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 bg-[#070b14] border border-cyan-900/40 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('live')}
            className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'live'
                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.15)]'
                : 'text-cyan-700 hover:text-cyan-400'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            CANLI AKIŞ
          </button>
          <button
            onClick={() => setActiveTab('decrypter')}
            className={`px-4 py-1.5 rounded-lg text-xs font-mono font-bold tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'decrypter'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                : 'text-cyan-700 hover:text-emerald-400'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            LOG ÇÖZÜMLEYİCİ
          </button>
        </div>
      </div>

      {activeTab === 'live' ? (
        <>
          {/* Live Controls */}
          <div className="flex items-center justify-between mb-3 animate-slide-up" style={{ animationDelay: '100ms' }}>
            <div className="flex gap-1">
              {FILTERS.map(f => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`text-[10px] font-mono font-bold px-3 py-1.5 rounded-lg border transition-all tracking-wider ${
                    filter === f.key
                      ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30 shadow-[0_0_10px_rgba(6,182,212,0.1)]'
                      : 'bg-transparent text-cyan-800 border-cyan-900/30 hover:text-cyan-500 hover:border-cyan-500/20'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <select className="inp w-28 text-[10px] py-1.5" value={lines} onChange={e => setLines(+e.target.value)}>
                <option value={100}>LAST 100</option>
                <option value={200}>LAST 200</option>
                <option value={500}>LAST 500</option>
              </select>
              <button
                onClick={() => setAuto(!autoRefresh)}
                className={`btn-ghost flex items-center gap-2 ${autoRefresh ? '!text-emerald-400 !border-emerald-500/30' : ''}`}
              >
                {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {autoRefresh ? 'LIVE' : 'PAUSED'}
              </button>
              <button onClick={load} className="btn-ghost flex items-center gap-2" disabled={loading}>
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Terminal Window */}
          <div className="flex-1 min-h-0 animate-slide-up" style={{ animationDelay: '200ms' }}>
            <div className="h-full bg-[#050810] border border-cyan-900/30 rounded-xl overflow-hidden flex flex-col relative">
              <div className="flex items-center justify-between px-4 py-2 bg-[#070b14] border-b border-cyan-900/30">
                <div className="flex items-center gap-2">
                  <div className="flex gap-1.5">
                    <div className="w-2.5 h-2.5 rounded-full bg-red-500/60" />
                    <div className="w-2.5 h-2.5 rounded-full bg-amber-500/60" />
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/60" />
                  </div>
                  <span className="text-[9px] font-mono text-cyan-700 ml-2 tracking-widest">ashfir@agent — log stream</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {autoRefresh && <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
                  <span className="text-[9px] font-mono text-cyan-800 tracking-wider">{autoRefresh ? 'STREAMING' : 'FROZEN'}</span>
                </div>
              </div>

              <div ref={containerRef} className="flex-1 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed">
                {filteredLive.length === 0 ? (
                  <div className="text-center text-cyan-800 py-12 font-mono">
                    <Terminal className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-xs tracking-widest">AWAITING LOG DATA...</p>
                  </div>
                ) : (
                  filteredLive.map((logItem, i) => {
                    const text = typeof logItem === 'string' ? logItem : (logItem.message || logItem.text)
                    const level = logItem.level || (text.includes('[ERROR]') ? 'error' : 
                                  text.includes('[WARN]') ? 'warn' : 'info')
                    const prefix = LEVEL_PREFIX[level] || LEVEL_PREFIX.info
                    const colorClass = LEVELS[level] || LEVELS.info
                    
                    return (
                      <div
                        key={i}
                        className={`py-0.5 flex items-start gap-2 hover:bg-cyan-500/5 rounded px-2 -mx-2 transition-colors group`}
                      >
                        <span className="text-cyan-800 select-none flex-shrink-0 opacity-50 group-hover:opacity-100 transition-opacity">
                          {String(filteredLive.length - i).padStart(3, '0')}
                        </span>
                        <span className={`flex-shrink-0 ${colorClass} opacity-70`}>{prefix}</span>
                        <span className={`${colorClass} break-all whitespace-pre-wrap`}>{text}</span>
                      </div>
                    )
                  })
                )}
                <div ref={bottomRef} />
                <div className="flex items-center gap-1 mt-1 text-cyan-600">
                  <ChevronRight className="w-3 h-3" />
                  <div className="w-2 h-4 bg-cyan-500 animate-pulse" />
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* DECRYPTER TAB */
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-5 animate-slide-up">
          {/* Controls Panel */}
          <div className="card p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-sm font-mono font-bold text-cyan-400 uppercase tracking-widest flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                AES-256 Log Çözümleyici
              </h2>
              <p className="text-[11px] text-cyan-700 mt-1 font-mono">
                Şifreli <code className="text-cyan-400 font-bold">ashfir.log</code> dosyalarını istemci tarafında anında çözün.
              </p>
            </div>

            {/* Computer Name Input */}
            <div>
              <label className="block text-[10px] font-mono font-bold text-cyan-600 uppercase tracking-widest mb-1.5">
                Bilgisayar Adı (Computer Name)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  className="inp font-mono text-xs"
                  placeholder="DESKTOP-XXXXXXX"
                  value={computerName}
                  onChange={e => setComputerName(e.target.value)}
                />
                {agents.length > 0 && (
                  <select
                    className="inp w-36 text-xs font-mono"
                    value={computerName}
                    onChange={e => setComputerName(e.target.value)}
                  >
                    {agents.map(a => (
                      <option key={a.key} value={a.machine || a.key}>
                        {a.machine || a.key}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="text-[9px] text-cyan-800 font-mono mt-1">
                Ajanın çalıştığı Windows makine adı (AES anahtar türetimi için gereklidir).
              </p>
            </div>

            {/* File Upload Option */}
            <div>
              <label className="block text-[10px] font-mono font-bold text-cyan-600 uppercase tracking-widest mb-1.5">
                ashfir.log Yükle Veya Metin Yapıştır
              </label>
              <label className="border border-dashed border-cyan-800/60 hover:border-cyan-500/50 bg-[#060913] rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer transition-all group mb-3">
                <Upload className="w-6 h-6 text-cyan-600 group-hover:text-cyan-400 transition-colors mb-1" />
                <span className="text-xs font-mono text-cyan-500 font-bold">ashfir.log Dosyası Seç</span>
                <span className="text-[9px] font-mono text-cyan-800 mt-0.5">Veya şifreli Base64 metni aşağıya yapıştırın</span>
                <input type="file" accept=".log,.txt" className="hidden" onChange={handleFileUpload} />
              </label>

              <textarea
                rows={6}
                className="inp font-mono text-[10px] w-full resize-none p-3"
                placeholder="Şifreli Base64 log verisini buraya yapıştırın..."
                value={encryptedInput}
                onChange={e => setEncryptedInput(e.target.value)}
              />
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2 mt-auto">
              <button
                onClick={handleDecrypt}
                disabled={decrypting}
                className="btn-primary flex-1 flex items-center justify-center gap-2 text-xs py-2.5"
              >
                <Unlock className={`w-4 h-4 ${decrypting ? 'animate-spin' : ''}`} />
                {decrypting ? 'ŞİFRE ÇÖZÜLÜYOR...' : 'LOGLARI ÇÖZ'}
              </button>
              {decryptedLogs.length > 0 && (
                <button
                  onClick={() => { setEncryptedInput(''); setDecryptedLogs([]); setDecryptedStats(null); }}
                  className="btn-danger text-xs px-3"
                >
                  Temizle
                </button>
              )}
            </div>

            {/* Stats Summary */}
            {decryptedStats && (
              <div className="p-3 bg-cyan-950/20 border border-cyan-900/30 rounded-lg flex items-center justify-between text-[11px] font-mono">
                <span className="text-cyan-600">Toplam: <strong className="text-cyan-300">{decryptedStats.total}</strong></span>
                <span className="text-emerald-400">Çözülen: <strong>{decryptedStats.success}</strong></span>
                {decryptedStats.fail > 0 && (
                  <span className="text-red-400">Hatalı: <strong>{decryptedStats.fail}</strong></span>
                )}
              </div>
            )}
          </div>

          {/* Decrypted Output Screen */}
          <div className="lg:col-span-2 card p-0 flex flex-col overflow-hidden">
            {/* Terminal Header */}
            <div className="flex items-center justify-between px-4 py-3 bg-[#070b14] border-b border-cyan-900/30">
              <div className="flex items-center gap-3">
                <div className="flex gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500/60" />
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-500/60" />
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/60" />
                </div>
                <span className="text-xs font-mono font-bold text-cyan-400 tracking-wider">
                  DECRYPTED LOG VIEWER ({filteredDecrypted.length})
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-cyan-700" />
                  <input
                    type="text"
                    placeholder="Filtrele..."
                    className="inp pl-8 py-1 text-[10px] w-36 font-mono"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                  />
                </div>
                {decryptedLogs.length > 0 && (
                  <button
                    onClick={handleCopyDecrypted}
                    className="btn-ghost flex items-center gap-1.5 text-[10px] py-1 px-2.5"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'KOPYALANDI' : 'KOPYALA'}
                  </button>
                )}
              </div>
            </div>

            {/* Decrypted Log List */}
            <div className="flex-1 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed bg-[#050810]">
              {decryptedLogs.length === 0 ? (
                <div className="text-center text-cyan-800 py-20 font-mono">
                  <Unlock className="w-12 h-12 mx-auto mb-3 opacity-20" />
                  <p className="text-xs tracking-widest">ŞİFRESİ ÇÖZÜLMÜŞ LOGLAR BURADA GÖRÜNTÜLENİR</p>
                  <p className="text-[10px] text-cyan-900 mt-1">Sol taraftan bir ashfir.log dosyası yükleyin ve Bilgisayar Adını girin.</p>
                </div>
              ) : (
                filteredDecrypted.map((item, i) => {
                  const colorClass = LEVELS[item.level] || LEVELS.info
                  const prefix = LEVEL_PREFIX[item.level] || LEVEL_PREFIX.info
                  return (
                    <div
                      key={i}
                      className="py-0.5 flex items-start gap-2 hover:bg-cyan-500/5 rounded px-2 -mx-2 transition-colors group"
                    >
                      <span className="text-cyan-800 select-none flex-shrink-0 opacity-50 group-hover:opacity-100 transition-opacity">
                        {String(i + 1).padStart(3, '0')}
                      </span>
                      <span className={`flex-shrink-0 ${colorClass} opacity-70`}>{prefix}</span>
                      <span className={`${colorClass} break-all whitespace-pre-wrap`}>{item.text}</span>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
