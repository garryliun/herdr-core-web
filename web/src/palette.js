// Command names, titles, groups, shortcuts and fuzzy ranking are ported from
// herdr-app's shipped defaults/frame/palette/main.js (Apache-2.0).
export const COMMANDS = [
  ['tab.new', 'Tab', 'New tab', 'tab agent new task', '⌃T'],
  ['app.picker', 'Tab', 'Go to space or tab…', 'switch jump find', '⌘P'],
  ['tab.rename', 'Tab', 'Rename tab', 'tab', 'F2'],
  ['tab.close', 'Tab', 'Close tab', 'tab kill', '⌃⇧W'],
  ['tab.next', 'Tab', 'Next tab', 'tab', '⌘⇧]'],
  ['tab.prev', 'Tab', 'Previous tab', 'tab', '⌘⇧['],
  ['pane.split:right', 'Pane', 'Split right', 'vertical', '⌘D'],
  ['pane.split:down', 'Pane', 'Split down', 'horizontal', '⌘⇧D'],
  ['pane.close', 'Pane', 'Close pane', 'kill', '⌘⇧W'],
  ['pane.zoom', 'Pane', 'Zoom pane', 'maximize fullscreen', '⌘⇧↩'],
  ['pane.go:left', 'Pane', 'Focus pane left', 'move go', '⌘⌥←'],
  ['pane.go:right', 'Pane', 'Focus pane right', 'move go', '⌘⌥→'],
  ['pane.go:up', 'Pane', 'Focus pane up', 'move go', '⌘⌥↑'],
  ['pane.go:down', 'Pane', 'Focus pane down', 'move go', '⌘⌥↓'],
  ['space.new', 'Space', 'New space', 'workspace', '⌃⇧N'],
  ['space.rename', 'Space', 'Rename space', 'workspace', '⇧F2'],
  ['space.close', 'Space', 'Close space', 'workspace kill', ''],
  ['space.next', 'Space', 'Next space', 'workspace', '⌘⌥]'],
  ['space.prev', 'Space', 'Previous space', 'workspace', '⌘⌥['],
  ['layout.toggle:sidebar', 'Layout', 'Toggle sidebar', 'hide show', '⌘B'],
  ['terminal.open', 'Terminal', 'New terminal', 'shell', ''],
  ['terminal.search', 'Terminal', 'Search terminal', 'find', '⌘F'],
  ['terminal.copy', 'Terminal', 'Copy', 'clipboard', '⌘C'],
  ['terminal.paste', 'Terminal', 'Paste', 'clipboard', '⌘V'],
  ['agent.next', 'Agent', 'Next agent', '', '⌘]'],
  ['agent.prev', 'Agent', 'Previous agent', '', '⌘['],
  ['app.help', 'App', 'Keys', 'keybindings shortcuts help', '⌘/'],
  ['app.zoom_in', 'App', 'Zoom in', 'bigger font size', '⌘='],
  ['app.zoom_out', 'App', 'Zoom out', 'smaller font size', '⌘-'],
  ['app.zoom_reset', 'App', 'Reset zoom', 'font size', '⌘0'],
].map(([name, group, title, words, shortcut]) => ({ id: name, name, group, title, words, shortcut }))

export const GROUPS = ['Recent', 'Tab', 'Pane', 'Space', 'Layout', 'Terminal', 'Agent', 'App']

// Same fuzzy scorer as the official palette: ordered characters, with runs
// and word starts ranked above scattered matches.
export function fuzzy(query, text) {
  const t = text.toLowerCase()
  let score = 0, at = 0, run = 0
  const hits = []
  for (const ch of query) {
    const i = t.indexOf(ch, at)
    if (i < 0) return null
    const start = i === 0 || /[\s:.\-_/]/.test(t[i - 1])
    run = i === at && hits.length ? run + 1 : 0
    score += 1 + (start ? 6 : 0) + run * 3 - Math.min(i - at, 6) * 0.3
    hits.push(i)
    at = i + 1
  }
  return { score: score - text.length * 0.02, hits }
}
