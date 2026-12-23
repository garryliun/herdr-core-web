import React, { useEffect, useMemo, useRef, useState } from 'react'
import { COMMANDS, GROUPS, fuzzy } from './palette.js'

const RECENT_KEY = 'herdr-core-web.palette.recent'

export default function CommandPalette({ mode = 'commands', places = [], onRun, onClose }) {
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [recent, setRecent] = useState(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') } catch { return [] }
  })
  const all = mode === 'commands' ? COMMANDS : places

  useEffect(() => { inputRef.current?.focus() }, [])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, '')
    if (!q) {
      if (mode !== 'commands') return all.map(e => ({ e, head: e.group, hits: [] }))
      const rec = recent.map(id => all.find(e => e.id === id)).filter(Boolean).slice(0, 5)
      const rest = GROUPS.slice(1).flatMap(g => all.filter(e => e.group === g && !rec.includes(e)))
      return [...rec.map(e => ({ e, head: 'Recent', hits: [] })), ...rest.map(e => ({ e, head: e.group, hits: [] }))]
    }
    return all.map(e => {
      const title = fuzzy(q, e.title)
      const more = fuzzy(q, `${e.group} ${e.title} ${e.name} ${e.words || ''}`)
      const best = title || (more && { score: more.score - 4, hits: [] })
      return best && { e, score: best.score, hits: best.hits }
    }).filter(Boolean).sort((a, b) => {
      const ar = recent.indexOf(a.e.id), br = recent.indexOf(b.e.id)
      return b.score - a.score || (ar < 0 ? 99 : ar) - (br < 0 ? 99 : br)
    })
  }, [all, query, recent, mode])

  useEffect(() => { setAt(0) }, [query, mode])
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-row="${at}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [at, rows.length])

  const go = (entry) => {
    if (!entry) return
    if (mode === 'commands') {
      const next = [entry.id, ...recent.filter(id => id !== entry.id)].slice(0, 20)
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
      setRecent(next)
    }
    onClose()
    onRun(entry)
  }

  const onKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault()
      const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'PageDown' ? 10 : -10
      setAt(v => Math.max(0, Math.min(rows.length - 1, v + d)))
      return
    }
    if (e.key === 'Enter') { e.preventDefault(); go(rows[at]?.e) }
  }

  let lastHead = null
  return (
    <div style={backdrop} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div style={palette} onKeyDown={onKeyDown}>
        <div style={searchRow}>
          <CommandIcon />
          <input ref={inputRef} value={query} onChange={e => setQuery(e.target.value)}
            placeholder={mode === 'commands' ? 'Type a command…' : 'Go to a space or tab…'}
            style={input} aria-label="Command palette" />
          <span style={{ fontSize: 11, color: 'var(--dim)' }}>Esc</span>
        </div>
        <div ref={listRef} style={{ height: 320, overflowY: 'auto', marginTop: 10, paddingBottom: 6 }}>
          {rows.length === 0 && <div style={{ padding: '14px 16px', fontSize: 13, color: 'var(--dim)' }}>Nothing matches “{query}”.</div>}
          {rows.map((r, i) => {
            const head = !query && r.head !== lastHead ? r.head : null
            lastHead = r.head
            return (
              <React.Fragment key={`${r.e.id}-${i}`}>
                {head && <div style={groupHead}>{head}</div>}
                <div data-row={i} onClick={() => go(r.e)} onMouseEnter={() => setAt(i)} style={{
                  height: 32, display: 'flex', alignItems: 'center', gap: 10, padding: '0 10px',
                  margin: '0 6px', borderRadius: 7, cursor: 'pointer', fontSize: 12.8,
                  background: i === at ? 'var(--selected)' : 'transparent',
                  color: i === at ? 'var(--fg)' : 'var(--mute)',
                }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <Highlighted text={r.e.title} hits={r.hits} selected={i === at} />
                  </span>
                  {query && <span style={{ fontSize: 11.5, color: 'var(--dim)' }}>{r.e.group}</span>}
                  {r.e.shortcut && <span style={{ fontSize: 11, color: 'var(--dim)', whiteSpace: 'nowrap' }}>{r.e.shortcut}</span>}
                </div>
              </React.Fragment>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Highlighted({ text, hits, selected }) {
  if (!hits?.length) return text
  return [...text].map((ch, i) => (
    <span key={i} style={hits.includes(i) ? { color: 'var(--accent)', fontWeight: 600 } : { color: selected ? 'var(--fg)' : 'var(--mute)' }}>{ch}</span>
  ))
}

function CommandIcon() {
  return <span style={{ color: 'var(--dim)', fontSize: 16, lineHeight: 1 }}>⌘</span>
}

const backdrop = { position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.18)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: '12vh' }
const palette = { width: 560, maxWidth: 'calc(100vw - 32px)', background: 'var(--popover)', border: '1px solid var(--line)', borderRadius: 14, padding: 18, boxShadow: '0 20px 70px rgba(0,0,0,.5)' }
const searchRow = { height: 36, display: 'flex', alignItems: 'center', gap: 10, padding: '0 10px', borderRadius: 9, border: '1px solid var(--accent)', background: 'var(--bg)' }
const input = { flex: 1, height: '100%', border: 'none', outline: 'none', background: 'transparent', color: 'var(--fg)', fontSize: 12.8 }
const groupHead = { height: 26, display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: 11, color: 'var(--dim)' }
