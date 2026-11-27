import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { Cpu, LayoutDashboard, FolderOpen, Settings, FileText, LogOut, Monitor, HardDrive, Zap, Sparkles, List, Shield } from 'lucide-react'
import { clearKey, api, getKey } from '../api'

const scrambleChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+{}|:<>?';

function scrambleText(text) {
  if (!text) return text;
  return text.split('').map(char => {
    if (/\s/.test(char)) return char;
    return scrambleChars.charAt(Math.floor(Math.random() * scrambleChars.length));
  }).join('');
}

function scrambleDOM(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (node.nodeValue.trim().length > 0) {
      let parent = node.parentElement;
      let isNoScramble = false;
      while (parent) {
        if (
          parent.classList?.contains('no-scramble') ||
          parent.id === 'privacy_unlock_container' ||
          parent.tagName === 'INPUT' ||
          parent.tagName === 'TEXTAREA'
        ) {
          isNoScramble = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (!isNoScramble) {
        node.nodeValue = scrambleText(node.nodeValue);
      }
    }
  } else {
    for (let i = 0; i < node.childNodes.length; i++) {
      scrambleDOM(node.childNodes[i]);
    }
  }
}

async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return hashHex;
}

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/files',     icon: FolderOpen,      label: 'Dosyalar' },
  { to: '/incoming-files', icon: List,       label: 'Gelen Dosyalar' },
  { to: '/settings',  icon: Settings,        label: 'Ayarlar' },
  { to: '/logs',      icon: FileText,        label: 'Terminal' },
  { to: '/system-map',icon: HardDrive,       label: 'Explorer' },
]

