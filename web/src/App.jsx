import React, { useEffect, useState, useCallback, useMemo } from 'react'
import TerminalView from './TerminalView.jsx'
import Sidebar from './Sidebar.jsx'
import ContextMenu from './ContextMenu.jsx'
import { buildSpaces, displayTitle } from './spaces.js'

export default function App() {
  const [terminals, setTerminals] = useState([])
  const [selectedSpace, setSelectedSpace] = useState(null)
  const [selectedTab, setSelectedTab] = useState(null)
  const [connected, setConnected] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [menu, setMenu] = useState(null) // {x,y,items}

  const spaces = useMemo(() => buildSpaces(terminals), [terminals])

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/terminals')
      const d = await r.json()
      setTerminals(d.terminals || [])
      setConnected(true)
    } catch { setConnected(false) }
  }, [])

  useEffect(() => { refresh() }, [refresh])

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

  // current space: prefer selection, else first with live terminals, else first
  const currentSpace = useMemo(() => {
    if (selectedSpace) {
      const s = spaces.find(sp => sp.key === selectedSpace)
      if (s) return s
    }
    return spaces.find(sp => sp.terminals.some(t => t.state === 'live')) || spaces[0] || null
  }, [spaces, selectedSpace])

  // current tab within the space
  const currentTab = useMemo(() => {
    if (!currentSpace) return null
    if (selectedTab) {
      const tb = currentSpace.tabs.find(t => t.key === selectedTab)
      if (tb) return tb
    }
    return currentSpace.tabs.find(tb => tb.terminals.some(t => t.state === 'live')) || currentSpace.tabs[0] || null
  }, [currentSpace, selectedTab])

  // a tab shows its first (or focused) terminal; later: split panes
  const activeTerminal = currentTab?.terminals.find(t => t.state === 'live') || currentTab?.terminals[0] || null

  const selectSpace = (key) => { setSelectedSpace(key); setSelectedTab(null) }

  const launch = async (line, name) => {
    setShowNew(false)
    try {
      const r = await fetch('/api/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ line, name: name || undefined, cwd: currentSpace?.terminals[0]?.cwd }),
      })
      await refresh()
    } catch (e) { console.error(e) }
  }

  const kill = async (addr) => {
    await fetch(`/api/kill?terminal=${encodeURIComponent(addr)}`, { method: 'POST' })
    refresh()
  }

  const setLabels = async (addr, labels) => {
    await fetch('/api/label', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ terminal: addr, labels }),
    })
    refresh()
  }

  const newId = (p) => p + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

  // ---- space operations ----
  const renameSpace = async (space) => {
    const name = prompt('Rename space', space.name)
    if (!name || name === space.name) return
    // rewrite the `where` display label on every terminal in the space
    await Promise.all(space.terminals.map(t => {
      const tab = (t.labels?.where || '').split(' / ')[1] || t.title || ''
      return setLabels(t.address, { where: tab ? `${name} / ${tab}` : name })
    }))
  }

  const closeSpace = async (space) => {
    if (!confirm(`Close space "${space.name}" and kill its ${space.terminals.length} terminals?`)) return
    await Promise.all(space.terminals.map(t => kill(t.address)))
  }

  // ---- tab operations ----
  const renameTab = async (space, tab) => {
    const name = prompt('Rename tab', tab.name)
    if (!name || name === tab.name) return
    await Promise.all(tab.terminals.map(t => setLabels(t.address, { where: `${space.name} / ${name}` })))
  }

  const newTabInSpace = async (space) => {
    const name = prompt('New tab name', `${space.tabs.length + 1}`)
    if (!name) return
    const r = await fetch('/api/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ line: '', cwd: space.terminals[0]?.cwd }),
    })
    const d = await r.json()
    const addr = d.address || d.terminal?.address
    if (addr) {
      await setLabels(addr, {
        where: `${space.name} / ${name}`,
        'herdr.space': space.key,
        'herdr.tab': newId('tb'),
      })
    }
    refresh()
  }

  const newSpace = async () => {
    const name = prompt('New space name', 'Space')
    if (!name) return
    const r = await fetch('/api/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ line: '' }),
    })
    const d = await r.json()
    const addr = d.address || d.terminal?.address
    if (addr) {
      const sk = newId('spc')
      await setLabels(addr, { where: `${name} / 1`, 'herdr.space': sk, 'herdr.tab': newId('tb') })
      setSelectedSpace(sk); setSelectedTab(null)
    }
    refresh()
  }

  const closeTab = async (space, tab) => {
    if (!confirm(`Close tab "${tab.name}" and kill its terminals?`)) return
    await Promise.all(tab.terminals.map(t => kill(t.address)))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* top tab strip, like the Herdr titlebar tabs */}
      <TabStrip
        space={currentSpace}
        currentTab={currentTab}
        onSelectTab={setSelectedTab}
        onNew={() => setShowNew(true)}
        onTabMenu={(e, tb) => {
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY, items: [
            { label: 'Rename tab', onClick: () => renameTab(currentSpace, tb) },
            { label: 'New tab', onClick: () => newTabInSpace(currentSpace) },
            '-',
            { label: 'Close tab', danger: true, onClick: () => closeTab(currentSpace, tb) },
          ]})
        }}
      />
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <Sidebar
          spaces={spaces}
          currentSpace={currentSpace}
          onSelectSpace={selectSpace}
          onNew={() => setShowNew(true)}
          onKill={kill}
          connected={connected}
          onSpaceMenu={(e, sp) => {
            e.preventDefault()
            setMenu({ x: e.clientX, y: e.clientY, items: [
              { label: 'New space', onClick: newSpace },
              { label: 'New tab', onClick: () => newTabInSpace(sp) },
              '-',
              { label: 'Rename space', onClick: () => renameSpace(sp) },
              { label: 'Close space', danger: true, onClick: () => closeSpace(sp) },
            ]})
          }}
          onNewSpace={newSpace}
        />
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {activeTerminal ? (
            <TerminalView key={activeTerminal.address} terminal={activeTerminal} tabName={currentTab?.name} />
          ) : (
            <EmptyState onNew={() => setShowNew(true)} connected={connected} />
          )}
        </main>
      </div>
      {showNew && <NewTerminalModal onLaunch={launch} onClose={() => setShowNew(false)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  )
}

