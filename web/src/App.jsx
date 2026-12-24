import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import TerminalView from './TerminalView.jsx'
import Sidebar from './Sidebar.jsx'
import ContextMenu from './ContextMenu.jsx'
import CommandPalette from './CommandPalette.jsx'
import NewMenu from './NewMenu.jsx'
import Dialog from './Dialog.jsx'
import { buildSpaces, agentState, agentApp, displayTitle } from './spaces.js'
import { ProgramIcon, StatusMark } from './Icons.jsx'
import { useMedia } from './useMedia.js'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'

const newId = (p) => p + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

export default function App() {
  const [terminals, setTerminals] = useState([])
  const [selectedSpace, setSelectedSpace] = useState(() => localStorage.getItem('hcw.space'))
  const [selectedTab, setSelectedTab] = useState(() => localStorage.getItem('hcw.tab'))
  const [selectedPane, setSelectedPane] = useState(null)
  const [connected, setConnected] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [newMenuAnchor, setNewMenuAnchor] = useState(null)
  const [dialog, setDialog] = useState(null)
  const mobile = useMedia('(max-width: 820px)')
  const [mobileDrawer, setMobileDrawer] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [palette, setPalette] = useState(null) // commands | places
  const [menu, setMenu] = useState(null)
  const [sidebar, setSidebar] = useState(() => localStorage.getItem('hcw.sidebar') !== '0')
  const [zoomedPane, setZoomedPane] = useState(null)
  const [uiZoom, setUiZoom] = useState(() => Number(localStorage.getItem('hcw.zoom')) || 1)
  const [tabOrders, setTabOrders] = useState(() => { try { return JSON.parse(localStorage.getItem('hcw.tabOrders') || '{}') } catch { return {} } })
  const [paneDirections, setPaneDirections] = useState(() => { try { return JSON.parse(localStorage.getItem('hcw.paneDirections') || '{}') } catch { return {} } })
  const actions = useRef({})
  const looked = useRef(new Map())
  const [looking, setLooking] = useState(() => !document.hidden && document.hasFocus())

  const spaces = useMemo(() => buildSpaces(terminals).map(sp => {
    const order = tabOrders[sp.key]
    if (!order?.length) return sp
    return { ...sp, tabs: [...sp.tabs].sort((a, b) => {
      const ai = order.indexOf(a.key), bi = order.indexOf(b.key)
      return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
    }) }
  }), [terminals, tabOrders])
  const currentSpace = useMemo(() =>
    spaces.find(s => s.key === selectedSpace) || spaces.find(s => s.terminals.some(t => t.state === 'live')) || spaces[0] || null,
  [spaces, selectedSpace])
  const currentTab = useMemo(() => {
    if (!currentSpace) return null
    return currentSpace.tabs.find(t => t.key === selectedTab) || currentSpace.tabs.find(t => t.terminals.some(x => x.state === 'live')) || currentSpace.tabs[0] || null
  }, [currentSpace, selectedTab])
  const panes = useMemo(() => currentTab?.terminals || [], [currentTab])
  const activePane = panes.find(t => t.address === selectedPane) || panes.find(t => t.state === 'live') || panes[0] || null

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/terminals', { signal: AbortSignal.timeout(8000) })
      const d = await r.json()
      setTerminals(d.terminals || [])
      setConnected(true)
    } catch { setConnected(false) }
  }, [])

  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    let ws, retry, closed = false, lastMsg = Date.now()
    const connect = () => {
      clearTimeout(retry)
      if (ws && ws.readyState <= 1) { try { ws.close() } catch {} }
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const sock = new WebSocket(`${proto}://${location.host}/ws/events`)
      ws = sock
      // herdr-core emits heartbeats every 15s on events.subscribe
      sock.onmessage = () => { lastMsg = Date.now(); refresh() }
      sock.onclose = () => { if (!closed && ws === sock) retry = setTimeout(connect, 2000) }
      sock.onerror = () => { try { sock.close() } catch {} }
    }
    connect()
    const check = () => {
      if (closed || document.visibilityState !== 'visible') return
      if (ws.readyState !== 1 || Date.now() - lastMsg > 45000) connect()
      refresh()
    }
    const timer = setInterval(check, 20000)
    const onVis = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pageshow', check)
    window.addEventListener('online', check)
    return () => {
      closed = true; clearTimeout(retry); clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('online', check)
      ws?.close()
    }
  }, [refresh])

  useEffect(() => { if (currentSpace) { setSelectedSpace(currentSpace.key); localStorage.setItem('hcw.space', currentSpace.key) } }, [currentSpace?.key])
  useEffect(() => { if (currentTab) { setSelectedTab(currentTab.key); localStorage.setItem('hcw.tab', currentTab.key) } }, [currentTab?.key])
  useEffect(() => { if (activePane) setSelectedPane(activePane.address) }, [activePane?.address])
  useEffect(() => { localStorage.setItem('hcw.sidebar', sidebar ? '1' : '0') }, [sidebar])
  useEffect(() => { localStorage.setItem('hcw.zoom', String(uiZoom)) }, [uiZoom])
  useEffect(() => { localStorage.setItem('hcw.tabOrders', JSON.stringify(tabOrders)) }, [tabOrders])
  useEffect(() => { localStorage.setItem('hcw.paneDirections', JSON.stringify(paneDirections)) }, [paneDirections])

  const api = async (path, body) => {
    const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method: 'POST' })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || `request failed: ${r.status}`)
    return d
  }
  const setLabels = (addr, labels) => api('/api/label', { terminal: addr, labels })
  // Structure is shared with the desktop app through its versioned document.
  // Retry optimistic writes if the desktop app publishes a version meanwhile.
  const updateShared = async (mutate) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const r = await fetch('/api/document')
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || `document read failed: ${r.status}`)
      const value = d.value || { spaces: [] }
      value.spaces ||= []
      mutate(value)
      try { return await api('/api/document', { version: d.version, value }) } catch (e) {
        if (attempt === 4) throw e
        await new Promise(r => setTimeout(r, 60))
      }
    }
  }
  const sharedTab = (id, terminal, name = '') => ({
    id, name,
    root: { id, type: 'row', children: [{ id: `web:${terminal}`, type: 'block', content: { terminal }, size: { weight: 1 } }] },
  })
  const kill = async (addr) => { await api(`/api/kill?terminal=${encodeURIComponent(addr)}`); refresh() }

  const selectTerminal = useCallback((addr) => {
    for (const sp of spaces) for (const tb of sp.tabs) {
      if (tb.terminals.some(t => t.address === addr)) {
        setSelectedSpace(sp.key); setSelectedTab(tb.key); setSelectedPane(addr); setZoomedPane(null)
        return
      }
    }
  }, [spaces])

  const createTerminal = useCallback(async ({ line = '', argv, name = '', space = currentSpace, tab = currentTab, newTab = true, tabName = '' }) => {
    const d = await api('/api/run', { line, argv, name: name || undefined, cwd: space?.terminals[0]?.cwd || tab?.terminals[0]?.cwd })
    const addr = d.address || d.terminal?.address
    if (addr && space) {
      const targetTab = newTab ? newId('tb') : tab?.key
      const targetName = newTab ? (tabName || String(space.tabs.length + 1)) : tab.name
      await setLabels(addr, { where: `${space.name} / ${targetName}`, 'herdr.space': space.key, 'herdr.tab': targetTab, 'herdr.seen': '0' })
      await updateShared(doc => {
        let sp = doc.spaces.find(s => s.id === space.key)
        if (!sp) { sp = { id: space.key, name: space.name, folder: space.terminals[0]?.cwd || '/Users/garryliu', tabs: [] }; doc.spaces.push(sp) }
        sp.name = space.name
        let tb = sp.tabs.find(t => t.id === targetTab)
        const sharedName = /^\d+$/.test(targetName) ? '' : targetName
        if (!tb) { tb = sharedTab(targetTab, addr, sharedName); sp.tabs.push(tb); return }
        tb.name = sharedName
        tb.root ||= { id: targetTab, type: 'row', children: [] }
        tb.root.children ||= []
        if (!JSON.stringify(tb.root).includes(`"terminal":"${addr}"`)) {
          tb.root.children.push({ id: `web:${addr}`, type: 'block', content: { terminal: addr }, size: { weight: 1 } })
        }
      })
      setSelectedSpace(space.key); setSelectedTab(targetTab); setSelectedPane(addr); setZoomedPane(null)
    }
    await refresh()
    return addr
  }, [currentSpace, currentTab, refresh])

  const newSpace = useCallback(async () => {
    setDialog({ title: 'New space', initialValue: 'Space', confirmLabel: 'Create', onSubmit: async (name) => {
      setDialog(null)
      const d = await api('/api/run', { line: '' })
      const addr = d.address || d.terminal?.address
      if (addr) {
        const sk = newId('spc'), tk = newId('tb')
        await setLabels(addr, { where: `${name} / 1`, 'herdr.space': sk, 'herdr.tab': tk, 'herdr.seen': '0' })
        await updateShared(doc => {
          let sp = doc.spaces.find(s => s.id === sk)
          if (!sp) { sp = { id: sk, name, folder: '/Users/garryliu', tabs: [sharedTab(tk, addr)] }; doc.spaces.push(sp) }
          sp.name = name
        })
        setSelectedSpace(sk); setSelectedTab(tk); setSelectedPane(addr)
      }
      refresh()
    } })
  }, [refresh])

  const renameSpace = (space) => {
    setDialog({ title: 'Rename space', initialValue: space.name, confirmLabel: 'Rename', onSubmit: async (name) => {
      if (!name || name === space.name) { setDialog(null); return }
      setDialog(null)
      await Promise.all(space.terminals.map(t => {
        const tab = (t.labels?.where || '').split(' / ')[1] || t.title || ''
        return setLabels(t.address, { where: tab ? `${name} / ${tab}` : name })
      }))
      await updateShared(doc => { const sp = doc.spaces.find(s => s.id === space.key); if (sp) sp.name = name })
      refresh()
    } })
  }
  const closeSpace = (space) => {
    setDialog({ title: `Close “${space.name}”?`, message: `This kills the space's ${space.terminals.length} terminals.`, initialValue: null, confirmLabel: 'Close space', danger: true, onSubmit: async () => {
      setDialog(null)
      await Promise.all(space.terminals.map(t => kill(t.address)))
      await updateShared(doc => { doc.spaces = doc.spaces.filter(s => s.id !== space.key) })
    } })
  }
  const renameTab = (space, tab) => {
    setDialog({ title: 'Rename tab', initialValue: tab.name, confirmLabel: 'Rename', onSubmit: async (name) => {
      setDialog(null)
      if (!name || name === tab.name) return
      await Promise.all(tab.terminals.map(t => setLabels(t.address, { where: `${space.name} / ${name}` })))
      await updateShared(doc => {
        const sp = doc.spaces.find(s => s.id === space.key)
        const tb = sp?.tabs.find(t => t.id === tab.key)
        if (tb) tb.name = name
      })
      refresh()
    } })
  }
  const closeTab = (space, tab) => {
    if (!tab) return
    setDialog({ title: `Close “${tab.name}”?`, message: `This kills the tab's ${tab.terminals.length} terminals.`, initialValue: null, confirmLabel: 'Close tab', danger: true, onSubmit: async () => {
      setDialog(null)
      await Promise.all(tab.terminals.map(t => kill(t.address)))
      await updateShared(doc => { for (const sp of doc.spaces) sp.tabs = sp.tabs.filter(t => t.id !== tab.key) })
    } })
  }
  const reorderTab = (space, fromKey, toKey, side = 'left') => {
    if (!space || fromKey === toKey) return
    const keys = space.tabs.map(t => t.key)
    const from = keys.indexOf(fromKey)
    if (from < 0 || !keys.includes(toKey)) return
    const [moving] = keys.splice(from, 1)
    const to = keys.indexOf(toKey) + (side === 'right' ? 1 : 0)
    keys.splice(to, 0, moving)
    setTabOrders(all => ({ ...all, [space.key]: keys }))
    updateShared(doc => {
      const sp = doc.spaces.find(s => s.id === space.key)
      if (sp) sp.tabs.sort((a, b) => keys.indexOf(a.id) - keys.indexOf(b.id))
    }).catch(console.error)
  }
  const moveTabBy = (space, tab, d) => {
    if (!space || !tab) return
    const keys = space.tabs.map(t => t.key)
    const i = keys.indexOf(tab.key)
    const j = (i + d + keys.length) % keys.length
    reorderTab(space, keys[i], keys[j])
  }
  const moveTabToSpace = async (tab, target) => {
    if (!tab || !target || target.tabs.some(t => t.key === tab.key)) return
    await Promise.all(tab.terminals.map(t => setLabels(t.address, {
      where: `${target.name} / ${tab.name}`, 'herdr.space': target.key, 'herdr.tab': tab.key,
    })))
    await updateShared(doc => {
      let moved
      for (const sp of doc.spaces) {
        const i = sp.tabs.findIndex(t => t.id === tab.key)
        if (i >= 0) moved = sp.tabs.splice(i, 1)[0]
      }
      if (moved) {
        let sp = doc.spaces.find(s => s.id === target.key)
        if (!sp) { sp = { id: target.key, name: target.name, folder: target.terminals[0]?.cwd || '/Users/garryliu', tabs: [] }; doc.spaces.push(sp) }
        sp.tabs.push(moved)
      }
    })
    setSelectedSpace(target.key); setSelectedTab(tab.key)
    refresh()
  }
  const findTab = (key) => {
    for (const sp of spaces) { const tb = sp.tabs.find(t => t.key === key); if (tb) return { space: sp, tab: tb } }
    return null
  }
  const cycleTab = (d) => {
    if (!currentSpace?.tabs.length) return
    const i = currentSpace.tabs.findIndex(t => t.key === currentTab?.key)
    setSelectedTab(currentSpace.tabs[(i + d + currentSpace.tabs.length) % currentSpace.tabs.length].key)
    setSelectedPane(null); setZoomedPane(null)
  }
  const cycleSpace = (d) => {
    if (!spaces.length) return
    const i = spaces.findIndex(s => s.key === currentSpace?.key)
    setSelectedSpace(spaces[(i + d + spaces.length) % spaces.length].key)
    setSelectedTab(null); setSelectedPane(null); setZoomedPane(null)
  }
  const cycleAgent = (d) => {
    const agents = spaces.flatMap(s => s.terminals).filter(t => t.state === 'live' && agentApp(t))
    if (!agents.length) return
    const i = agents.findIndex(t => t.address === activePane?.address)
    selectTerminal(agents[(i + d + agents.length) % agents.length].address)
  }
  const terminalEvent = (action) => window.dispatchEvent(new CustomEvent('hcw-terminal', { detail: action }))

  const run = useCallback((name) => {
    switch (name) {
      case 'app.palette': setPalette(v => v === 'commands' ? null : 'commands'); break
      case 'app.picker': setPalette(v => v === 'places' ? null : 'places'); break
      case 'tab.new': case 'terminal.open': createTerminal({ newTab: true }); break
      case 'tab.close': closeTab(currentSpace, currentTab); break
      case 'tab.rename': currentSpace && currentTab && renameTab(currentSpace, currentTab); break
      case 'tab.next': cycleTab(1); break
      case 'tab.prev': cycleTab(-1); break
      case 'space.new': newSpace(); break
      case 'space.rename': currentSpace && renameSpace(currentSpace); break
      case 'space.close': currentSpace && closeSpace(currentSpace); break
      case 'space.next': cycleSpace(1); break
      case 'space.prev': cycleSpace(-1); break
      case 'agent.next': cycleAgent(1); break
      case 'agent.prev': cycleAgent(-1); break
      case 'pane.split:right': case 'pane.split:down': {
        if (currentTab) setPaneDirections(all => ({ ...all, [currentTab.key]: name.endsWith('down') ? 'vertical' : 'horizontal' }))
        createTerminal({ newTab: false })
        break
      }
      case 'pane.close': activePane && kill(activePane.address); break
      case 'pane.zoom': setZoomedPane(z => z ? null : activePane?.address); break
      case 'pane.go:left': case 'pane.go:up': case 'pane.go:right': case 'pane.go:down': {
        const d = name.endsWith('left') || name.endsWith('up') ? -1 : 1
        const i = panes.findIndex(t => t.address === activePane?.address)
        if (panes.length) setSelectedPane(panes[(i + d + panes.length) % panes.length].address)
        break
      }
      case 'layout.toggle:sidebar': setSidebar(v => !v); break
      case 'terminal.search': case 'terminal.copy': case 'terminal.paste': terminalEvent(name); break
      case 'app.help': setShowHelp(true); break
      case 'app.zoom_in': setUiZoom(z => clamp(z + .1, .7, 1.6)); break
      case 'app.zoom_out': setUiZoom(z => clamp(z - .1, .7, 1.6)); break
      case 'app.zoom_reset': setUiZoom(1); break
      default:
        if (name.startsWith('tab.select:')) {
          const t = currentSpace?.tabs[Number(name.split(':')[1]) - 1]; if (t) setSelectedTab(t.key)
        } else if (name.startsWith('space.select:')) {
          const s = spaces[Number(name.split(':')[1]) - 1]; if (s) setSelectedSpace(s.key)
        }
    }
  }, [createTerminal, currentSpace, currentTab, activePane, panes, spaces, selectTerminal, newSpace, refresh])

  actions.current = { run, modal: Boolean(palette || showNew || newMenuAnchor || showHelp || menu || dialog) }
  useEffect(() => {
    const onKey = (e) => {
      const action = shortcutFor(e)
      if (!action) return
      if (actions.current.modal && action !== 'app.palette') return
      e.preventDefault(); e.stopPropagation()
      actions.current.run(action)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const places = spaces.flatMap(sp => [
    { id: `space:${sp.key}`, name: `space ${sp.name}`, title: sp.name, group: 'Spaces', words: 'space workspace', action: () => { setSelectedSpace(sp.key); setSelectedTab(null) } },
    ...sp.tabs.map(tb => ({ id: `tab:${tb.key}`, name: `tab ${sp.name} ${tb.title}`, title: `${sp.name} / ${tb.title || tb.name}`, group: 'Tabs', words: 'tab terminal', action: () => { setSelectedSpace(sp.key); setSelectedTab(tb.key) } })),
  ])

  const tabPanes = zoomedPane && panes.some(t => t.address === zoomedPane) ? panes.filter(t => t.address === zoomedPane) : panes
  // Phone terminals show one pane at a time; the header's pane counter cycles.
  const shownPanes = mobile && activePane ? [activePane] : tabPanes

  useEffect(() => {
    const change = () => {
      const active = !document.hidden && document.hasFocus()
      setLooking(active)
      if (!active) looked.current.clear()
    }
    window.addEventListener('focus', change); window.addEventListener('blur', change)
    document.addEventListener('visibilitychange', change)
    return () => { window.removeEventListener('focus', change); window.removeEventListener('blur', change); document.removeEventListener('visibilitychange', change) }
  }, [])

  // Shared read receipts (docs/labels.md in herdr-app): only terminals actually
  // visible in a focused window, once per turn, and only ever raising the turn.
  useEffect(() => {
    if (!looking) return
    const visible = new Set(shownPanes.map(t => t.address))
    for (const addr of looked.current.keys()) if (!visible.has(addr)) looked.current.delete(addr)
    for (const t of shownPanes) {
      if (t.state !== 'live' || !agentApp(t)) continue
      const turn = Number(t.turn || 0)
      const seen = t.labels?.['herdr.seen'] === undefined ? null : Number(t.labels['herdr.seen'])
      if (looked.current.get(t.address) === turn || (seen !== null && seen >= turn)) continue
      looked.current.set(t.address, turn)
      setLabels(t.address, { 'herdr.seen': String(turn) }).catch(() => looked.current.delete(t.address))
    }
  }, [shownPanes, looking])

  const paneView = (t) => (
    <div onMouseDownCapture={() => setSelectedPane(t.address)} style={{
      width: '100%', height: '100%', minWidth: 0, minHeight: 0, display: 'flex', background: 'var(--bg)', overflow: 'hidden',
      outline: shownPanes.length > 1 && t.address === activePane?.address ? '1px solid var(--accent)' : 'none', outlineOffset: -1,
    }}>
      <TerminalView terminal={t} tabName={currentTab?.title || currentTab?.name} focused={t.address === activePane?.address}
        mobile={mobile} paneIndex={panes.findIndex(p => p.address === t.address) + 1} paneCount={panes.length}
        onCyclePane={() => run('pane.go:right')} />
    </div>
  )

  const sidebarNode = <Sidebar spaces={spaces} currentSpace={currentSpace} selectedPane={activePane?.address}
    onSelectSpace={key => { setSelectedSpace(key); setSelectedTab(null); setZoomedPane(null); setMobileDrawer(false) }}
    onSelectTerminal={addr => { selectTerminal(addr); setMobileDrawer(false) }} onNew={() => setShowNew(true)} onKill={kill} connected={connected}
    onPalette={() => { setMobileDrawer(false); setPalette('commands') }}
    onSpaceMenu={(e, sp) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [
      { label: 'New space', onClick: newSpace }, { label: 'New tab', onClick: () => createTerminal({ space: sp, newTab: true }) }, '-',
      { label: 'Rename space', onClick: () => renameSpace(sp) }, { label: 'Close space', danger: true, onClick: () => closeSpace(sp) },
    ] }) }} onNewSpace={newSpace}
    onDropTab={(e, sp) => { const key = e.dataTransfer.getData('application/x-herdr-tab'); const found = findTab(key); if (found && found.space.key !== sp.key) moveTabToSpace(found.tab, sp) }} />

  return (
    <div style={{ display: 'flex', height: `${100 / uiZoom}dvh`, width: `${100 / uiZoom}%`, zoom: uiZoom, overflow: 'hidden' }}>
      {!mobile && sidebar && sidebarNode}
      {mobile && mobileDrawer && <div onClick={() => setMobileDrawer(false)} style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(0,0,0,.45)' }}>
        <div className="mobile-sidebar" onClick={e => e.stopPropagation()}>{sidebarNode}</div>
      </div>}
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, minHeight: 0 }}>
        <TabStrip space={currentSpace} currentTab={currentTab} onSelectTab={setSelectedTab} mobile={mobile}
          onOpenDrawer={() => setMobileDrawer(true)}
          onNew={e => { const r = e.currentTarget.getBoundingClientRect(); setNewMenuAnchor({ x: r.left, y: r.bottom + 6 }) }}
          onReorderTab={(from, to) => reorderTab(currentSpace, from, to)}
          onCloseTab={tb => closeTab(currentSpace, tb)}
          onTabMenu={(e, tb) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, items: [
            { label: 'Rename tab', onClick: () => renameTab(currentSpace, tb) },
            { label: 'New tab', onClick: () => createTerminal({ space: currentSpace, newTab: true }) },
            { label: 'Move left', onClick: () => moveTabBy(currentSpace, tb, -1) },
            { label: 'Move right', onClick: () => moveTabBy(currentSpace, tb, 1) },
            ...spaces.filter(sp => sp.key !== currentSpace?.key).map(sp => ({ label: `Move to ${sp.name}`, onClick: () => moveTabToSpace(tb, sp) })), '-',
            { label: 'Close tab', danger: true, onClick: () => closeTab(currentSpace, tb) },
          ] }) }} />
        <main style={{ flex: 1, display: 'flex', minWidth: 0, minHeight: 0, background: 'var(--line)', overflow: 'hidden' }}>
          {!shownPanes.length ? <EmptyState onNew={() => setShowNew(true)} connected={connected} />
            : shownPanes.length === 1 ? paneView(shownPanes[0]) : (
              <PanelGroup direction={paneDirections[currentTab?.key] || 'horizontal'} autoSaveId={`hcw-panes-${currentTab?.key}`} style={{ flex: 1 }}>
                {shownPanes.map((t, i) => <React.Fragment key={t.address}>
                  <Panel minSize={12}>{paneView(t)}</Panel>
                  {i < shownPanes.length - 1 && <PanelResizeHandle style={{
                    width: paneDirections[currentTab?.key] === 'vertical' ? '100%' : 4,
                    height: paneDirections[currentTab?.key] === 'vertical' ? 4 : '100%',
                    background: 'var(--line)', cursor: paneDirections[currentTab?.key] === 'vertical' ? 'row-resize' : 'col-resize',
                  }} />}
                </React.Fragment>)}
              </PanelGroup>
            )}
        </main>
      </div>
      {showNew && <NewTerminalModal onLaunch={(line, name) => { setShowNew(false); createTerminal({ line, name, newTab: true }) }} onClose={() => setShowNew(false)} />}
      {newMenuAnchor && <NewMenu anchor={newMenuAnchor} onClose={() => setNewMenuAnchor(null)} onNewSpace={() => { setNewMenuAnchor(null); newSpace() }}
        onLaunch={(argv, name) => { setNewMenuAnchor(null); createTerminal({ argv, name, newTab: true }) }} />}
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      {dialog && <Dialog {...dialog} onClose={() => setDialog(null)} />}
      {palette && <CommandPalette key={palette} mode={palette} places={places} onClose={() => setPalette(null)}
        onRun={entry => palette === 'places' ? entry.action?.() : run(entry.name)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  )
}

