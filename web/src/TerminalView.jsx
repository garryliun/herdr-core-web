import React, { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { SearchAddon } from '@xterm/addon-search'
import { ProgramIcon } from './Icons.jsx'

export default function TerminalView({ terminal: t, tabName, focused = true, mobile = false, paneIndex = 1, paneCount = 1, onCyclePane }) {
  const containerRef = useRef(null)
  const termRef = useRef(null)
  const wsRef = useRef(null)
  const searchRef = useRef(null)
  const focusedRef = useRef(focused)
  const searchAddonRef = useRef(null)
  const fileRef = useRef(null)
  const [status, setStatus] = useState('connecting')
  const [searchOpen, setSearchOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [uploadStatus, setUploadStatus] = useState('')

  const uploadFiles = async (files) => {
    const list = Array.from(files || []).filter(f => f.size >= 0)
    if (!list.length || wsRef.current?.readyState !== 1) return
    setUploadStatus(`Uploading ${list.length} file${list.length === 1 ? '' : 's'}…`)
    try {
      const form = new FormData()
      for (const f of list) form.append('files', f, f.name || 'image.png')
      const r = await fetch('/api/upload', { method: 'POST', body: form })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'upload failed')
      const text = quotePaths(d.paths || [])
      if (text) wsRef.current.send(new TextEncoder().encode(text))
      setUploadStatus(`Added ${d.paths?.length || 0} file${d.paths?.length === 1 ? '' : 's'}`)
    } catch (e) { setUploadStatus(e.message) }
    setTimeout(() => setUploadStatus(''), 2500)
  }

  const pasteClipboard = async () => {
    if (navigator.clipboard?.read) {
      try {
        const items = await navigator.clipboard.read()
        const files = []
        for (const item of items) for (const type of item.types) {
          if (type.startsWith('image/')) {
            const blob = await item.getType(type)
            files.push(new File([blob], `clipboard.${type.split('/')[1] || 'png'}`, { type }))
          }
        }
        if (files.length) { await uploadFiles(files); return }
      } catch {}
    }
    navigator.clipboard?.readText().then(text => { if (text && wsRef.current?.readyState === 1) wsRef.current.send(new TextEncoder().encode(text)) }).catch(() => {})
  }

  useEffect(() => { focusedRef.current = focused; if (focused) termRef.current?.focus() }, [focused])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const term = new Terminal({
      fontFamily: '"JetBrains Mono", "Symbols Nerd Font", ui-monospace, monospace',
      fontSize: 14,
      fontWeight: 500,
      fontWeightBold: 700,
      lineHeight: 1.0,
      cursorBlink: true,
      scrollback: 5000,
      macOptionIsMeta: true,
      theme: {
        background: '#17191d', foreground: '#d2d4d9', cursor: '#d2d4d9', cursorAccent: '#17191d', selectionBackground: '#394454',
        black: '#45484f', red: '#dc8c95', green: '#a6bd91', yellow: '#d8be87', blue: '#96b2d7', magenta: '#b5a2ce', cyan: '#8cbdc3', white: '#d2d4d9',
        brightBlack: '#818793', brightRed: '#f0a5ad', brightGreen: '#bad5a2', brightYellow: '#ead2a1', brightBlue: '#b0cbef', brightMagenta: '#cbb7e6', brightCyan: '#a4d5db', brightWhite: '#f0f0f2',
      },
      allowProposedApi: true,
    })
    const fit = new FitAddon()
    const search = new SearchAddon()
    term.loadAddon(fit)
    term.loadAddon(search)
    term.loadAddon(new WebLinksAddon())
    term.open(el)
    termRef.current = term
    searchAddonRef.current = search

    let closed = false
    let ws
    let altPending = new Uint8Array()
    // xterm's alternate screen has no scrollback. On phones, keep full-screen
    // agents in the normal buffer so finger swipes can inspect prior output.
    const filterAltScreen = (chunk) => {
      const joined = new Uint8Array(altPending.length + chunk.length)
      joined.set(altPending); joined.set(chunk, altPending.length)
      let text = bytesToLatin1(joined)
      const partial = text.match(/\x1b(?:\[(?:\?[\d;]*)?)?$/)
      const cut = partial ? partial.index : text.length
      altPending = joined.slice(cut)
      text = text.slice(0, cut).replace(/\x1b\[\?(?:47|1047|1048|1049)[hl]/g, '')
      return latin1ToBytes(text)
    }

    const send = (data) => { if (ws?.readyState === 1) ws.send(new TextEncoder().encode(data)) }
    // Exact terminal mappings from herdr-app/src/terminal.rs. Return false on
    // both keydown and keypress so xterm doesn't additionally emit plain Enter.
    term.attachCustomKeyEventHandler((e) => {
      const combo = `${e.metaKey ? 'cmd-' : ''}${e.altKey ? 'alt-' : ''}${e.shiftKey ? 'shift-' : ''}${e.key.toLowerCase()}`
      const sequences = {
        'shift-enter': '\x1b[27;2;13~',
        'alt-arrowleft': '\x1bb', 'alt-arrowright': '\x1bf', 'alt-backspace': '\x17',
        'cmd-arrowleft': '\x01', 'cmd-arrowright': '\x05', 'cmd-backspace': '\x15',
      }
      const seq = sequences[combo]
      if (!seq) return true
      if (e.type === 'keydown') send(seq)
      return false
    })

    const connect = () => {
      if (closed) return
      setStatus('connecting')
      const dims = fit.proposeDimensions() || { cols: 100, rows: 30 }
      // Full-screen agents otherwise allocate only the phone's visible rows,
      // leaving nothing to scroll. Mobile viewers get a taller virtual screen.
      const rows = mobile ? Math.max(dims.rows, 120) : dims.rows
      if (mobile && (term.rows !== rows || term.cols !== dims.cols)) term.resize(dims.cols, rows)
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${location.host}/ws/attach?terminal=${encodeURIComponent(t.address)}&rows=${rows}&cols=${dims.cols}`)
      ws.binaryType = 'arraybuffer'
      wsRef.current = ws
      ws.onopen = () => setStatus('live')
      ws.onmessage = (ev) => {
        if (typeof ev.data === 'string') {
          try {
            const msg = JSON.parse(ev.data)
            if (msg.type === 'closed') { setStatus('closed'); term.write('\r\n\x1b[90m[terminal closed]\x1b[0m\r\n') }
            if (msg.type === 'error') { setStatus('error'); term.write(`\r\n\x1b[31m[error: ${msg.message?.message || 'attach failed'}]\x1b[0m\r\n`) }
          } catch {}
        } else {
          const atBottom = mobile && el.scrollTop + el.clientHeight >= el.scrollHeight - 40
          term.write(mobile ? filterAltScreen(new Uint8Array(ev.data)) : new Uint8Array(ev.data))
          if (atBottom) requestAnimationFrame(() => { el.scrollTop = el.scrollHeight })
        }
      }
      ws.onclose = () => { if (!closed) setStatus('closed') }
      ws.onerror = () => { if (!closed) setStatus('error') }
    }
    requestAnimationFrame(() => { fit.fit(); connect(); if (mobile) setTimeout(() => { el.scrollTop = el.scrollHeight }, 300) })

    const dataSub = term.onData(send)
    const ro = new ResizeObserver(() => {
      try {
        fit.fit()
        const d = fit.proposeDimensions()
        if (d) {
          const rows = mobile ? Math.max(d.rows, 120) : d.rows
          if (mobile && (term.rows !== rows || term.cols !== d.cols)) term.resize(d.cols, rows)
          if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'resize', cols: d.cols, rows }))
        }
      } catch {}
    })
    ro.observe(el)
    const focusSub = term.onFocus?.(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'focus', focus: true })))
    const blurSub = term.onBlur?.(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'focus', focus: false })))

    // xterm's own touchmove handler is not scrolling reliably on iOS-style
    // touch streams. Capture the gesture before it and drive the viewport
    // directly; a small threshold preserves taps and long-press selection.
    let touchY = null
    const touchStart = e => { touchY = e.touches[0]?.clientY ?? null }
    const touchMove = e => {
      const y = e.touches[0]?.clientY
      const viewport = mobile ? el : el.querySelector('.xterm-viewport')
      if (touchY === null || y === undefined || !viewport) return
      const delta = touchY - y
      if (Math.abs(delta) < 2) return
      viewport.scrollTop += delta
      touchY = y
      if (e.cancelable) e.preventDefault()
      e.stopPropagation()
    }
    el.addEventListener('touchstart', touchStart, { capture: true, passive: true })
    el.addEventListener('touchmove', touchMove, { capture: true, passive: false })

    const onCommand = (e) => {
      if (!focusedRef.current) return
      if (e.detail === 'terminal.copy') {
        const selection = term.getSelection()
        if (selection) navigator.clipboard?.writeText(selection).catch(() => {})
      } else if (e.detail === 'terminal.paste') {
        pasteClipboard()
      } else if (e.detail === 'terminal.search') {
        setSearchOpen(true)
        requestAnimationFrame(() => searchRef.current?.focus())
      }
    }
    window.addEventListener('hcw-terminal', onCommand)

    return () => {
      closed = true
      dataSub.dispose(); focusSub?.dispose?.(); blurSub?.dispose?.(); ro.disconnect()
      window.removeEventListener('hcw-terminal', onCommand)
      el.removeEventListener('touchstart', touchStart, true)
      el.removeEventListener('touchmove', touchMove, true)
      if (ws) { try { ws.send(JSON.stringify({ type: 'detach' })); ws.close() } catch {} }
      term.dispose()
    }
  }, [t.address])

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, position: 'relative', overflow: 'hidden' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', borderBottom: '1px solid var(--line)', background: 'var(--chrome)', height: 34, minHeight: 34 }}>
        <ProgramIcon app={t.status?.app || t.agent} color="var(--mute)" />
        <span style={{ fontWeight: 500, fontSize: 12.5 }}>{t.title || tabName || t.name || t.address}</span>
        {!mobile && <span style={{ fontSize: 11.5, color: 'var(--dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} className="mono">{t.cwd}</span>}
        {mobile && paneCount > 1 && <button onClick={onCyclePane} title="Next pane" style={{ background: 'var(--raised)', border: 'none', color: 'var(--mute)', borderRadius: 6, padding: '3px 7px', fontSize: 11 }}>{paneIndex}/{paneCount}</button>}
        {uploadStatus && <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--mute)' }}>{uploadStatus}</span>}
        <input ref={fileRef} type="file" multiple hidden onChange={e => { uploadFiles(e.target.files); e.target.value = '' }} />
        <button onClick={() => fileRef.current?.click()} title="Upload images or files" style={{ marginLeft: uploadStatus ? 0 : 'auto', background: 'none', border: 'none', color: 'var(--dim)', padding: 4 }}><PaperclipIcon /></button>
        {status !== 'live' && <span style={{ fontSize: 11, color: status === 'error' ? 'var(--danger)' : 'var(--dim)' }}>{status}</span>}
      </header>
      {searchOpen && <div style={{ position: 'absolute', top: 40, right: 12, zIndex: 5, display: 'flex', gap: 5, padding: 6, background: 'var(--popover)', border: '1px solid var(--line)', borderRadius: 8 }}>
        <input ref={searchRef} placeholder="Find…" style={{ width: 180, background: 'var(--bg)', border: 'none', color: 'var(--fg)', fontSize: 12, outline: 'none' }}
          onChange={e => searchAddonRef.current?.findNext(e.target.value, { incremental: true })}
          onKeyDown={e => { if (e.key === 'Escape') { setSearchOpen(false); termRef.current?.focus() } if (e.key === 'Enter') searchAddonRef.current?.findNext(e.currentTarget.value) }} />
        <button onClick={() => { setSearchOpen(false); termRef.current?.focus() }} style={{ background: 'none', border: 'none', color: 'var(--dim)' }}>×</button>
      </div>}
      <div ref={containerRef} className={mobile ? 'terminal-scroll mobile-terminal-scroll' : 'terminal-scroll'} style={{ flex: 1, padding: 0, minHeight: 0, minWidth: 0, overflow: mobile ? 'hidden auto' : 'hidden' }}
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); uploadFiles(e.dataTransfer.files) }}
        onPaste={e => { if (e.clipboardData.files.length) { e.preventDefault(); uploadFiles(e.clipboardData.files) } }} />
      {dragging && <div style={{ position: 'absolute', inset: 38, zIndex: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed var(--accent)', borderRadius: 10, background: 'rgba(23,25,29,.9)', color: 'var(--accent)', pointerEvents: 'none' }}>Drop images or files to add their paths</div>}
      {mobile && <MobileInputBar send={data => { if (wsRef.current?.readyState === 1) wsRef.current.send(new TextEncoder().encode(data)) }} />}
    </div>
  )
}

function MobileInputBar({ send }) {
  const [text, setText] = useState('')
  const submit = () => { if (text) { send(text + '\r'); setText('') } }
  const keys = [['Esc', '\x1b'], ['Tab', '\t'], ['↑', '\x1b[A'], ['↓', '\x1b[B'], ['Ctrl-C', '\x03']]
  return <div style={{ display: 'flex', gap: 5, alignItems: 'center', padding: '6px 6px calc(6px + env(safe-area-inset-bottom))', borderTop: '1px solid var(--line)', background: 'var(--chrome)', minHeight: 44 }}>
    {keys.map(([label, seq]) => <button key={label} onClick={() => send(seq)} style={mobileKey}>{label}</button>)}
    <form style={{ flex: 1, display: 'flex', gap: 5, minWidth: 0 }} onSubmit={e => { e.preventDefault(); submit() }}>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Command…" enterKeyHint="send" autoCapitalize="none" autoCorrect="off" spellCheck={false}
        style={{ flex: 1, minWidth: 0, height: 32, background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 7, color: 'var(--fg)', padding: '0 8px', fontSize: 13, outline: 'none' }} />
      <button type="submit" style={{ ...mobileKey, color: 'var(--fg)', padding: '0 10px' }}>Send</button>
    </form>
  </div>
}

const mobileKey = { height: 32, padding: '0 7px', flexShrink: 0, background: 'var(--raised)', border: 'none', borderRadius: 6, color: 'var(--mute)', fontSize: 11 }

function PaperclipIcon() {
  return <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="m21.4 11.6-8.9 8.9a6 6 0 0 1-8.5-8.5l9.5-9.5a4 4 0 0 1 5.7 5.7l-9.5 9.5a2 2 0 1 1-2.8-2.8l8.8-8.8" /></svg>
}

function bytesToLatin1(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 4096) out += String.fromCharCode(...bytes.subarray(i, i + 4096))
  return out
}
function latin1ToBytes(text) {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i)
  return out
}

// Same path quoting as herdr-app/src/terminal/drag_paths.rs: paths are typed
// as shell words with a trailing space, never Enter.
function quotePaths(paths) {
  const quote = p => /^[\w/._\-+=:@%~,]+$/.test(p) ? p : `'${p.replaceAll("'", "'\\''")}'`
  return paths.filter(p => p && !/[\x00-\x1f]/.test(p)).map(quote).join(' ') + (paths.length ? ' ' : '')
}
