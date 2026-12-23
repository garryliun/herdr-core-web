import React, { useEffect, useState, useCallback, useRef } from 'react'
import TerminalView from './TerminalView.jsx'
import Sidebar from './Sidebar.jsx'

export default function App() {
  const [terminals, setTerminals] = useState([])
  const [selected, setSelected] = useState(null)
  const [connected, setConnected] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const selectedRef = useRef(null)

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/terminals')
      const d = await r.json()
      const terms = d.terminals || []
      setTerminals(terms)
      setConnected(true)
      // keep selection stable; auto-select first live one
      setSelected(prev => {
        if (prev && terms.some(t => t.address === prev)) return prev
        const first = terms.find(t => t.state === 'live') || terms[0]
        return first ? first.address : null
      })
    } catch (e) {
      setConnected(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  // live events -> refresh on any change
  useEffect(() => {
    let ws, retry, closed = false
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}/ws/events`)
      ws.onmessage = () => refresh()
      ws.onclose = () => { if (!closed) retry = setTimeout(connect, 2000) }
      ws.onerror = () => ws.close()
    }
    connect()
    return () => { closed = true; clearTimeout(retry); ws && ws.close() }
  }, [refresh])

  const current = terminals.find(t => t.address === selected)

  const launch = async (line, name) => {
    setShowNew(false)
    try {
      const r = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ line, name: name || undefined }),
      })
      const d = await r.json()
      await refresh()
      if (d.terminal?.address) setSelected(d.terminal.address)
      else if (d.address) setSelected(d.address)
    } catch (e) { console.error(e) }
  }

  const kill = async (addr) => {
    await fetch(`/api/kill?terminal=${encodeURIComponent(addr)}`, { method: 'POST' })
    refresh()
  }

  return (
    <div style={{ display: 'flex', height: '100%' }}>
      <Sidebar
        terminals={terminals}
        selected={selected}
        onSelect={setSelected}
        onNew={() => setShowNew(true)}
        onKill={kill}
        connected={connected}
      />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {current ? (
          <TerminalView key={current.address} terminal={current} />
        ) : (
          <EmptyState onNew={() => setShowNew(true)} connected={connected} />
        )}
      </main>
      {showNew && <NewTerminalModal onLaunch={launch} onClose={() => setShowNew(false)} />}
    </div>
  )
}

function EmptyState({ onNew, connected }) {
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <img src="/herdr-logo.svg" alt="" width={48} height={48} style={{ opacity: 0.5 }} onError={e => e.target.style.display = 'none'} />
      <div style={{ color: 'var(--mute)', fontSize: 15 }}>
        {connected ? 'No terminal selected' : 'Connecting to herdr-core…'}
      </div>
      <button onClick={onNew} style={primaryBtn}>New terminal</button>
    </div>
  )
}

const primaryBtn = {
  background: 'var(--fg)', color: 'var(--bg)', border: 'none',
  borderRadius: 999, padding: '8px 18px', fontWeight: 500, fontSize: 14,
}

function NewTerminalModal({ onLaunch, onClose }) {
  const [line, setLine] = useState('')
  const [name, setName] = useState('')
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])
  const presets = [
    { label: 'Shell', line: '' },
    { label: 'pi', line: 'pi' },
    { label: 'claude', line: 'claude' },
    { label: 'codex', line: 'codex' },
    { label: 'htop', line: 'htop' },
  ]
  return (
    <div style={overlay} onClick={onClose}>
      <div style={modal} onClick={e => e.stopPropagation()}>
        <h3 style={{ marginBottom: 16, fontWeight: 600 }}>New terminal</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {presets.map(p => (
            <button key={p.label} onClick={() => onLaunch(p.line, p.label === 'Shell' ? '' : p.label)}
              style={presetBtn}>{p.label}</button>
          ))}
        </div>
        <form onSubmit={e => { e.preventDefault(); onLaunch(line, name) }}>
          <input ref={inputRef} className="mono" placeholder="Command (e.g. fish, npm run dev, ssh host)"
            value={line} onChange={e => setLine(e.target.value)} style={inputStyle} />
          <input placeholder="Name (optional)" value={name} onChange={e => setName(e.target.value)}
            style={{ ...inputStyle, marginTop: 8 }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={ghostBtn}>Cancel</button>
            <button type="submit" style={primaryBtn}>Launch</button>
          </div>
        </form>
      </div>
    </div>
  )
}

const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }
const modal = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 24, width: 440, maxWidth: '92vw' }
const inputStyle = { width: '100%', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 12px', color: 'var(--fg)', fontSize: 14, outline: 'none' }
const presetBtn = { background: 'var(--raised)', border: '1px solid var(--line)', color: 'var(--fg)', borderRadius: 8, padding: '6px 14px', fontSize: 13 }
const ghostBtn = { background: 'transparent', border: '1px solid var(--line)', color: 'var(--mute)', borderRadius: 999, padding: '8px 18px', fontSize: 14 }
