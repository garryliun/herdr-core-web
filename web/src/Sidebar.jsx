import React, { useState } from 'react'
import { agentState, agentApp, displayTitle } from './spaces.js'
import { ProgramIcon, StatusMark } from './Icons.jsx'

export default function Sidebar({ spaces, currentSpace, selectedPane, onSelectSpace, onSelectTerminal, onPalette, onKill, connected, onSpaceMenu, onNewSpace, onDropTab }) {
  const [width, setWidth] = useState(() => clampWidth(Number(localStorage.getItem('hcw.sidebarWidth')) || 268))
  const [dropSpace, setDropSpace] = useState(null)
  const startResize = (e) => {
    e.preventDefault()
    const startX = e.clientX, startWidth = width
    const move = ev => {
      const w = clampWidth(startWidth + ev.clientX - startX)
      setWidth(w); localStorage.setItem('hcw.sidebarWidth', String(w))
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const all = spaces.flatMap(sp => sp.terminals)
  const agents = all.filter(t => t.state === 'live' && agentApp(t))
  const needs = agents.filter(t => agentState(t) === 'blocked').length

  return (
    <aside style={{ width, minWidth: width, background: 'var(--chrome)', borderRight: '1px solid var(--line)', display: 'flex', flexDirection: 'column', position: 'relative' }}>
      <div style={{ padding: '8px 8px 4px' }}>
        <button onClick={onPalette} style={{
          width: '100%', height: 28, display: 'flex', alignItems: 'center', gap: 8, padding: '0 9px',
          background: 'var(--hover)', border: 'none', borderRadius: 7, color: 'var(--dim)', fontSize: 12.5,
        }}>
          <HerdrMark /><span style={{ flex: 1, textAlign: 'left' }}>Search or run</span><span style={{ fontSize: 11 }}>⌘⇧P</span>
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '1px 8px 0' }}>
        <div style={{ height: 30, display: 'flex', alignItems: 'center', padding: '0 8px', fontSize: 11.5, fontWeight: 500, color: 'var(--dim)' }}>Spaces</div>
        <button onClick={onNewSpace} title="New space" style={smallButton}>+</button>
      </div>
      <div style={{ padding: '0 8px', overflowY: 'auto', maxHeight: '42%' }}>
        {spaces.map(sp => {
          const active = currentSpace?.key === sp.key
          return <button key={sp.key} onClick={() => onSelectSpace(sp.key)} onContextMenu={e => onSpaceMenu(e, sp)}
            onDragOver={e => { if (e.dataTransfer.types.includes('application/x-herdr-tab')) { e.preventDefault(); setDropSpace(sp.key) } }}
            onDragLeave={() => setDropSpace(v => v === sp.key ? null : v)}
            onDrop={e => { e.preventDefault(); setDropSpace(null); onDropTab(e, sp) }}
            style={{
            width: '100%', height: 30, display: 'flex', alignItems: 'center', gap: 9, padding: '0 8px',
            borderRadius: 7, border: 'none', marginBottom: 2, textAlign: 'left', cursor: 'pointer',
            background: active ? 'var(--selected)' : 'transparent', color: active ? 'var(--fg)' : 'var(--mute)',
            boxShadow: dropSpace === sp.key ? 'inset 0 0 0 1px var(--accent)' : 'none',
          }}>
            <SpaceMark name={sp.name} />
            <span style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sp.name}</span>
          </button>
        })}
      </div>

      <div style={{ borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 4, minHeight: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div style={{ height: 30, display: 'flex', alignItems: 'center', gap: 6, padding: '0 16px', fontSize: 11.5, fontWeight: 500, color: 'var(--dim)' }}>
          Agents <span>{agents.length}</span>{needs > 0 && <span style={{ color: 'var(--blocked)' }}>{needs} need{needs === 1 ? 's' : ''} you</span>}
        </div>
        <div style={{ overflowY: 'auto', padding: '0 8px 8px' }}>
          <AgentSection title="Needs you" status="blocked" agents={agents} selected={selectedPane} onSelect={onSelectTerminal} />
          <AgentSection title="Done" status="done" agents={agents} selected={selectedPane} onSelect={onSelectTerminal} />
          <AgentSection title="Working" status="working" agents={agents} selected={selectedPane} onSelect={onSelectTerminal} />
          <AgentSection title="Idle" status="idle" agents={agents} selected={selectedPane} onSelect={onSelectTerminal} collapsible />
        </div>
      </div>

      <footer style={{ height: 40, padding: '0 8px', borderTop: '1px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', fontSize: 12.5, color: 'var(--mute)' }}>
          <MonitorIcon />This computer<span style={{ color: 'var(--dim)', fontSize: 11 }}>⌄</span>
        </div>
        <span title={connected ? 'Connected' : 'Disconnected'} style={{ width: 7, height: 7, borderRadius: '50%', background: connected ? 'var(--done)' : 'var(--danger)', marginRight: 8 }} />
      </footer>
      <div onPointerDown={startResize} onDoubleClick={() => { setWidth(268); localStorage.setItem('hcw.sidebarWidth', '268') }} title="Drag to resize; double-click to reset"
        style={{ position: 'absolute', right: -3, top: 0, bottom: 0, width: 7, cursor: 'col-resize', zIndex: 10 }} />
    </aside>
  )
}

function AgentSection({ title, status, agents, selected, onSelect, collapsible = false }) {
  const [open, setOpen] = useState(!collapsible)
  const list = agents.filter(t => {
    const s = agentState(t)
    return status === 'idle' ? ['idle', 'unknown'].includes(s) : s === status
  })
  if (!list.length) return null
  return <div>
    <button onClick={() => collapsible && setOpen(v => !v)} style={{ width: '100%', height: 28, display: 'flex', alignItems: 'center', gap: 7, padding: '0 8px', background: 'none', border: 'none', color: 'var(--dim)', fontSize: 11.5 }}>
      {collapsible && <span style={{ fontSize: 9 }}>{open ? '▾' : '▸'}</span>}{title}<span>{list.length}</span>
    </button>
    {open && list.map(t => <button key={t.address} onClick={() => onSelect(t.address)} style={{
      width: '100%', minHeight: 36, display: 'flex', alignItems: 'center', gap: 9, padding: '5px 8px',
      background: selected === t.address ? 'var(--selected)' : 'transparent', border: 'none', borderRadius: 7,
      color: 'var(--mute)', textAlign: 'left', cursor: 'pointer',
    }}>
      <ProgramIcon app={agentApp(t)} size={14} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 12.5, color: 'var(--fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayTitle(t)}</span>
        <span className="mono" style={{ display: 'block', fontSize: 10.5, color: 'var(--dim)' }}>{t.address}</span>
      </span>
      <StatusMark status={agentState(t)} />
    </button>)}
  </div>
}

function SpaceMark({ name }) {
  return <span style={{ width: 15, height: 15, borderRadius: 4, background: 'var(--done)', color: '#101114', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, flexShrink: 0 }}>
    {[...name][0]?.toUpperCase() || '?'}
  </span>
}
function HerdrMark() {
  return <span style={{ width: 16, height: 16, borderRadius: 4, background: 'var(--amber)', color: '#101114', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 11 }}>H</span>
}
function MonitorIcon() {
  return <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}><rect x={3} y={4} width={18} height={12} rx={2} /><path d="M8 20h8M12 16v4" /></svg>
}
const smallButton = { width: 26, height: 26, borderRadius: 7, background: 'none', border: 'none', color: 'var(--dim)', fontSize: 16 }
const clampWidth = w => Math.max(190, Math.min(480, w))
