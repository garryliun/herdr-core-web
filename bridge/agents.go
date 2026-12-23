package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"os/exec"
	"sort"
	"strings"
	"time"
)

//go:embed programs.json
var programsJSON []byte

type programEntry struct {
	Name string   `json:"name"`
	Icon string   `json:"icon"`
	Run  []string `json:"run"`
}

type agentChoice struct {
	Key       string   `json:"key"`
	Name      string   `json:"name"`
	Icon      string   `json:"icon"`
	Run       []string `json:"run"`
	Installed bool     `json:"installed"`
}

var agentsFirst = []string{"claude", "codex", "pi", "opencode", "cursor", "copilot", "amp", "gemini", "grok"}

// knownAgents mirrors herdr-app's knownAgents(): programs.json defines the
// launch commands, and the user's login shell decides what is installed.
func knownAgents() []agentChoice {
	var table struct {
		Programs map[string]programEntry `json:"programs"`
	}
	if json.Unmarshal(programsJSON, &table) != nil {
		return nil
	}
	commands := make([]string, 0)
	byCommand := make(map[string][]string)
	for key, p := range table.Programs {
		if len(p.Run) == 0 {
			continue
		}
		cmd := p.Run[0]
		commands = append(commands, cmd)
		byCommand[cmd] = append(byCommand[cmd], key)
	}
	installed := installedCommands(commands)
	var out []agentChoice
	for key, p := range table.Programs {
		if len(p.Run) == 0 {
			continue
		}
		out = append(out, agentChoice{Key: key, Name: p.Name, Icon: p.Icon, Run: p.Run, Installed: installed[p.Run[0]]})
	}
	sort.Slice(out, func(i, j int) bool {
		ai, aj := rank(out[i].Key), rank(out[j].Key)
		if ai != aj {
			return ai < aj
		}
		return out[i].Key < out[j].Key
	})
	return out
}

func rank(key string) int {
	for i, k := range agentsFirst {
		if k == key {
			return i
		}
	}
	return len(agentsFirst)
}

func installedCommands(commands []string) map[string]bool {
	found := make(map[string]bool)
	seen := make(map[string]bool)
	var checks strings.Builder
	for _, c := range commands {
		if seen[c] || c == "" || strings.ContainsAny(c, "'\n\r") {
			continue
		}
		seen[c] = true
		checks.WriteString("command -v '" + c + "' >/dev/null 2>&1 && printf 'herdr-has:%s\\n' '" + c + "'; ")
	}
	checks.WriteString("printf '\\nherdr-check-complete\\n'")
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "/opt/homebrew/bin/fish", "-lic", checks.String()).Output()
	if err != nil {
		return found
	}
	for _, line := range strings.Split(string(out), "\n") {
		if cmd, ok := strings.CutPrefix(line, "herdr-has:"); ok {
			found[strings.TrimSpace(cmd)] = true
		}
	}
	return found
}