export default function Layout() {
  const navigate = useNavigate()
  const [agents, setAgents] = useState([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [showIntro, setShowIntro] = useState(() => sessionStorage.getItem('__v_intro_shown') !== 'true')

  useEffect(() => {
    if (!showIntro) return
    sessionStorage.setItem('__v_intro_shown', 'true')
    const t = setTimeout(() => setShowIntro(false), 3250)
    return () => clearTimeout(t)
  }, [showIntro])

  // Privacy Protection State
  const [privacyLocked, setPrivacyLocked] = useState(false)
  const [privacyHash, setPrivacyHash] = useState(null)
  const [privacyInput, setPrivacyInput] = useState('')
  const [privacyError, setPrivacyError] = useState('')
  const [privacyLockoutSecs, setPrivacyLockoutSecs] = useState(0)

  useEffect(() => {
    const checkLockout = () => {
      const lockoutUntil = Number(localStorage.getItem('privacy_lockout_until') || 0);
      if (lockoutUntil > Date.now()) {
        setPrivacyLockoutSecs(Math.ceil((lockoutUntil - Date.now()) / 1000));
      } else {
        setPrivacyLockoutSecs(0);
      }
    };
    checkLockout();
    const t = setInterval(checkLockout, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    api.getConfig().then(async (d) => {
      if (d.privacy_password_hash) {
        setPrivacyHash(d.privacy_password_hash)
        const token = localStorage.getItem('privacy_unlocked_token')
        if (!token) {
          setPrivacyLocked(true)
        } else {
          setPrivacyLocked(false)
        }
      }
    }).catch(() => {})
  }, [])

  // Periodically verify the token validity
  useEffect(() => {
    if (!privacyHash) return;
    const interval = setInterval(async () => {
      const token = localStorage.getItem('privacy_unlocked_token')
      if (!token) {
        setPrivacyLocked(true)
      }
    }, 30000); // check every 30s
    return () => clearInterval(interval);
  }, [privacyHash]);

  // Global Obfuscator Effect
  useEffect(() => {
    if (!privacyLocked) return;

    let observer = null;
    
    // Initial run
    scrambleDOM(document.body);

    observer = new MutationObserver(() => {
      observer.disconnect();
      scrambleDOM(document.body);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    const interval = setInterval(() => {
      if (observer) observer.disconnect();
      scrambleDOM(document.body);
      if (observer) {
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true
        });
      }
    }, 100);

    return () => {
      if (observer) observer.disconnect();
      clearInterval(interval);
    };
  }, [privacyLocked]);

  async function handlePrivacyUnlock() {
    setPrivacyError('')
    const lockoutUntil = Number(localStorage.getItem('privacy_lockout_until') || 0);
    if (Date.now() < lockoutUntil) {
      return;
    }
    if (!privacyInput.trim()) {
      setPrivacyError('Şifre boş olamaz.')
      return
    }
    try {
      const res = await api.verifyPrivacyPassword(privacyInput.trim())
      if (res.ok) {
        localStorage.setItem('privacy_unlocked_token', res.token)
        setPrivacyLocked(false)
        setPrivacyInput('')
        setPrivacyError('')
        localStorage.removeItem('privacy_failed_attempts')
        localStorage.removeItem('privacy_lockout_until')
        window.location.reload()
      } else {
        const failed = Number(localStorage.getItem('privacy_failed_attempts') || 0) + 1;
        localStorage.setItem('privacy_failed_attempts', failed);
        if (failed >= 5) {
          const blockTime = Date.now() + 30000;
          localStorage.setItem('privacy_lockout_until', blockTime);
          setPrivacyError('Çok fazla hatalı deneme. 30 saniye engellendiniz.');
        } else {
          setPrivacyError(`Hatalı şifre. Kalan hak: ${5 - failed}`);
        }
      }
    } catch (err) {
      setPrivacyError('Bağlantı hatası: ' + err.message);
    }
  }

  useEffect(() => {
    const load = () => api.getAgents().then(d => setAgents(d.agents || [])).catch(() => {})
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [])

  function logout() {
    sessionStorage.removeItem('__v_intro_shown')
    clearKey()
    navigate('/login')
  }

  const onlineCount = agents.filter(a => a.online).length

  // Main navigation elements shared between Desktop & Drawer
  const renderSidebarContent = (isDrawer = false) => (
    <div className="flex flex-col h-full bg-black border-r border-neutral-800">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-neutral-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded bg-white text-black flex items-center justify-center"><Cpu className="w-4 h-4" /></div><span className="font-bold text-white text-sm tracking-widest font-mono">ASHFIR</span>
        </div>
        {isDrawer && (
          <button 
            onClick={() => setMenuOpen(false)}
            className="p-1.5 rounded-lg border border-cyan-900/30 text-cyan-500 hover:text-white"
          >
            ✕
          </button>
        )}
      </div>

      {/* Key badge */}
      <div className="px-4 py-2.5 border-b border-neutral-800">
        <div className="font-mono text-[10px] text-neutral-400 bg-neutral-950 rounded px-2 py-1.5 truncate border border-neutral-800 tracking-wider">
          {getKey()}
        </div>
      </div>

      {/* Privacy Lock Card */}
      {privacyHash && (
        <div className="px-4 py-3 border-b border-neutral-800 no-scramble">
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[8px] font-mono font-bold tracking-widest uppercase ${privacyLocked ? 'text-red-400' : 'text-white'}`}>
              {privacyLocked ? '🔒 VERİ KİLİTLİ' : '🔓 GİZLİLİK AÇIK'}
            </span>
            {!privacyLocked && (
              <button 
                onClick={() => {
                  localStorage.removeItem('privacy_unlocked_token');
                  window.location.reload();
                }}
                className="text-[8px] font-mono text-cyan-700 hover:text-red-400 transition-colors uppercase font-bold"
              >
                KİLİTLE
              </button>
            )}
          </div>
          
          {privacyLocked ? (
            <div className="space-y-1.5">
              <input
                type="password"
                className="inp text-[10px] font-mono text-center tracking-widest py-1 bg-[#050810]"
                value={privacyInput}
                onChange={e => setPrivacyInput(e.target.value)}
                placeholder="Şifre Girin"
                disabled={privacyLockoutSecs > 0}
                onKeyDown={e => {
                  if (e.key === 'Enter' && privacyLockoutSecs === 0) {
                    handlePrivacyUnlock()
                  }
                }}
              />
              {privacyError && (
                <div className="text-[8px] font-mono text-red-400 text-center">
                  {privacyError}
                </div>
              )}
              <button
                onClick={handlePrivacyUnlock}
                disabled={privacyLockoutSecs > 0}
                className="w-full btn-primary py-1 px-2 text-[8px] font-mono font-bold flex items-center justify-center gap-1 border-red-500/25 text-red-400 bg-red-500/5 hover:bg-red-500/10"
              >
                <Zap className="w-2.5 h-2.5" />
                {privacyLockoutSecs > 0 ? `ENGELLENDİ (${privacyLockoutSecs}s)` : 'KİLİT AÇ'}
              </button>
            </div>
          ) : (
            <div className="text-[9px] font-mono text-cyan-600/70 italic">
              Gizlilik şifresi aktif.
            </div>
          )}
        </div>
      )}

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-mono font-bold tracking-wider uppercase transition-all duration-200 ` +
              (isActive
                ? 'bg-white text-black border border-white'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent')
            }
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Agent status */}
      <div className="px-4 py-3 border-t border-neutral-800">
        <div className="text-[9px] font-mono font-bold text-neutral-500 uppercase tracking-[0.2em] mb-2">
          Connected Nodes
        </div>
        {agents.length === 0 ? (
          <div className="flex items-center gap-2 text-[10px] text-cyan-800 font-mono">
            <div className="w-1.5 h-1.5 rounded-full bg-neutral-700" />
            No agents linked
          </div>
        ) : (
          <div className="space-y-1.5">
            {agents.slice(0, 3).map(a => (
              <div key={a.machine_name} className="flex items-center gap-2">
                <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${a.online ? 'bg-white' : 'bg-neutral-700'}`} />
                <div className="min-w-0">
                  <div className="text-[10px] text-white truncate font-mono">{a.machine_name}</div>
                  <div className="text-[9px] text-neutral-500 font-mono">{a.files_uploaded} files</div>
                </div>
              </div>
            ))}
            {agents.length > 3 && <div className="text-[9px] text-neutral-500 font-mono">+{agents.length - 3} more</div>}
          </div>
        )}
        {onlineCount > 0 && (
          <div className="mt-2 flex items-center gap-1.5">
            <Zap className="w-3 h-3 text-white" />
            <span className="text-[9px] text-white font-mono font-bold tracking-wider">{onlineCount} ONLINE</span>
          </div>
        )}
      </div>

      {/* Logout */}
      <div className="px-3 pb-4">
        <button
          onClick={logout}
          className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-mono text-neutral-500 hover:text-white hover:bg-neutral-900 w-full border border-transparent tracking-wider uppercase font-bold"
        >
          <LogOut className="w-4 h-4" />
          Disconnect
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-black text-white">
      {showIntro && (
        <div className="ashfir-intro no-scramble">
          <div className="ashfir-intro-glow" />
          <div className="ashfir-intro-stage">
            <div className="ashfir-intro-line-top" />
            <div className="ashfir-intro-title" aria-label="ASHFIR">
              {'ASHFIR'.split('').map((ch, idx) => (
                <span
                  key={idx}
                  className="ashfir-intro-char"
                  style={{ animationDelay: `${idx * 80}ms, ${850 + idx * 55}ms` }}
                >
                  {ch}
                </span>
              ))}
            </div>
            <div className="ashfir-intro-line" />
          </div>
        </div>
      )}
      {/* Desktop Sidebar */}
      <aside className="w-56 flex-shrink-0 hidden md:flex flex-col fixed inset-y-0 left-0 z-30">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Header Bar */}
      <header className="flex md:hidden items-center justify-between px-4 py-3 bg-black border-b border-neutral-800 fixed top-0 inset-x-0 z-40">
        <div className="flex items-center gap-2">
          <Cpu className="w-5 h-5 text-white" />
          <span className="font-black text-white text-xs tracking-widest">ASHFIR</span>
        </div>
        <div className="flex items-center gap-3">
          {onlineCount > 0 && (
            <div className="flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/20 rounded px-1.5 py-0.5">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 " />
              <span className="text-[8px] text-white font-mono font-bold">{onlineCount} ON</span>
            </div>
          )}
          <button 
            onClick={() => setMenuOpen(!menuOpen)}
            className="p-1.5 rounded-lg border border-cyan-900/30 text-white active:bg-cyan-500/10 transition-colors"
          >
            <span className="text-sm font-mono font-bold">MENU</span>
          </button>
        </div>
      </header>

      {/* Mobile Menu Drawer (Slide-over overlay) */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          {/* Backdrop overlay */}
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm" 
            onClick={() => setMenuOpen(false)}
          />
          <aside className="w-64 max-w-xs relative flex flex-col h-full z-10 shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav className="flex md:hidden justify-around items-center fixed bottom-0 inset-x-0 h-14 bg-black border-t border-neutral-800 z-40 px-2 select-none">
        {[
          { to: '/dashboard', icon: LayoutDashboard, label: 'Panel' },
          { to: '/files',     icon: FolderOpen,      label: 'Dosya' },
          { to: '/system-map',icon: HardDrive,       label: 'Keşfet' },
          { to: '/autonomous-agent', icon: Cpu,      label: 'Otonom' }
        ].map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center flex-1 py-1 text-[9px] font-mono font-bold uppercase transition-colors ` +
              (isActive ? 'text-white' : 'text-cyan-700')
            }
          >
            <Icon className="w-4 h-4 mb-0.5" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Main Content Layout Wrapper */}
      <div className="flex-1 md:ml-56 min-h-screen overflow-x-hidden pt-14 md:pt-0 pb-14 md:pb-0 relative flex flex-col">
        {/* Subtle grid background */}
        
        <main className="flex-1 relative z-10 flex flex-col w-full">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