function TabStrip({ space, currentTab, onSelectTab, onNew, onTabMenu }) {
  if (!space) return <div style={{ height: 40, background: 'var(--card)', borderBottom: '1px solid var(--line)' }} />
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 2, height: 40, padding: '0 8px',
      background: 'var(--card)', borderBottom: '1px solid var(--line)', overflowX: 'auto',
    }}>
      {space.tabs.map(tb => {
        const active = currentTab && tb.key === currentTab.key
        const t = tb.terminals[0]
        return (
          <button key={tb.key} onClick={() => onSelectTab(tb.key)} onContextMenu={(e) => onTabMenu(e, tb)}
            style={{
              display: 'flex', alignItems: 'center', gap: 7, padding: '5px 12px',
              borderRadius: 7, border: 'none', fontSize: 13, whiteSpace: 'nowrap',
              background: active ? 'var(--raised)' : 'transparent',
              color: active ? 'var(--fg)' : 'var(--mute)',
            }}>
            <TabIcon app={t?.status?.app || t?.agent} />
            {tb.title || tb.name}
          </button>
        )
      })}
      <button onClick={onNew} style={{ background: 'none', border: 'none', color: 'var(--mute)', fontSize: 17, padding: '4px 8px' }}>+</button>
    </div>
  )
}

function TabIcon({ app }) {
  const color = appColor(app)
  return <span style={{ width: 7, height: 7, borderRadius: 2, background: color, flexShrink: 0 }} />
}

export function appColor(app) {
  switch ((app || '').toLowerCase()) {
    case 'pi': return '#b4befe'
    case 'claude': return '#e8912a'
    case 'codex': return '#a6e3a1'
    case 'hermes': return '#cba6f7'
    default: return '#5d6168'
  }
}

function EmptyState({ onNew, connected }) {
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <div style={{ color: 'var(--mute)', fontSize: 15 }}>
        {connected ? 'No terminal in this tab' : 'Connecting to herdr-core…'}
      </div>
      <button onClick={onNew} style={primaryBtn}>New terminal</button>
    </div>
  )
}

const primaryBtn = { background: 'var(--fg)', color: 'var(--bg)', border: 'none', borderRadius: 999, padding: '8px 18px', fontWeight: 500, fontSize: 14 }

import { useRef } from 'react'
function NewTerminalModal({ onLaunch, onClose }) {
  const [line, setLine] = useState('')
  const [name, setName] = useState('')
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])
  const presets = [
    { label: 'Shell', line: '' }, { label: 'pi', line: 'pi' },
    { label: 'claude', line: 'claude' }, { label: 'codex', line: 'codex' }, { label: 'htop', line: 'htop' },
  ]
  return (
    <div style={overlay} onClick={onClose}>
      <div style={modal} onClick={e => e.stopPropagation()}>
        <h3 style={{ marginBottom: 16, fontWeight: 600 }}>New terminal</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {presets.map(p => (
            <button key={p.label} onClick={() => onLaunch(p.line, p.label === 'Shell' ? '' : p.label)} style={presetBtn}>{p.label}</button>
          ))}
        </div>
        <form onSubmit={e => { e.preventDefault(); onLaunch(line, name) }}>
          <input ref={inputRef} className="mono" placeholder="Command (e.g. fish, npm run dev)"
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
