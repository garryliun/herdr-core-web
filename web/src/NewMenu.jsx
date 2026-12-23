import React, { useEffect, useRef, useState } from 'react'
import { ProgramIcon } from './Icons.jsx'

// Port of herdr-app's defaults/mods/new-menu: Terminal, installed agents with
// number shortcuts, then New space. The official worktree actions need the
// desktop app's git integration and are intentionally not shown here.
export default function NewMenu({ anchor, onLaunch, onNewSpace, onClose }) {
  const [agents, setAgents] = useState([])
  const [loaded, setLoaded] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    fetch('/api/agents').then(r => r.json()).then(d => setAgents(d.agents || [])).catch(() => {}).finally(() => setLoaded(true))
  }, [])

  const installed = agents.filter(a => a.installed)
  const choices = [...installed, ...agents.filter(a => !a.installed).slice(0, 2)]

  useEffect(() => {
    const key = e => {
      if (e.key === 'Escape') onClose()
      if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        const a = installed[Number(e.key) - 1]
        if (a) { onClose(); onLaunch(a.Run || a.run, a.Name || a.name) }
      }
    }
    const down = e => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    window.addEventListener('keydown', key, true)
    window.addEventListener('mousedown', down)
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('mousedown', down) }
  }, [installed, onClose, onLaunch])

  const left = Math.min(anchor.x, window.innerWidth - 270)
  const top = Math.min(anchor.y, window.innerHeight - 420)
  return <div ref={ref} style={{ position: 'fixed', left, top, zIndex: 90, width: 250, maxHeight: 491, overflowY: 'auto', background: 'var(--popover)', border: '1px solid var(--line)', borderRadius: 10, padding: 5, boxShadow: '0 12px 40px rgba(0,0,0,.45)', fontSize: 12.8 }}>
    <MenuRow icon="shell" title="Terminal" hint="⌃T" onClick={() => onLaunch([], '')} />
    <div style={{ padding: '8px 9px 4px', fontSize: 11, color: 'var(--dim)' }}>Start an agent</div>
    {choices.map((a, i) => <MenuRow key={a.key} app={a.key} title={a.name} hint={a.installed ? (i < 9 ? String(i + 1) : '') : 'not installed'} enabled={a.installed}
      onClick={() => onLaunch(a.run, a.name)} />)}
    {!loaded && <div style={{ padding: '6px 9px', color: 'var(--dim)' }}>Checking installed agents…</div>}
    <div style={{ height: 1, background: 'var(--line)', margin: '5px 4px' }} />
    <MenuRow textIcon="+" title="New space" hint="⌃⇧N" onClick={onNewSpace} />
  </div>
}

function MenuRow({ app, icon, textIcon, title, hint, onClick, enabled = true }) {
  return <button onClick={() => { if (enabled) onClick() }} style={{ width: '100%', height: 31, display: 'flex', alignItems: 'center', gap: 10, padding: '0 9px', border: 'none', borderRadius: 7, background: 'transparent', color: enabled ? 'var(--fg)' : 'var(--dim)', cursor: enabled ? 'pointer' : 'default', fontSize: 12.8 }}
    onMouseEnter={e => { if (enabled) e.currentTarget.style.background = 'var(--selected)' }}
    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
    {textIcon ? <span style={{ width: 14, textAlign: 'center' }}>{textIcon}</span> : <ProgramIcon app={app || icon} />}
    <span style={{ flex: 1, textAlign: 'left' }}>{title}</span><span style={{ fontSize: 11, color: 'var(--dim)' }}>{hint}</span>
  </button>
}