function shortcutFor(e) {
  let key = e.key.toLowerCase()
  if (key === ' ') key = 'space'
  if (e.shiftKey) key = ({ '}': ']', '{': '[', '?': '/', '+': '=' })[key] || key
  const combo = `${e.metaKey ? 'cmd-' : ''}${e.ctrlKey ? 'ctrl-' : ''}${e.altKey ? 'alt-' : ''}${e.shiftKey ? 'shift-' : ''}${key}`
  const inTerminal = e.target?.closest?.('.xterm')
  const map = {
    'cmd-shift-p': 'app.palette', 'cmd-p': 'app.picker',
    'cmd-t': 'tab.new', 'ctrl-t': 'tab.new', 'cmd-w': 'tab.close', 'ctrl-w': 'tab.close', 'ctrl-shift-w': 'tab.close', 'f2': 'tab.rename',
    'ctrl-tab': 'tab.next', 'ctrl-shift-tab': 'tab.prev', 'cmd-shift-]': 'tab.next', 'cmd-shift-[': 'tab.prev',
    'cmd-n': 'space.new', 'ctrl-n': 'space.new', 'ctrl-shift-n': 'space.new', 'shift-f2': 'space.rename', 'cmd-alt-]': 'space.next', 'cmd-alt-[': 'space.prev',
    'cmd-]': 'agent.next', 'cmd-[': 'agent.prev',
    'cmd-d': 'pane.split:right', 'cmd-shift-d': 'pane.split:down', 'cmd-shift-w': 'pane.close', 'cmd-shift-enter': 'pane.zoom',
    'cmd-alt-arrowleft': 'pane.go:left', 'cmd-alt-arrowright': 'pane.go:right', 'cmd-alt-arrowup': 'pane.go:up', 'cmd-alt-arrowdown': 'pane.go:down',
    'cmd-b': 'layout.toggle:sidebar', 'cmd-/': 'app.help', 'cmd-shift-/': 'app.help',
    'cmd-=': 'app.zoom_in', 'cmd--': 'app.zoom_out', 'cmd-0': 'app.zoom_reset',
  }
  for (let i = 1; i <= 9; i++) { map[`cmd-${i}`] = `tab.select:${i}`; map[`ctrl-${i}`] = `space.select:${i}` }
  if (inTerminal) Object.assign(map, { 'cmd-f': 'terminal.search', 'cmd-c': 'terminal.copy', 'cmd-v': 'terminal.paste' })
  return map[combo] || null
}

