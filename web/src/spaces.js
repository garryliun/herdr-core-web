// Derive the Herdr.app space/tab structure from hc terminal labels.
// Each terminal may carry: labels.where = "Space / Tab", labels['herdr.space'],
// labels['herdr.tab'], and a title (the populated tab name). Terminals without
// Herdr metadata fall back to a "Terminals" space grouped by cwd.

export function buildSpaces(terminals) {
  const spaces = new Map()

  for (const t of terminals) {
    const where = t.labels?.where || ''
    const [whereSpace, whereTab] = splitWhere(where)
    const spaceName = whereSpace || spaceFromCwd(t.cwd)
    const spaceKey = t.labels?.['herdr.space'] || spaceName
    const tabKey = t.labels?.['herdr.tab'] || t.address
    const tabName = whereTab || t.name || t.title || t.agent || t.address

    if (!spaces.has(spaceKey)) {
      spaces.set(spaceKey, { key: spaceKey, name: spaceName, tabs: new Map(), terminals: [] })
    }
    const sp = spaces.get(spaceKey)
    sp.terminals.push(t)
    const customTab = whereTab && !isAutomaticTabName(whereTab, t) ? whereTab : null
    if (!sp.tabs.has(tabKey)) {
      sp.tabs.set(tabKey, { key: tabKey, name: tabName, title: customTab || t.name || t.title || tabName, terminals: [] })
    }
    sp.tabs.get(tabKey).terminals.push(t)
  }

  // to arrays, sort tabs by their numeric suffix if present (Main / 2,3,4)
  return [...spaces.values()].map(sp => ({
    ...sp,
    tabs: [...sp.tabs.values()].sort((a, b) => tabOrder(a) - tabOrder(b)),
  }))
}

function splitWhere(where) {
  if (!where) return [null, null]
  const i = where.indexOf(' / ')
  if (i === -1) return [where.trim(), null]
  return [where.slice(0, i).trim(), where.slice(i + 3).trim()]
}

function isAutomaticTabName(name, t) {
  if (/^\d+$/.test(name)) return true
  const app = agentApp(t)
  const program = t.argv?.[0]?.split('/').pop()
  return Boolean((app && name.toLowerCase() === app.toLowerCase()) || (program && name === program))
}

function spaceFromCwd(cwd) {
  if (!cwd) return 'Terminals'
  const home = '/Users/'
  if (cwd.startsWith(home)) {
    const parts = cwd.split('/')
    if (parts.length <= 3) return '~'
  }
  const parts = cwd.replace(/\/+$/, '').split('/')
  return parts[parts.length - 1] || 'Terminals'
}

function tabOrder(tab) {
  const n = parseInt(tab.name, 10)
  return Number.isFinite(n) ? n : 0
}

// A terminal's agent state, normalized.
export function agentState(t) {
  if (t.state !== 'live') return 'finished'
  const s = t.status
  const raw = s && typeof s === 'object' ? s.state : (typeof s === 'string' ? s : null)
  if (raw === 'blocked' || raw === 'error') return 'blocked'
  if (raw === 'working') return 'working'
  const turn = Number(t.turn || 0)
  const seen = t.labels?.['herdr.seen']
  if (raw === 'done' && seen !== undefined && Number(seen) >= turn) return 'idle'
  return raw || 'idle'
}

export function agentApp(t) {
  const s = t.status
  if (s && typeof s === 'object' && s.app) return s.app
  return t.agent || null
}

export function displayTitle(t) {
  return t.name || t.title || agentApp(t) || (t.argv?.[0]?.split('/').pop()) || t.address
}
