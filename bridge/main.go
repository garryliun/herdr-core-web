// herdr-core-web bridge: speaks herdr-core (hc) JSON-RPC + framed streams
// over its unix socket, and exposes a small HTTP/WebSocket API for the web UI.
package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const (
	frameData     = 0
	frameCredit   = 1
	frameClose    = 2
	frameResize   = 3
	frameFocus    = 4
	frameFacts    = 5
	frameAutoIn   = 6
	frameSizeCtrl = 7
)

// ---------- core connection (unframed JSON-RPC for simple calls) ----------

type Core struct {
	sockPath string
}

func defaultSocket() string {
	if v := os.Getenv("HERDR_CORE_SOCKET"); v != "" {
		return v
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".local/state/herdr-core/default/default.sock")
}

// rpcCall performs one unframed newline-delimited JSON-RPC call.
func (c *Core) rpcCall(method string, params map[string]any) (json.RawMessage, error) {
	conn, err := net.Dial("unix", c.sockPath)
	if err != nil {
		return nil, fmt.Errorf("dial core: %w", err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(15 * time.Second))

	// handshake (unframed)
	br := bufio.NewReader(conn)
	if err := writeLine(conn, map[string]any{"jsonrpc": "2.0", "id": 1, "method": "hello", "params": map[string]any{"generation": 1}}); err != nil {
		return nil, err
	}
	if _, err := readLine(br); err != nil {
		return nil, err
	}
	if err := writeLine(conn, map[string]any{"jsonrpc": "2.0", "id": 2, "method": method, "params": params}); err != nil {
		return nil, err
	}
	resp, err := readLine(br)
	if err != nil {
		return nil, err
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(resp, &m); err != nil {
		return nil, err
	}
	if e, ok := m["error"]; ok {
		return nil, fmt.Errorf("rpc error: %s", string(e))
	}
	return m["result"], nil
}

func writeLine(w io.Writer, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = w.Write(append(b, '\n'))
	return err
}

func readLine(br *bufio.Reader) (json.RawMessage, error) {
	line, err := br.ReadBytes('\n')
	if err != nil {
		return nil, err
	}
	return json.RawMessage(line), nil
}

// ---------- framed connection for attach ----------

type framedConn struct {
	conn net.Conn
	br   *bufio.Reader
	wmu  sync.Mutex
}

func dialFramed(sockPath string) (*framedConn, error) {
	conn, err := net.Dial("unix", sockPath)
	if err != nil {
		return nil, err
	}
	fc := &framedConn{conn: conn, br: bufio.NewReader(conn)}
	// hello framed
	if err := writeLine(conn, map[string]any{"jsonrpc": "2.0", "id": 1, "method": "hello", "params": map[string]any{"generation": 1, "framed": true}}); err != nil {
		conn.Close()
		return nil, err
	}
	if _, err := fc.br.ReadBytes('\n'); err != nil {
		conn.Close()
		return nil, err
	}
	return fc, nil
}

func (fc *framedConn) writeFrame(channel uint32, kind uint8, payload []byte) error {
	fc.wmu.Lock()
	defer fc.wmu.Unlock()
	h := make([]byte, 9)
	binary.LittleEndian.PutUint32(h[0:4], channel)
	h[4] = kind
	binary.LittleEndian.PutUint32(h[5:9], uint32(len(payload)))
	if _, err := fc.conn.Write(h); err != nil {
		return err
	}
	_, err := fc.conn.Write(payload)
	return err
}

func (fc *framedConn) rpc(channel uint32, id int, method string, params map[string]any) error {
	b, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": id, "method": method, "params": params})
	return fc.writeFrame(channel, frameData, b)
}

type frame struct {
	channel uint32
	kind    uint8
	payload []byte
}

func (fc *framedConn) readFrame() (*frame, error) {
	h := make([]byte, 9)
	if _, err := io.ReadFull(fc.br, h); err != nil {
		return nil, err
	}
	ch := binary.LittleEndian.Uint32(h[0:4])
	kind := h[4]
	ln := binary.LittleEndian.Uint32(h[5:9])
	if ln > 16<<20 {
		return nil, errors.New("oversized frame")
	}
	p := make([]byte, ln)
	if _, err := io.ReadFull(fc.br, p); err != nil {
		return nil, err
	}
	return &frame{ch, kind, p}, nil
}

// ---------- HTTP / WebSocket API ----------

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type Server struct {
	core *Core
}

// Terminal summary for the sidebar
type Terminal struct {
	Address  string         `json:"address"`
	Name     string         `json:"name,omitempty"`
	Argv     []string       `json:"argv,omitempty"`
	Cwd      string         `json:"cwd"`
	State    string         `json:"state"`
	Status   string         `json:"status"`
	Turn     int            `json:"turn"`
	Agent    string         `json:"agent,omitempty"`
	Title    string         `json:"title,omitempty"`
	Cols     int            `json:"cols"`
	Rows     int            `json:"rows"`
	Children []string       `json:"children,omitempty"`
	Parent   string         `json:"parent,omitempty"`
	Fg       map[string]any `json:"foreground,omitempty"`
}

func (s *Server) handleList(w http.ResponseWriter, r *http.Request) {
	res, err := s.core.rpcCall("terminal.list", map[string]any{"all": r.URL.Query().Get("all") == "1"})
	if err != nil {
		httpErr(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(res)
}

func (s *Server) handleAgents(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"agents": knownAgents()})
}

// handleDocument reads or optimistically writes the desktop app's shared model.
func (s *Server) handleDocument(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		res, err := s.core.rpcCall("doc.get", map[string]any{"name": "herdr-app"})
		if err != nil {
			httpErr(w, err)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(res)
		return
	}
	var req struct {
		Version uint64 `json:"version"`
		Value   any    `json:"value"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpErr(w, err)
		return
	}
	_, err := s.core.rpcCall("doc.set", map[string]any{"name": "herdr-app", "version": req.Version, "value": req.Value})
	if err != nil {
		httpErr(w, err)
		return
	}
	w.Write([]byte(`{"ok":true}`))
}

func (s *Server) handleRun(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Argv []string       `json:"argv"`
		Line string         `json:"line"`
		Cwd  string         `json:"cwd"`
		Name string         `json:"name"`
		On   string         `json:"on"`
		Env  map[string]any `json:"env"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpErr(w, err)
		return
	}
	params := map[string]any{}
	if len(req.Argv) > 0 {
		params["argv"] = req.Argv
	}
	if req.Line != "" {
		params["line"] = req.Line
	}
	if req.Cwd != "" {
		params["cwd"] = req.Cwd
	}
	if req.Name != "" {
		params["name"] = req.Name
	}
	if req.On != "" {
		params["on"] = req.On
	}
	if req.Env != nil {
		params["env"] = req.Env
	}
	params["no_parent"] = true
	params["outlive_parent"] = true
	res, err := s.core.rpcCall("terminal.run", params)
	if err != nil {
		httpErr(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(res)
}

func (s *Server) handleKill(w http.ResponseWriter, r *http.Request) {
	addr := r.URL.Query().Get("terminal")
	_, err := s.core.rpcCall("terminal.kill", map[string]any{"terminal": addr})
	if err != nil {
		httpErr(w, err)
		return
	}
	w.Write([]byte(`{"ok":true}`))
}

func (s *Server) handleRemove(w http.ResponseWriter, r *http.Request) {
	addr := r.URL.Query().Get("terminal")
	_, err := s.core.rpcCall("terminal.rm", map[string]any{"terminal": addr})
	if err != nil {
		httpErr(w, err)
		return
	}
	w.Write([]byte(`{"ok":true}`))
}

// handleLabel sets labels on a terminal (where, herdr.space, herdr.tab, name).
func (s *Server) handleLabel(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Terminal string            `json:"terminal"`
		Labels   map[string]string `json:"labels"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		httpErr(w, err)
		return
	}
	_, err := s.core.rpcCall("terminal.label", map[string]any{"terminal": req.Terminal, "labels": req.Labels})
	if err != nil {
		httpErr(w, err)
		return
	}
	w.Write([]byte(`{"ok":true}`))
}

// handleEvents: stream events.subscribe to the browser over WS
func (s *Server) handleEvents(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()

	core, err := net.Dial("unix", s.core.sockPath)
	if err != nil {
		return
	}
	defer core.Close()
	br := bufio.NewReader(core)

	writeLine(core, map[string]any{"jsonrpc": "2.0", "id": 1, "method": "hello", "params": map[string]any{"generation": 1}})
	br.ReadBytes('\n')
	writeLine(core, map[string]any{"jsonrpc": "2.0", "id": 2, "method": "events.subscribe", "params": map[string]any{}})

	// pump lines from core -> ws
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			line, err := br.ReadBytes('\n')
			if err != nil {
				return
			}
			if err := conn.WriteMessage(websocket.TextMessage, line); err != nil {
				return
			}
		}
	}()
	stopPing := startWSPing(conn)
	defer stopPing()
	// keepalive read: browser disconnect closes core to unblock the reader
	for {
		if _, _, err := conn.ReadMessage(); err != nil {
			break
		}
		conn.SetReadDeadline(time.Now().Add(70 * time.Second))
	}
}

// handleAttach: bridge a browser WS to a framed attach stream
func (s *Server) handleAttach(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	addr := q.Get("terminal")
	rows := atoi(q.Get("rows"), 30)
	cols := atoi(q.Get("cols"), 100)
	observe := q.Get("observe") == "1"

	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer ws.Close()

	fc, err := dialFramed(s.core.sockPath)
	if err != nil {
		return
	}
	defer fc.conn.Close()

	// request attach on channel 0, id 2
	fc.rpc(0, 2, "terminal.attach", map[string]any{
		"terminal": addr, "rows": rows, "cols": cols,
		"history": 2000, "observe": observe,
		"resize_notifications": true,
	})

	// wait for the reply to learn the stream channel
	var streamCh uint32
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		f, err := fc.readFrame()
		if err != nil {
			return
		}
		if f.channel == 0 && f.kind == frameData {
			var resp struct {
				Result struct {
					Channel uint32 `json:"channel"`
				} `json:"result"`
				Error json.RawMessage `json:"error"`
			}
			json.Unmarshal(f.payload, &resp)
			if resp.Error != nil {
				ws.WriteMessage(websocket.TextMessage, []byte(`{"type":"error","message":`+string(resp.Error)+`}`))
				return
			}
			streamCh = resp.Result.Channel
			break
		}
	}
	if streamCh == 0 {
		return
	}

	// core -> ws
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			f, err := fc.readFrame()
			if err != nil {
				return
			}
			switch {
			case f.channel == streamCh && f.kind == frameData:
				// send credit back so output keeps flowing
				fc.writeFrame(streamCh, frameCredit, le32(len(f.payload)))
				if err := ws.WriteMessage(websocket.BinaryMessage, f.payload); err != nil {
					return
				}
			case f.channel == streamCh && f.kind == frameResize:
				// cols/rows u16 LE
				if len(f.payload) >= 4 {
					c := binary.LittleEndian.Uint16(f.payload[0:2])
					rr := binary.LittleEndian.Uint16(f.payload[2:4])
					msg, _ := json.Marshal(map[string]any{"type": "resize", "cols": c, "rows": rr})
					ws.WriteMessage(websocket.TextMessage, msg)
				}
			case f.channel == streamCh && f.kind == frameClose:
				ws.WriteMessage(websocket.TextMessage, []byte(`{"type":"closed"}`))
				return
			}
		}
	}()

	stopPing := startWSPing(ws)
	defer stopPing()

	// ws -> core
	for {
		mt, data, err := ws.ReadMessage()
		if err != nil {
			break
		}
		ws.SetReadDeadline(time.Now().Add(60 * time.Second))
		if mt == websocket.BinaryMessage {
			fc.writeFrame(streamCh, frameData, data)
			continue
		}
		// text control messages
		var ctl struct {
			Type string `json:"type"`
			Cols uint16 `json:"cols"`
			Rows uint16 `json:"rows"`
			Focus bool  `json:"focus"`
		}
		if json.Unmarshal(data, &ctl) == nil {
			switch ctl.Type {
			case "resize":
				p := make([]byte, 4)
				binary.LittleEndian.PutUint16(p[0:2], ctl.Cols)
				binary.LittleEndian.PutUint16(p[2:4], ctl.Rows)
				fc.writeFrame(streamCh, frameResize, p)
			case "focus":
				var b byte
				if ctl.Focus {
					b = 1
				}
				fc.writeFrame(streamCh, frameFocus, []byte{b})
			case "detach":
				fc.writeFrame(streamCh, frameClose, nil)
			}
		}
	}
	<-done
}

// startWSPing sends periodic WebSocket pings and expires half-open peers.
// WriteControl is safe concurrently with WriteMessage in gorilla/websocket.
func startWSPing(ws *websocket.Conn) func() {
	stop := make(chan struct{})
	ws.SetReadDeadline(time.Now().Add(70 * time.Second))
	ws.SetPongHandler(func(string) error {
		ws.SetReadDeadline(time.Now().Add(70 * time.Second))
		return nil
	})
	go func() {
		t := time.NewTicker(20 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-stop:
				return
			case <-t.C:
				if err := ws.WriteControl(websocket.PingMessage, nil, time.Now().Add(10*time.Second)); err != nil {
					return
				}
			}
		}
	}()
	return func() { close(stop) }
}

func le32(n int) []byte {
	b := make([]byte, 4)
	binary.LittleEndian.PutUint32(b, uint32(n))
	return b
}

func atoi(s string, def int) int {
	var n int
	if _, err := fmt.Sscanf(s, "%d", &n); err != nil || n <= 0 {
		return def
	}
	return n
}

func httpErr(w http.ResponseWriter, err error) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(502)
	json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
}

func main() {
	log.SetFlags(log.LstdFlags | log.Lshortfile)
	srv := &Server{core: &Core{sockPath: defaultSocket()}}

	staticDir := os.Getenv("HERDR_WEB_STATIC")
	if staticDir == "" {
		// default: ../web/dist relative to executable
		exe, _ := os.Executable()
		staticDir = filepath.Join(filepath.Dir(exe), "..", "web", "dist")
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/terminals", srv.handleList)
	mux.HandleFunc("/api/agents", srv.handleAgents)
	mux.HandleFunc("/api/document", srv.handleDocument)
	mux.HandleFunc("/api/upload", srv.handleUpload)
	mux.HandleFunc("/api/run", srv.handleRun)
	mux.HandleFunc("/api/kill", srv.handleKill)
	mux.HandleFunc("/api/rm", srv.handleRemove)
	mux.HandleFunc("/api/label", srv.handleLabel)
	mux.HandleFunc("/ws/events", srv.handleEvents)
	mux.HandleFunc("/ws/attach", srv.handleAttach)
	mux.Handle("/", http.FileServer(http.Dir(staticDir)))

	addr := os.Getenv("HERDR_WEB_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8790"
	}
	if !strings.HasPrefix(addr, "127.0.0.1") && !strings.HasPrefix(addr, "localhost") {
		log.Printf("warning: binding to %s (non-loopback) — ensure it is behind auth", addr)
	}
	log.Printf("herdr-core-web bridge listening on %s (core socket %s)", addr, srv.core.sockPath)
	log.Fatal(http.ListenAndServe(addr, mux))
}