function TabStrip({ space, currentTab, onSelectTab, onNew, onTabMenu, onCloseTab, onReorderTab, mobile, onOpenDrawer }) {
  const [dropMark, setDropMark] = useState(null)
  return (
    <div onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDropMark(null) }} style={{ display: 'flex', alignItems: 'center', gap: 3, height: mobile ? 'calc(46px + env(safe-area-inset-top))' : 46, padding: mobile ? 'env(safe-area-inset-top) 6px 0' : '0 10px', background: 'var(--chrome)', borderBottom: '1px solid var(--line)', overflowX: 'auto' }}>
      {mobile && <button onClick={onOpenDrawer} aria-label="Open spaces and agents" style={{ width: 32, height: 32, flexShrink: 0, background: 'none', border: 'none', color: 'var(--mute)', fontSize: 18 }}>☰</button>}
      {space?.tabs.map(tb => {
        const active = currentTab?.key === tb.key
        const t = tb.terminals[0]
        const st = agentState(t || {})
        return <button key={tb.key} onClick={() => onSelectTab(tb.key)} onContextMenu={e => onTabMenu(e, tb)}
          draggable={!mobile}          onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-herdr-tab', tb.key) }}
          onDragEnd={() => setDropMark(null)}
          onDragOver={e => {
            if (!e.dataTransfer.types.includes('application/x-herdr-tab')) return
            e.preventDefault()
            const r = e.currentTarget.getBoundingClientRect()
            setDropMark({ key: tb.key, side: e.clientX < r.left + r.width / 2 ? 'left' : 'right' })
          }}
          onDrop={e => {
            e.preventDefault()
            const side = dropMark?.key === tb.key ? dropMark.side : 'left'
            onReorderTab(e.dataTransfer.getData('application/x-herdr-tab'), tb.key, side)
            setDropMark(null)
          }}
          style={{
          position: 'relative',
          height: 29, display: 'flex', alignItems: 'center', gap: 7, padding: '0 10px', borderRadius: 7,
          border: `1px solid ${active ? 'var(--line)' : 'transparent'}`, background: active ? 'var(--raised)' : 'transparent',
          color: active ? 'var(--fg)' : 'var(--mute)', fontSize: 12.8, whiteSpace: 'nowrap',
        }}>
          <ProgramIcon app={agentApp(t || {})} />
          <span style={{ maxWidth: mobile ? 110 : 170, overflow: 'hidden', textOverflow: 'ellipsis' }}>{tb.title || tb.name}</span>
          {['working', 'blocked', 'done'].includes(st) && <StatusMark status={st} />}
          {active && <span onClick={e => { e.stopPropagation(); onCloseTab(tb) }} style={{ color: 'var(--dim)', marginLeft: 2 }}>×</span>}
          {dropMark?.key === tb.key && <span style={{ position: 'absolute', [dropMark.side]: -3, top: 3, bottom: 3, width: 2, borderRadius: 2, background: 'var(--accent)', pointerEvents: 'none' }} />}
        </button>
      })}
      <button onClick={onNew} title="New tab" style={{ width: 26, height: 26, background: 'none', border: 'none', color: 'var(--dim)', fontSize: 17 }}>+</button>
    </div>
  )
}

