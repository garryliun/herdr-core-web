import React from 'react'

export function ProgramIcon({ app, size = 14, color = 'currentColor', style = {} }) {
  const name = ({ pi: 'pi', claude: 'claude', codex: 'codex', hermes: 'hermes' }[(app || '').toLowerCase()] || 'shell')
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, flexShrink: 0, display: 'inline-block', background: color,
      WebkitMask: `url(/icons/${name}.svg) center / contain no-repeat`,
      mask: `url(/icons/${name}.svg) center / contain no-repeat`,
      ...style,
    }} />
  )
}

export function StatusMark({ status, size = 12 }) {
  if (status === 'working') return <span className="hcw-spinner" style={{ width: size, height: size }} />
  if (status === 'blocked') return <span style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--blocked)' }} />
  if (status === 'done') return <span style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--done)' }} />
  return <span style={{ width: 7, height: 7, borderRadius: 4, border: '1.5px solid var(--idle)' }} />
}
