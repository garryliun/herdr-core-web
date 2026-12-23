import React, { useEffect, useRef } from 'react'

// Lightweight right-click menu, styled like the Herdr app popovers.
export default function ContextMenu({ x, y, items, onClose }) {
  const ref = useRef(null)

  useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    const onEsc = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onEsc)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onEsc) }
  }, [onClose])

  // clamp to viewport
  const style = { left: x, top: y }
  return (
    <div ref={ref} style={{
      position: 'fixed', ...style, zIndex: 100, minWidth: 180,
      background: 'var(--raised)', border: '1px solid var(--line)', borderRadius: 10,
      padding: 4, boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
    }}>
      {items.map((it, i) => it === '-' ? (
        <div key={i} style={{ height: 1, background: 'var(--line)', margin: '4px 6px' }} />
      ) : (
        <button key={i} onClick={() => { onClose(); it.onClick?.() }}
          style={{
            display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left',
            padding: '7px 10px', borderRadius: 6, border: 'none', background: 'transparent',
            color: it.danger ? 'var(--danger)' : 'var(--fg)', fontSize: 13, cursor: 'pointer',
          }}
          onMouseEnter={e => e.currentTarget.style.background = 'var(--card)'}
          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
        >{it.label}</button>
      ))}
    </div>
  )
}
