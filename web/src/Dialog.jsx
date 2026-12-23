import React, { useEffect, useRef, useState } from 'react'

// Themed replacement for window.prompt/confirm, using the same popover tokens
// as the command palette and new-menu.
export default function Dialog({ title, message, initialValue = '', placeholder = '', confirmLabel = 'Save', danger = false, onSubmit, onClose }) {
  const [value, setValue] = useState(initialValue)
  const inputRef = useRef(null)
  const buttonRef = useRef(null)
  const prompt = initialValue !== null

  useEffect(() => {
    if (prompt) { inputRef.current?.focus(); inputRef.current?.select() }
    else buttonRef.current?.focus()
  }, [])

  const submit = () => { const v = prompt ? value.trim() : true; if (prompt && !v) return; onSubmit(v) }
  return (
    <div style={backdrop} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <form style={card} onSubmit={e => { e.preventDefault(); submit() }} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }}>
        <h3 style={{ fontSize: 14, fontWeight: 600 }}>{title}</h3>
        {message && <div style={{ color: 'var(--mute)', fontSize: 13, lineHeight: 1.5, marginTop: 8 }}>{message}</div>}
        {prompt && <input ref={inputRef} value={value} placeholder={placeholder} onChange={e => setValue(e.target.value)} style={input} />}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
          <button type="button" onClick={onClose} style={cancel}>Cancel <span style={{ color: 'var(--dim)', marginLeft: 5 }}>Esc</span></button>
          <button ref={buttonRef} type="submit" disabled={prompt && !value.trim()} style={{ ...confirm, ...(danger ? dangerBtn : {}) }}>{confirmLabel}</button>
        </div>
      </form>
    </div>
  )
}

const backdrop = { position: 'fixed', inset: 0, zIndex: 85, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.35)' }
const card = { width: 380, maxWidth: 'calc(100vw - 32px)', background: 'var(--popover)', border: '1px solid var(--line)', borderRadius: 12, padding: 20, boxShadow: '0 18px 60px rgba(0,0,0,.5)' }
const input = { width: '100%', height: 36, marginTop: 16, padding: '0 10px', borderRadius: 8, border: '1px solid var(--accent)', outline: 'none', background: 'var(--bg)', color: 'var(--fg)', fontSize: 13 }
const cancel = { height: 32, padding: '0 12px', borderRadius: 7, border: '1px solid var(--line)', background: 'transparent', color: 'var(--mute)', fontSize: 12 }
const confirm = { height: 32, padding: '0 14px', borderRadius: 7, border: 'none', background: 'var(--fg)', color: 'var(--bg)', fontWeight: 500, fontSize: 12 }
const dangerBtn = { background: 'var(--danger)', color: '#17191d' }
