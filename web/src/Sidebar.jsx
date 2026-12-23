import React from 'react'

const STATUS_COLOR = {
  working: 'var(--working)',
  blocked: 'var(--blocked)',
  done: 'var(--done)',
  idle: 'var(--idle)',
  unknown: 'var(--unknown)',
}

function statusOf(t) {
  if (t.state !== 'live') return 'idle'
  return t.status || 'unknown'
}

function label(t) {
  return t.name || t.agent || (t.argv && t.argv[0] && t.argv[0].split('/').pop()) || t.address
}

function cwdShort(cwd) {
  if (!cwd) return ''
  const parts = cwd.replace(/\/+$/, '').split('/')
  return parts[parts.length - 1] || cwd
}

export default function Sidebar({ terminals, selected, onSelect, onNew, onKill, connected }) {
  const live = terminals.filter(t => t.state === 'live')
  const finished = terminals.filter(t => t.state !== 'live')

  return (
    <aside style={{
      width: 264, minWidth: 264, background: 'var(--card)',
      borderRight: '1px solid var(--line)', display: 'flex', flexDirection: 'column',
    }}>
      <header style={{ padding: '16px 16px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <HerdrMark />
          <span style={{ fontWeight: 600, fontSize: 15 }}>herdr</span>
          <span style={{ fontSize: 11, color: 'var(--dim)', fontWeight: 400 }}>core</span>
        </div>
        <button onClick={onNew} title="New terminal" style={newBtn}>+</button>
      </header>

      <div style={{ padding: '0 16px 8px', fontSize: 11, color: connected ? 'var(--done)' : 'var(--danger)', display: 'flex', alignItems: 'center', gap: 6 }}>
        <Dot color={connected ? 'var(--done)' : 'var(--danger)'} />
        {connected ? 'connected' : 'disconnected'}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 8px' }}>
        {live.length === 0 && (
          <div style={{ padding: 16, color: 'var(--dim)', fontSize: 13, textAlign: 'center' }}>No live terminals</div>
        )}
        {live.map(t => (
          <TermRow key={t.address} t={t} selected={selected === t.address} onSelect={onSelect} onKill={onKill} />
        ))}
        {finished.length > 0 && (
          <>
            <div style={{ padding: '12px 8px 4px', fontSize: 11, color: 'var(--dim)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Finished
            </div>
            {finished.map(t => (
              <TermRow key={t.address} t={t} selected={selected === t.address} onSelect={onSelect} onKill={onKill} dim />
            ))}
          </>
        )}
      </div>

      <footer style={{ padding: '10px 16px', borderTop: '1px solid var(--line)', fontSize: 11, color: 'var(--dim)' }}>
        {live.length} live · {terminals.length} total
      </footer>
    </aside>
  )
}

function TermRow({ t, selected, onSelect, onKill, dim }) {
  const st = statusOf(t)
  return (
    <div
      onClick={() => onSelect(t.address)}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px',
        borderRadius: 8, cursor: 'pointer', marginBottom: 2,
        background: selected ? 'var(--raised)' : 'transparent',
        border: selected ? '1px solid var(--line)' : '1px solid transparent',
        opacity: dim ? 0.5 : 1,
      }}
      onMouseEnter={e => { if (!selected) e.currentTarget.style.background = 'var(--raised)' }}
      onMouseLeave={e => { if (!selected) e.currentTarget.style.background = 'transparent' }}
    >
      <Dot color={STATUS_COLOR[st]} pulse={st === 'working'} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {label(t)}
        </div>
        <div className="mono" style={{ fontSize: 11, color: 'var(--dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t.address}{t.cwd ? ` · ${cwdShort(t.cwd)}` : ''}
        </div>
      </div>
      <button
        onClick={e => { e.stopPropagation(); onKill(t.address) }}
        title="Kill terminal"
        style={{ background: 'none', border: 'none', color: 'var(--dim)', fontSize: 15, padding: '0 2px', lineHeight: 1 }}
        onMouseEnter={e => e.currentTarget.style.color = 'var(--danger)'}
        onMouseLeave={e => e.currentTarget.style.color = 'var(--dim)'}
      >×</button>
    </div>
  )
}

function Dot({ color, pulse }) {
  return (
    <span style={{
      width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0,
      animation: pulse ? 'hcw-pulse 1.2s ease-in-out infinite' : 'none',
    }} />
  )
}

function HerdrMark() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <rect x={2} y={2} width={20} height={20} rx={5} fill="var(--amber)" />
      <path d="M8 8v8M8 12h4M12 8v8" stroke="#0e0f11" strokeWidth={1.6} strokeLinecap="round" />
    </svg>
  )
}

const newBtn = {
  background: 'var(--raised)', border: '1px solid var(--line)', color: 'var(--fg)',
  width: 26, height: 26, borderRadius: 7, fontSize: 17, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
}

// pulse keyframes injected once
if (typeof document !== 'undefined' && !document.getElementById('hcw-kf')) {
  const s = document.createElement('style')
  s.id = 'hcw-kf'
  s.textContent = '@keyframes hcw-pulse{0%,100%{opacity:1}50%{opacity:0.35}}'
  document.head.appendChild(s)
}
