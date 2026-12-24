PREFIX ?= $(HOME)/.local
BINDIR = $(PREFIX)/bin
DATADIR = $(PREFIX)/share/herdr-core-web
LABEL = dev.herdr.core-web
UID_ = $(shell id -u)
PLIST = $(HOME)/Library/LaunchAgents/$(LABEL).plist
BRIDGE_BIN = bridge/herdr-core-web-bridge

.PHONY: build install uninstall update restart status logs

build:
	cd web && npm ci && npm run build
	cd bridge && go build -trimpath -ldflags="-s -w" -o herdr-core-web-bridge .

install: build
	@echo "Installing to $(PREFIX)"
	mkdir -p $(BINDIR) $(DATADIR)
	cp $(BRIDGE_BIN) $(BINDIR)/herdr-core-web-bridge
	rm -rf $(DATADIR)/dist
	cp -R web/dist $(DATADIR)/dist
	@echo "Writing LaunchAgent $(PLIST)"
	mkdir -p $(HOME)/Library/LaunchAgents
	@echo '<?xml version="1.0" encoding="UTF-8"?>' > $(PLIST)
	@echo '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">' >> $(PLIST)
	@echo '<plist version="1.0"><dict>' >> $(PLIST)
	@echo '  <key>Label</key><string>$(LABEL)</string>' >> $(PLIST)
	@echo '  <key>ProgramArguments</key><array>' >> $(PLIST)
	@echo '    <string>$(BINDIR)/herdr-core-web-bridge</string>' >> $(PLIST)
	@echo '  </array>' >> $(PLIST)
	@echo '  <key>EnvironmentVariables</key><dict>' >> $(PLIST)
	@echo '    <key>HERDR_WEB_STATIC</key><string>$(DATADIR)/dist</string>' >> $(PLIST)
	@echo '  </dict>' >> $(PLIST)
	@echo '  <key>RunAtLoad</key><true/>' >> $(PLIST)
	@echo '  <key>KeepAlive</key><true/>' >> $(PLIST)
	@echo '</dict></plist>' >> $(PLIST)
	-launchctl bootout gui/$(UID_)/$(LABEL) 2>/dev/null
	@sleep 1
	launchctl bootstrap gui/$(UID_) $(PLIST)
	@echo "Installed and running at http://127.0.0.1:8790"

update: install

restart:
	launchctl kickstart -k gui/$(UID_)/$(LABEL)

uninstall:
	-launchctl bootout gui/$(UID_)/$(LABEL) 2>/dev/null
	rm -f $(PLIST)
	rm -f $(BINDIR)/herdr-core-web-bridge
	rm -rf $(DATADIR)
	@echo "Uninstalled"

status:
	@launchctl print gui/$(UID_)/$(LABEL) 2>/dev/null | grep -E 'state|pid' || echo "not running"
	@lsof -iTCP:8790 -sTCP:LISTEN 2>/dev/null | tail -1 || true

logs:
	@log show --last 5m --predicate 'process == "herdr-core-web-bridge"' --style compact 2>/dev/null | tail -30