function EmptyState({ onNew, connected }) {
  return <div style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, background: 'var(--bg)' }}>
    <div style={{ color: 'var(--mute)' }}>{connected ? 'No terminal in this tab' : 'Connecting to herdr-core…'}</div>
    <button onClick={onNew} style={primaryBtn}>New terminal</button>
  </div>
}

function NewTerminalModal({ onLaunch, onClose }) {
  const [line, setLine] = useState('')
  const [name, setName] = useState('')
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])
  const presets = [{ label: 'Shell', line: '' }, { label: 'pi', line: 'pi' }, { label: 'claude', line: 'claude' }, { label: 'codex', line: 'codex' }, { label: 'htop', line: 'htop' }]
  return <div style={overlay} onClick={onClose}><div style={modal} onClick={e => e.stopPropagation()}>
    <h3 style={{ marginBottom: 16, fontWeight: 600 }}>New terminal</h3>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>{presets.map(p => <button key={p.label} onClick={() => onLaunch(p.line, p.label === 'Shell' ? '' : p.label)} style={presetBtn}>{p.label}</button>)}</div>
    <form onSubmit={e => { e.preventDefault(); onLaunch(line, name) }}>
      <input ref={inputRef} className="mono" placeholder="Command (e.g. fish, npm run dev)" value={line} onChange={e => setLine(e.target.value)} style={inputStyle} />
      <input placeholder="Name (optional)" value={name} onChange={e => setName(e.target.value)} style={{ ...inputStyle, marginTop: 8 }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}><button type="button" onClick={onClose} style={ghostBtn}>Cancel</button><button type="submit" style={primaryBtn}>Launch</button></div>
    </form>
  </div></div>
}

