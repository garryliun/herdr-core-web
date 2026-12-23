# herdr-core-web

A browser UI for [herdr-core](https://github.com/herdrdev/herdr-core) (`hc`), styled after the Herdr desktop app.

herdr-core runs your programs in terminals that never die — close the window, detach, reconnect: they keep running. This project gives you a browser-native window into those terminals, from desktop or mobile, without installing anything on the client.

## What it does

- **Live terminal list** with agent status (working / blocked / done / idle), updated in real time over `events.subscribe`.
- **Full terminal view** (xterm.js) — attach, type, scroll, click links. Rendering and input are byte-faithful: this is the real terminal, not a text dump.
- **Spaces, tabs, and split panes**, reconstructed from the same `herdr.space` / `herdr.tab` / `where` labels used by the desktop app. Right-click spaces and tabs to manage them; drag tabs to reorder or drop them on another space.
- **Official new-tab dropdown** with terminal, installed agents (including number shortcuts), and new space. Agent detection uses the desktop app's `programs.json` and the user's login shell.
- **Shared read notifications**: viewing an agent writes `herdr.seen=<turn>`, clearing its done state on desktop, mobile, and web. Structure edits also update the desktop app's versioned `herdr-app` document.
- **Image/file upload** from the picker, clipboard, or drag-and-drop. Files are saved under `~/.local/share/herdr-core-web/uploads/` and shell-quoted paths are inserted without submitting.
- **Command palette and place picker** with the desktop app's commands, groups, fuzzy ranking, recents, and macOS shortcuts. `⌘⇧P` opens commands; `⌘P` jumps between spaces/tabs.
- **Desktop shortcuts** for tabs (`⌃T`, `⌃W`, `⌘1…9`), spaces (`⌃N`, `⌃1…9`), panes (`⌘D`, `⌘⇧D`, `⌘⇧W`, `⌘⇧↩`), agents, sidebar, search, and zoom. Shift+Enter inserts a newline. The Ctrl web shortcuts take precedence over terminal readline editing.
- **Resizable sidebar and split dividers**, with widths and per-tab pane layouts persisted locally.
- **Launch** programs (`hc run`) from a quick modal with presets.
- **Kill / remove** terminals from the sidebar.
- **Bundled Geist UI and JetBrains Mono + Nerd Symbols terminal fonts**, so the UI is consistent on machines without the fonts installed.

- **Mobile-friendly phone layout**: spaces/agents drawer, compact scrollable tabs, one-pane-at-a-time navigation, safe-area insets, and a mobile-only key/command bar. Installable as a PWA with bundled fonts and icons.

The Graphite theme, interaction model, command definitions, and key encodings follow the open-source Herdr desktop app. See `NOTICE`.

## Architecture

```
browser (React + xterm.js)
   │  HTTP /api/*  +  WebSocket /ws/*
   ▼
bridge (Go, single binary)
   │  JSON-RPC (unframed) for calls
   │  framed streams for terminal.attach  ([channel u32le][kind u8][len u32le][payload])
   ▼
herdr-core (hc) unix socket  ~/.local/state/herdr-core/default/default.sock
```

- The bridge translates hc's framed attach streams into plain WebSocket binary frames, and browser keystrokes/resizes back into `DATA`/`RESIZE`/`FOCUS` frames, with `CREDIT` flow control.
- No state lives in the bridge — hc is the source of truth. Restart the bridge freely; terminals keep running.

## Run

Requires a running herdr-core (`hc`) and Go ≥ 1.23 (to build the bridge).

```bash
# 1. build the frontend
cd web && npm install && npm run build && cd ..

# 2. build + run the bridge (serves the built frontend)
cd bridge && go build -o herdr-core-web-bridge .
./herdr-core-web-bridge
```

Open **http://127.0.0.1:8790**.

### Configuration (env)

| Var | Default | Purpose |
|---|---|---|
| `HERDR_CORE_SOCKET` | `~/.local/state/herdr-core/default/default.sock` | hc socket |
| `HERDR_WEB_ADDR` | `127.0.0.1:8790` | listen address |
| `HERDR_WEB_STATIC` | `../web/dist` | frontend assets |

### Development

```bash
cd bridge && go run .          # bridge on :8790
cd web && npm run dev          # vite dev server with HMR, proxies to :8790
```

## Exposing it

The bridge binds loopback by default and has **no auth of its own**. Put it behind authentication before exposing it:

- **Tailscale**: `tailscale serve --bg --set-path /terminal http://127.0.0.1:8790` (tailnet-only, HTTPS).
- **Cloudflare Tunnel + Access**: route a hostname to `http://localhost:8790` and require a login (recommended for untrusted networks).

## Roadmap / not yet

- Files/Changes right panel (the GUI shows git changes per space)
- Reconnect/resume polish on dropped attach streams

## License

Apache-2.0 (same as herdr-core). Not affiliated with the official Herdr project.
