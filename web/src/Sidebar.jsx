import React from 'react'
import { agentState, agentApp } from './spaces.js'

const STATUS_COLOR = {
  working: 'var(--working)',
  blocked: 'var(--blocked)',
  done: 'var(--done)',
  idle: 'var(--idle)',
  unknown: 'var(--unknown)',
  finished: 'var(--dim)',
}

export default function Sidebar({ spaces, currentSpace, onSelectSpace, onNew, onKill, connected, onSpaceMenu, onNewSpace }) {
  // agents summary across all terminals (like the GUI's "Agents 3 / Idle 3")
  const all = spaces.flatMap(sp => sp.terminals)
  const live = all.filter(t => t.state === 'live')
  const idleCount = live.filter(t => ['idle', 'unknown'].includes(agentState(t))).length

  return (
    <aside style={{
      width: 236, minWidth: 236, background: 'var(--card)',
      borderRight: '1px solid var(--line)', display: 'flex', flexDirection: 'column',
    }}>
      {/* search / run bar */}
      <div style={{ padding: '12px 12px 10px' }}>
        <button onClick={onNew} style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px',
          background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8,
          color: 'var(--dim)', fontSize: 13,
        }}>
          <SearchIcon /> Search or run
        </button>
      </div>

      {/* Spaces */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: 12 }}>
        <SectionLabel>Spaces</SectionLabel>
        <button onClick={onNewSpace} title="New space" style={{ background: 'none', border: 'none', color: 'var(--dim)', fontSize: 15, cursor: 'pointer' }}>+</button>
      </div>
      <div style={{ padding: '0 8px' }}>
        {spaces.map(sp => {
          const active = currentSpace && sp.key === currentSpace.key
          const hasLive = sp.terminals.some(t => t.state === 'live')
          return (
            <button key={sp.key} onClick={() => onSelectSpace(sp.key)} onContextMenu={(e) => onSpaceMenu(e, sp)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 9, padding: '7px 10px',
                borderRadius: 8, border: 'none', marginBottom: 2, textAlign: 'left',
                background: active ? 'var(--raised)' : 'transparent', cursor: 'pointer',
              }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: hasLive ? 'var(--accent)' : 'var(--dim)', flexShrink: 0 }} />
              <span style={{ fontSize: 13, fontWeight: active ? 500 : 400, color: active ? 'var(--fg)' : 'var(--mute)' }}>
                {sp.name}
              </span>
              <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--dim)' }}>{sp.terminals.length}</span>
            </button>
          )
        })}
      </div>

      {/* Agents summary */}
      <div style={{ marginTop: 'auto', padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--mute)', marginBottom: 4 }}>
          Agents <span style={{ color: 'var(--dim)' }}>{live.length}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--dim)' }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', border: '1px solid var(--dim)' }} />
          Idle <span>{idleCount}</span>
        </div>
      </div>

      <footer style={{ padding: '10px 16px', borderTop: '1px solid var(--line)', fontSize: 11, color: 'var(--dim)', display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: connected ? 'var(--done)' : 'var(--danger)' }} />
        {connected ? 'This computer' : 'disconnected'}
      </footer>
    </aside>
  )
}

function SectionLabel({ children }) {
  return <div style={{ padding: '6px 16px', fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: 0.6 }}>{children}</div>
}

function SearchIcon() {
  return (
    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <circle cx={11} cy={11} r={7} /><path d="m20 20-3.5-3.5" />
    </svg>
  )
}
