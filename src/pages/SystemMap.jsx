import { useState, useEffect, useRef } from 'react'
import {
  Monitor, HardDrive, Folder, FileText, ChevronRight, CornerUpLeft,
  Search, Network, Send, RefreshCw, Loader2, Trash2, Copy, Check,
  Usb, Zap, Download, ArrowRight
} from 'lucide-react'
import { api } from '../api'

const DEFAULT_QUICK_FOLDERS = [
  { label: 'Masaüstü', path: 'C:\\Users\\lenovo\\Desktop', type: 'quick' },
  { label: 'Belgeler', path: 'C:\\Users\\lenovo\\Documents', type: 'quick' },
  { label: 'İndirilenler', path: 'C:\\Users\\lenovo\\Downloads', type: 'quick' },
  { label: 'Resimler', path: 'C:\\Users\\lenovo\\Pictures', type: 'quick' },
  { label: 'Videolar', path: 'C:\\Users\\lenovo\\Videos', type: 'quick' },
]

function getParentPath(p) {
  if (!p) return 'C:\\'
  const norm = p.replace(/\//g, '\\').replace(/\\+$/, '')
  if (/^[A-Za-z]:$/.test(norm)) return norm + '\\'
  const idx = norm.lastIndexOf('\\')
  if (idx <= 2) return norm.slice(0, 2) + '\\'
  return norm.slice(0, idx)
}

function getBreadcrumbs(p) {
  if (!p) return []
  const norm = p.replace(/\//g, '\\')
  const parts = norm.split('\\').filter(Boolean)
  const crumbs = []
  let acc = ''
  for (let i = 0; i < parts.length; i++) {
    if (i === 0 && parts[0].endsWith(':')) {
      acc = parts[0] + '\\'
      crumbs.push({ label: parts[0], path: acc })
    } else {
      acc = acc.endsWith('\\') ? acc + parts[i] : acc + '\\' + parts[i]
      crumbs.push({ label: parts[i], path: acc })
    }
  }
  return crumbs
}

export default function SystemMap() {
  const [agents, setAgents] = useState([])
  const [watchPaths, setWatchPaths] = useState(['C:\\Users\\lenovo\\Desktop'])
  const [watchedDirs, setWatchedDirs] = useState({})
  const [selectedDir, setSelectedDir] = useState('C:\\Users\\lenovo\\Desktop')
  const [addressInput, setAddressInput] = useState('C:\\Users\\lenovo\\Desktop')
  const [dirFilter, setDirFilter] = useState('')

  // Bot state
  const [botCommands, setBotCommands] = useState([])
  const [botInput, setBotInput] = useState('')
  const [sendingCmd, setSendingCmd] = useState(false)
  const [copiedId, setCopiedId] = useState(null)
  const [downloadingId, setDownloadingId] = useState(null)
  const chatEndRef = useRef(null)

  useEffect(() => {
    api.getConfig().then(cfg => {
      const paths = cfg?.watch_paths?.length ? cfg.watch_paths : ['C:\\Users\\lenovo\\Desktop']
      setWatchPaths(paths)
      if (paths[0]) {
        setSelectedDir(paths[0])
        setAddressInput(paths[0])
      }
    }).catch(() => {})

    const unsubAgents = api.subscribeAgents(list => {
      setAgents(list || [])
    })

    const unsubDirs = api.subscribeWatchedDirs(data => {
      setWatchedDirs(data || {})
    })

    const unsubBot = api.subscribeBotCommands(cmds => {
      setBotCommands(cmds || [])
    })

    return () => {
      unsubAgents && unsubAgents()
      unsubDirs && unsubDirs()
      unsubBot && unsubBot()
    }
  }, [])

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [botCommands.length])

  const activeAgent = agents.find(a => a.online) || agents[0] || null
  const activeMachine = activeAgent?.machine_name || ''

  const quickAccess = activeAgent?.quick_access || {}
  const quickFolders = quickAccess.quick_folders?.length ? quickAccess.quick_folders : DEFAULT_QUICK_FOLDERS
  const fixedDrives = quickAccess.drives?.length
    ? quickAccess.drives
    : [{ label: 'Disk (C:)', path: 'C:\\', type: 'drive' }]
  const flashDrives = quickAccess.flash_drives || []

  async function triggerCommand(cmdText, forceType = null) {
    setSendingCmd(true)
    try {
      await api.sendBotCommand(cmdText, activeMachine, forceType)
    } catch (err) {
      console.error(err)
    }
    setSendingCmd(false)
  }

  function openFolder(targetPath) {
    if (!targetPath) return
    const cleaned = targetPath.trim()
    setSelectedDir(cleaned)
    setAddressInput(cleaned)
    setDirFilter('')
    triggerCommand(`Klasörü listele ${cleaned}`)
  }

  function handleAddressSubmit(e) {
    if (e) e.preventDefault()
    if (!addressInput.trim()) return
    openFolder(addressInput.trim())
  }

  async function handleBotSubmit(e) {
    if (e) e.preventDefault()
    if (!botInput.trim() || sendingCmd) return
    const cmdText = botInput.trim()
    setBotInput('')
    await triggerCommand(cmdText)
  }

  function copyContent(id, text) {
    navigator.clipboard.writeText(text || '')
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  async function handleDirectDownload(cmd) {
    if (!cmd || downloadingId === cmd.commandId) return
    setDownloadingId(cmd.commandId)
    try {
      const { url, filename } = await api.downloadPulledFile(cmd)
      const link = document.createElement('a')
      link.href = url
      link.download = filename || cmd.result?.name || 'dosya'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      if (url && url.startsWith('blob:')) {
        setTimeout(() => URL.revokeObjectURL(url), 10000)
      }
    } catch (err) {
      alert('İndirme hatası: ' + err.message)
    }
    setDownloadingId(null)
  }

  const currentDirObj = watchedDirs[selectedDir]
  const currentEntries = (currentDirObj?.contents?.entries || []).filter(item =>
    !dirFilter.trim() || item.name.toLowerCase().includes(dirFilter.trim().toLowerCase())
  )
  const breadcrumbs = getBreadcrumbs(selectedDir)

  return (
    <div className="p-6 max-w-[1480px] mx-auto min-h-[calc(100vh-4rem)] flex flex-col gap-5">
      {/* Üst Başlık ve Cihaz Durumu */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-emerald-400 tracking-widest flex items-center gap-3">
            <Network className="w-6 h-6 text-cyan-400" />
            SYSTEM EXPLORER & BOT
          </h1>
          <p className="text-[10px] font-mono text-cyan-600 uppercase tracking-[0.2em] mt-1">
            Remote File Navigator, USB Monitor & Priority Pull
          </p>
        </div>

        <div className="flex items-center gap-2">
          {agents.map(a => (
            <div
              key={a.machine_name}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono border flex items-center gap-2 ${
                a.online
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-900 text-cyan-700 border-cyan-900/30'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${a.online ? 'bg-emerald-400 animate-pulse' : 'bg-cyan-900'}`} />
              {a.machine_name}
            </div>
          ))}
        </div>
      </div>

      {/* HIZLI KLASÖRLER, DİSKLER VE FLASH SÜRÜCÜLER ÇUBUĞU */}
      <div className="bg-[#0b1221]/90 border border-cyan-500/20 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-mono font-bold text-cyan-500 uppercase tracking-wider mr-1">
            Hızlı Klasörler:
          </span>
          {quickFolders.map(q => {
            const active = selectedDir.toLowerCase() === q.path.toLowerCase()
            return (
              <button
                key={q.path}
                onClick={() => openFolder(q.path)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 border transition-all ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                    : 'bg-[#070b14] text-cyan-400 border-cyan-900/40 hover:border-cyan-500/40'
                }`}
                title={q.path}
              >
                <Folder className="w-3.5 h-3.5 text-cyan-400" />
                {q.label}
              </button>
            )
          })}

          <span className="text-cyan-900 mx-1">|</span>

          <span className="text-[10px] font-mono font-bold text-cyan-500 uppercase tracking-wider mr-1">
            Diskler:
          </span>
          {fixedDrives.map(d => {
            const active = selectedDir.toLowerCase() === d.path.toLowerCase()
            return (
              <button
                key={d.path}
                onClick={() => openFolder(d.path)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 border transition-all ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                    : 'bg-[#070b14] text-slate-300 border-cyan-900/40 hover:border-cyan-500/40'
                }`}
                title={d.path}
              >
                <HardDrive className="w-3.5 h-3.5 text-cyan-400" />
                <span>{d.label}</span>
                {d.free_human && <span className="text-[10px] text-cyan-600">({d.free_human} boş)</span>}
              </button>
            )
          })}

          <span className="text-cyan-900 mx-1">|</span>

          <span className="text-[10px] font-mono font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1 mr-1">
            <Usb className="w-3.5 h-3.5" />
            Flash / USB:
          </span>
          {flashDrives.length === 0 ? (
            <span className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-[#070b14] text-cyan-700 border border-cyan-900/30">
              Takılı Flash Yok
            </span>
          ) : (
            flashDrives.map(f => {
              const active = selectedDir.toLowerCase() === f.path.toLowerCase()
              return (
                <button
                  key={f.path}
                  onClick={() => openFolder(f.path)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center gap-1.5 border transition-all ${
                    active
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                      : 'bg-amber-500/10 text-amber-300 border-amber-500/30 hover:border-amber-400/50'
                  }`}
                  title={f.path}
                >
                  <Usb className="w-3.5 h-3.5 text-amber-400" />
                  <span>{f.label}</span>
                  {f.online && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                </button>
              )
            })
          )}
        </div>
      </div>

      {/* ANA İKİ SÜTUNLU ALAN */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 min-h-[650px]">
        {/* SOL PANEL: TÜM KLASÖRLER GEZGİNİ */}
        <div className="lg:col-span-7 bg-[#0b1221]/90 border border-cyan-500/20 rounded-xl flex flex-col overflow-hidden">
          {/* Adres Çubuğu (İstenilen Yolu Yazıp Gitme + Üst Klasör) */}
          <form onSubmit={handleAddressSubmit} className="bg-[#070b14] border-b border-cyan-900/50 p-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => openFolder(getParentPath(selectedDir))}
              className="p-2 rounded-lg bg-[#050810] border border-cyan-900/50 text-cyan-400 hover:border-cyan-500/50 transition-colors flex-shrink-0"
              title="Üst Klasör"
            >
              <CornerUpLeft className="w-4 h-4" />
            </button>

            <input
              className="inp font-mono text-xs flex-1 py-1.5"
              value={addressInput}
              onChange={e => setAddressInput(e.target.value)}
              placeholder="İstediğiniz klasör yolunu yazın (Örn: C:\, D:\, C:\Users\lenovo\Desktop)"
            />

            <button
              type="submit"
              disabled={sendingCmd}
              className="btn-primary px-3 py-1.5 text-xs font-mono flex items-center gap-1.5 flex-shrink-0"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              Git
            </button>

            <button
              type="button"
              onClick={() => openFolder(selectedDir)}
              disabled={sendingCmd}
              className="btn-ghost px-2.5 py-1.5 text-xs font-mono flex items-center gap-1.5 flex-shrink-0"
              title="Yenile"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sendingCmd ? 'animate-spin' : ''}`} />
            </button>
          </form>

          {/* Breadcrumb + Son Güncelleme */}
          <div className="bg-[#050810] px-3.5 py-2 border-b border-cyan-900/30 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto whitespace-nowrap hide-scrollbar">
              {breadcrumbs.map((c, idx) => (
                <div key={c.path} className="flex items-center">
                  <button
                    onClick={() => openFolder(c.path)}
                    className={`text-xs font-mono px-2 py-0.5 rounded transition-colors ${
                      idx === breadcrumbs.length - 1
                        ? 'text-cyan-300 bg-cyan-900/30'
                        : 'text-cyan-600 hover:text-cyan-300'
                    }`}
                  >
                    {c.label}
                  </button>
                  {idx < breadcrumbs.length - 1 && <ChevronRight className="w-3 h-3 text-cyan-800" />}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={() => triggerCommand(`Dosyayı çek ${selectedDir}`, 'PULL_FILE')}
                disabled={sendingCmd}
                className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono hover:bg-amber-500/25 flex items-center gap-1"
              >
                <Zap className="w-3 h-3" />
                Klasörü Öncelikli Çek
              </button>
              <span className="text-[10px] font-mono text-cyan-600">
                {currentDirObj?.updated_at ? new Date(currentDirObj.updated_at).toLocaleTimeString() : ''}
              </span>
            </div>
          </div>

          {/* Klasör İçi Arama */}
          <div className="p-2.5 border-b border-cyan-900/20 bg-[#070b14]/50 flex items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-cyan-700 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                className="inp pl-8 py-1 text-xs font-mono"
                placeholder="Bu klasörde filtrele..."
                value={dirFilter}
                onChange={e => setDirFilter(e.target.value)}
              />
            </div>
            <span className="text-[10px] font-mono text-cyan-600 flex-shrink-0 pr-1">
              {currentEntries.length} öğe
            </span>
          </div>

          {/* Dosya ve Klasör Listesi */}
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5 custom-scrollbar">
            {currentDirObj?.contents?.error ? (
              <div className="h-64 flex flex-col items-center justify-center text-red-400 font-mono text-xs gap-3">
                <span>{currentDirObj.contents.error}</span>
                <button onClick={() => openFolder(selectedDir)} className="btn-ghost text-xs font-mono">
                  Tekrar Dene
                </button>
              </div>
            ) : currentEntries.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-cyan-700 font-mono text-xs gap-3">
                <Folder className="w-8 h-8 opacity-40" />
                <span>{currentDirObj ? 'Klasör boş veya filtreyle eşleşen öğe yok.' : 'Klasör içeriği taranıyor...'}</span>
                <button
                  onClick={() => openFolder(selectedDir)}
                  className="btn-ghost text-xs font-mono flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Şimdi Listele
                </button>
              </div>
            ) : (
              currentEntries.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-[#070b14] border border-cyan-900/30 hover:border-cyan-500/40 transition-all group"
                >
                  <div
                    className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                    onClick={() => {
                      if (item.is_dir) {
                        openFolder(item.path)
                      } else {
                        triggerCommand(`Dosyayı oku ${item.path}`, 'READ_FILE')
                      }
                    }}
                  >
                    {item.is_dir ? (
                      <Folder className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-mono text-slate-200 truncate group-hover:text-cyan-300">
                        {item.name}
                      </div>
                      <div className="text-[10px] font-mono text-cyan-700">
                        {item.is_dir ? 'Klasör' : (item.size_human || `${item.size} B`)} • {item.modified || ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                    {item.is_dir ? (
                      <>
                        <button
                          onClick={() => openFolder(item.path)}
                          className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono hover:bg-emerald-500/20"
                        >
                          Aç / Listele
                        </button>
                        <button
                          onClick={() => triggerCommand(`Dosyayı çek ${item.path}`, 'PULL_FILE')}
                          className="px-2 py-1 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-mono hover:bg-amber-500/20 flex items-center gap-1"
                          title="Klasörü Sıranın En Başına Alıp Çek"
                        >
                          <Zap className="w-3 h-3" />
                          Çek
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => triggerCommand(`Dosyayı çek ${item.path}`, 'PULL_FILE')}
                          className="px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono hover:bg-amber-500/25 flex items-center gap-1"
                          title="Sıranın En Başına Al ve Hemen Buluta Çek"
                        >
                          <Zap className="w-3 h-3" />
                          Öncelikli Çek
                        </button>
                        <button
                          onClick={() => triggerCommand(`Dosyayı oku ${item.path}`, 'READ_FILE')}
                          className="px-2.5 py-1 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono hover:bg-cyan-500/20"
                        >
                          Oku
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* SAĞ PANEL: BOT ASİSTANI */}
        <div className="lg:col-span-5 bg-[#0b1221]/90 border border-cyan-500/20 rounded-xl flex flex-col overflow-hidden">
          <div className="bg-[#070b14] border-b border-cyan-900/50 p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-xs font-mono font-bold text-cyan-300 tracking-wider uppercase">
                KOMUT & DOSYA OKUMA BOTU
              </span>
            </div>
            {botCommands.length > 0 && (
              <button
                onClick={() => api.clearBotCommands()}
                className="text-cyan-700 hover:text-red-400 p-1 transition-colors"
                title="Geçmişi Temizle"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Hızlı Komut Butonları */}
          <div className="bg-[#050810] px-3.5 py-2 border-b border-cyan-900/30 flex items-center gap-2 overflow-x-auto hide-scrollbar">
            <button
              onClick={() => triggerCommand('Klasörü listele Masaüstü')}
              className="px-2.5 py-1 rounded bg-cyan-950/50 border border-cyan-800/40 text-[10px] font-mono text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap"
            >
              Klasörü listele Masaüstü
            </button>
            <button
              onClick={() => triggerCommand('Dosyayı oku Masaüstü/mat son 1.docx')}
              className="px-2.5 py-1 rounded bg-cyan-950/50 border border-cyan-800/40 text-[10px] font-mono text-cyan-300 hover:border-cyan-500/50 whitespace-nowrap"
            >
              Dosyayı oku Masaüstü/mat son 1.docx
            </button>
            <button
              onClick={() => triggerCommand('Dosyayı çek Masaüstü/mat son 1.docx')}
              className="px-2.5 py-1 rounded bg-amber-950/40 border border-amber-600/40 text-[10px] font-mono text-amber-300 hover:border-amber-400/60 whitespace-nowrap"
            >
              Dosyayı çek Masaüstü/mat son 1.docx
            </button>
          </div>

          {/* Bot Mesaj Akışı */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
            {botCommands.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-cyan-700 font-mono text-xs gap-2 text-center">
                <span>Komut yazın veya sol listeden dosya seçin</span>
              </div>
            ) : (
              botCommands.map(cmd => (
                <div key={cmd.commandId} className="space-y-2">
                  {/* Kullanıcı Komutu */}
                  <div className="flex justify-end">
                    <div className="bg-cyan-600/20 border border-cyan-500/40 text-cyan-200 rounded-xl rounded-tr-none px-3.5 py-2 text-xs font-mono max-w-[85%]">
                      {cmd.raw}
                    </div>
                  </div>

                  {/* Bot Yanıtı */}
                  <div className="flex justify-start">
                    <div className="bg-[#070b14] border border-cyan-900/50 rounded-xl rounded-tl-none p-3.5 text-xs font-mono w-full max-w-[96%]">
                      {(cmd.status === 'pending' || cmd.status === 'processing') && (
                        <div className="flex items-center gap-2 text-cyan-400">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>İşleniyor ({cmd.target})...</span>
                        </div>
                      )}

                      {cmd.status === 'failed' && (
                        <div className="text-red-400">
                          {cmd.result?.error || 'Komut çalıştırılamadı.'}
                        </div>
                      )}

                      {cmd.status === 'completed' && cmd.type === 'PULL_FILE' && (
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-amber-300 font-bold">
                              <Zap className="w-4 h-4 text-amber-400 flex-shrink-0" />
                              <span className="truncate">{cmd.result?.name || cmd.resolved_path}</span>
                            </div>
                            {cmd.result?.size_human && (
                              <div className="text-[10px] text-cyan-600 mt-0.5">
                                {cmd.result.size_human}
                              </div>
                            )}
                          </div>
                          <button
                            onClick={() => handleDirectDownload(cmd)}
                            disabled={downloadingId === cmd.commandId}
                            className="btn-primary px-3 py-1.5 text-xs font-mono flex items-center gap-1.5 flex-shrink-0"
                          >
                            {downloadingId === cmd.commandId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            Dosyayı İndir
                          </button>
                        </div>
                      )}

                      {cmd.status === 'completed' && cmd.type === 'LIST_DIR' && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between border-b border-cyan-900/40 pb-1.5 text-cyan-400">
                            <span className="truncate">{cmd.resolved_path || cmd.result?.path}</span>
                            <span className="text-[10px] text-cyan-600 flex-shrink-0 ml-2">
                              {(cmd.result?.entries || []).length} öğe
                            </span>
                          </div>
                          <div className="max-h-60 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                            {(cmd.result?.entries || []).map((e, i) => (
                              <div
                                key={i}
                                className="flex items-center justify-between py-1 px-2 rounded bg-[#0b1221] hover:bg-cyan-950/30"
                              >
                                <div className="flex items-center gap-2 truncate">
                                  {e.is_dir ? (
                                    <Folder className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                                  ) : (
                                    <FileText className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
                                  )}
                                  <span className="text-slate-200 truncate">{e.name}</span>
                                </div>
                                {e.is_dir ? (
                                  <button
                                    onClick={() => openFolder(e.path)}
                                    className="text-[10px] text-emerald-400 hover:underline flex-shrink-0 ml-2"
                                  >
                                    Listele
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                                    <button
                                      onClick={() => triggerCommand(`Dosyayı çek ${e.path}`, 'PULL_FILE')}
                                      className="text-[10px] text-amber-400 hover:underline"
                                    >
                                      Çek
                                    </button>
                                    <button
                                      onClick={() => triggerCommand(`Dosyayı oku ${e.path}`, 'READ_FILE')}
                                      className="text-[10px] text-cyan-400 hover:underline"
                                    >
                                      Oku ({e.size_human || `${e.size} B`})
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {cmd.status === 'completed' && cmd.type === 'READ_FILE' && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between border-b border-cyan-900/40 pb-2 gap-2">
                            <div className="min-w-0">
                              <div className="text-cyan-300 font-bold truncate">
                                {cmd.result?.name || cmd.resolved_path}
                              </div>
                              <div className="text-[10px] text-cyan-600 truncate">
                                {cmd.result?.size_human} • {cmd.result?.modified}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <button
                                onClick={() => handleDirectDownload(cmd)}
                                disabled={downloadingId === cmd.commandId}
                                className="px-2 py-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] flex items-center gap-1"
                              >
                                {downloadingId === cmd.commandId ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Download className="w-3 h-3" />
                                )}
                                İndir
                              </button>
                              <button
                                onClick={() => copyContent(cmd.commandId, cmd.result?.content)}
                                className="btn-ghost px-2 py-1 text-[10px] flex items-center gap-1"
                              >
                                {copiedId === cmd.commandId ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    Kopyalandı
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Kopyala
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                          <pre className="bg-[#050810] border border-cyan-900/30 rounded-lg p-3 text-xs text-slate-200 whitespace-pre-wrap break-words max-h-80 overflow-y-auto custom-scrollbar font-mono">
                            {cmd.result?.content || '(İçerik boş)'}
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Komut Giriş Alanı */}
          <form onSubmit={handleBotSubmit} className="bg-[#070b14] border-t border-cyan-900/50 p-3 flex gap-2">
            <input
              className="inp font-mono text-xs flex-1"
              placeholder="Klasörü listele D:\ | Dosyayı oku ... | Dosyayı çek ..."
              value={botInput}
              onChange={e => setBotInput(e.target.value)}
            />
            <button
              type="submit"
              disabled={sendingCmd || !botInput.trim()}
              className="btn-primary px-4 flex items-center gap-1.5 flex-shrink-0"
            >
              {sendingCmd ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Gönder
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
