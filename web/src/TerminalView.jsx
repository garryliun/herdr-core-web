import React, { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'

export default function TerminalView({ terminal: t, tabName }) {
  const containerRef = useRef(null)
  const termRef = useRef(null)
  const wsRef = useRef(null)
  const fitRef = useRef(null)
  const [status, setStatus] = useState('connecting')

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const term = new Terminal({
      fontFamily: '"JetBrainsMono Nerd Font", "JetBrains Mono", "Geist Mono", ui-monospace, monospace',
      fontSize: 14,
      lineHeight: 1.15,
      cursorBlink: true,
      scrollback: 5000,
      theme: {
        background: '#0e0f11',
        foreground: '#f3f3f4',
        cursor: '#e8912a',
        cursorAccent: '#0e0f11',
        selectionBackground: '#2a2d33',
        black: '#454c59', red: '#e06c75', green: '#98c379', yellow: '#e5c07b',
        blue: '#61afef', magenta: '#c678dd', cyan: '#56b6c2', white: '#abb2bf',
        brightBlack: '#767676', brightRed: '#e06c75', brightGreen: '#98c379',
        brightYellow: '#e5c07b', brightBlue: '#61afef', brightMagenta: '#c678dd',
        brightCyan: '#56b6c2', brightWhite: '#f3f3f4',
      },
      allowProposedApi: true,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.loadAddon(new WebLinksAddon())
    term.open(el)
    termRef.current = term
    fitRef.current = fit

    // Custom key handling the way the Herdr app encodes it (src/terminal.rs):
    // shift+enter -> a newline the running program understands, not a submit.
    // pi's keys.js accepts shift+enter as kitty CSI-u (13;2u) when kitty mode is
    // active, or xterm modifyOtherKeys (27;2;13~) as the fallback. Since we don't
    // negotiate kitty mode, send the modifyOtherKeys form, which pi, claude and
    // codex all decode as a newline.
    term.attachCustomKeyEventHandler((e) => {
      if (e.shiftKey && e.key === 'Enter') {
        // Send once on keydown. Returning false for keypress as well is
        // essential: otherwise xterm also emits a plain \r after our newline
        // sequence, which submits the message.
        if (e.type === 'keydown' && ws && ws.readyState === 1) {
          ws.send(new TextEncoder().encode('\x1b[27;2;13~'))
        }
        return false
      }
      return true
    })

    let closed = false
    let ws

    const connect = () => {
      if (closed) return
      setStatus('connecting')
      const dims = fit.proposeDimensions() || { cols: 100, rows: 30 }
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const url = `${proto}://${location.host}/ws/attach?terminal=${encodeURIComponent(t.address)}&rows=${dims.rows}&cols=${dims.cols}`
      ws = new WebSocket(url)
      ws.binaryType = 'arraybuffer'
      wsRef.current = ws

      ws.onopen = () => setStatus('live')
      ws.onmessage = (ev) => {
        if (typeof ev.data === 'string') {
          try {
            const msg = JSON.parse(ev.data)
            if (msg.type === 'closed') { setStatus('closed'); term.write('\r\n\x1b[90m[terminal closed]\x1b[0m\r\n') }
            if (msg.type === 'error') { setStatus('error'); term.write(`\r\n\x1b[31m[error: ${msg.message?.message || 'attach failed'}]\x1b[0m\r\n`) }
          } catch { /* ignore */ }
        } else {
          term.write(new Uint8Array(ev.data))
        }
      }
      ws.onclose = () => { if (!closed) setStatus('closed') }
      ws.onerror = () => { if (!closed) setStatus('error') }
    }

    // initial fit then connect
    requestAnimationFrame(() => { fit.fit(); connect() })

    // keyboard input -> ws
    const dataSub = term.onData((data) => {
      if (ws && ws.readyState === 1) ws.send(new TextEncoder().encode(data))
    })

    // resize observer
    const ro = new ResizeObserver(() => {
      try {
        fit.fit()
        const d = fit.proposeDimensions()
        if (d && ws && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'resize', cols: d.cols, rows: d.rows }))
        }
      } catch {}
    })
    ro.observe(el)

    // focus reporting
    const focusSub = term.onFocus?.(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'focus', focus: true })))
    const blurSub = term.onBlur?.(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'focus', focus: false })))

    return () => {
      closed = true
      dataSub.dispose()
      focusSub?.dispose?.()
      blurSub?.dispose?.()
      ro.disconnect()
      if (ws) { try { ws.send(JSON.stringify({ type: 'detach' })); ws.close() } catch {} }
      term.dispose()
    }
  }, [t.address])

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <header style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px',
        borderBottom: '1px solid var(--line)', background: 'var(--card)', minHeight: 36,
      }}>
        <AppIcon app={t.status?.app || t.agent} />
        <span style={{ fontWeight: 500, fontSize: 13 }}>{t.title || tabName || t.name || t.address}</span>
        <span style={{ fontSize: 12, color: 'var(--dim)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} className="mono">
          {t.cwd}
        </span>
        <StatusPill status={status} />
      </header>

      <div ref={containerRef} style={{ flex: 1, padding: '8px 4px 4px 12px', minHeight: 0 }} />
    </div>
  )
}


function AppIcon({ app }) {
  const color = { pi: '#b4befe', claude: '#e8912a', codex: '#a6e3a1', hermes: '#cba6f7' }[(app || '').toLowerCase()] || 'var(--dim)'
  return <span style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
}

function StatusPill({ status }) {
  const map = {
    live: ['var(--done)', 'live'],
    connecting: ['var(--working)', 'connecting'],
    closed: ['var(--idle)', 'closed'],
    error: ['var(--danger)', 'error'],
  }
  const [color, text] = map[status] || map.connecting
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--mute)' }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />
      {text}
    </span>
  )
}