function HelpModal({ onClose }) {
  const groups = [
    ['General', [['⌘⇧P', 'Command palette'], ['⌘P', 'Go to space or tab'], ['⌘B', 'Toggle sidebar'], ['⌘/', 'This help']]],
    ['Tabs & spaces', [['⌃T / ⌃W', 'New / close tab (web shortcuts; these take precedence over terminal editing)'], ['⌘⇧] / ⌘⇧[', 'Next / previous tab'], ['⌘N', 'New space'], ['⌘1…9', 'Select tab'], ['⌃1…9', 'Select space'], ['F2 / ⇧F2', 'Rename tab / space']]],
    ['Panes & agents', [['⌘D / ⌘⇧D', 'Split right / down'], ['⌘⇧W', 'Close pane'], ['⌘⇧↩', 'Zoom pane'], ['⌘⌥ arrows', 'Focus pane'], ['⌘] / ⌘[', 'Next / previous agent']]],
  ]
  return <div style={overlay} onClick={onClose}><div style={{ ...modal, width: 500 }} onClick={e => e.stopPropagation()}>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 18 }}><h3>Keyboard shortcuts</h3><button onClick={onClose} style={ghostBtn}>Esc</button></div>
    {groups.map(([name, rows]) => <div key={name} style={{ marginBottom: 16 }}><div style={{ color: 'var(--dim)', fontSize: 11, marginBottom: 6 }}>{name}</div>{rows.map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: 13 }}><span style={{ color: 'var(--mute)' }}>{v}</span><span className="mono" style={{ color: 'var(--fg)' }}>{k}</span></div>)}</div>)}
  </div></div>
}

const primaryBtn = { background: 'var(--fg)', color: 'var(--bg)', border: 'none', borderRadius: 999, padding: '8px 18px', fontWeight: 500, fontSize: 13 }
const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 70 }
const modal = { background: 'var(--popover)', border: '1px solid var(--line)', borderRadius: 12, padding: 24, width: 440, maxWidth: '92vw', maxHeight: '85vh', overflowY: 'auto' }
const inputStyle = { width: '100%', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 12px', color: 'var(--fg)', fontSize: 13, outline: 'none' }
const presetBtn = { background: 'var(--raised)', border: '1px solid var(--line)', color: 'var(--fg)', borderRadius: 8, padding: '6px 14px', fontSize: 13 }
const ghostBtn = { background: 'transparent', border: '1px solid var(--line)', color: 'var(--mute)', borderRadius: 999, padding: '6px 14px', fontSize: 12 }
