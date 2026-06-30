# Makefile — one-command operation for "The F.A.B.I.O of one Pablo: The Game".
# A LAN party-game pack: Node + ws server, PixiJS TV, plain-HTML phones, DuckDB.
#
# Quick start for the party:
#   make            # install (first run) → build → seed DuckDB → start the server
#
# Then on the host laptop: open the printed TV URL, press F for fullscreen.
# Guests scan the QR on the TV with their phones (same WiFi).
# Keep the TV tab FOCUSED + fullscreen — a backgrounded tab throttles animation.
#
# No Docker needed: `npm ci` pulls the right prebuilt DuckDB binary for this machine.

NODE        ?= node
NPM         ?= npm
PORT        ?= 8080
DB_FILE     ?= data/despedida.duckdb

# Use the lockfile-exact install when one exists (reproducible, party-safe), else npm install.
INSTALL_CMD := $(shell [ -f package-lock.json ] && echo "$(NPM) ci" || echo "$(NPM) install")

.DEFAULT_GOAL := start
.PHONY: start run dev build install seed reset-db wipe clean data-url stop tv help

## start: install (if needed) → build → seed DuckDB → run the server  [the party command]
start: node_modules build seed
	@echo ""
	@echo "──────────────────────────────────────────────"
	@echo " Starting the server on :$(PORT)  (Ctrl+C to stop)"
	@echo " TV:   open the printed URL, press F for fullscreen"
	@echo " Data: the /data panel URL + token print in the banner below"
	@echo "──────────────────────────────────────────────"
	@echo ""
	@PORT=$(PORT) exec $(NODE) server/index.js

## run: alias for start
run: start

## install: install dependencies (npm ci if a lockfile exists, else npm install)
install node_modules:
	@echo "Installing dependencies…"
	$(INSTALL_CMD)
	@touch node_modules 2>/dev/null || true

## build: build the TV + phone web bundle into dist/
build: node_modules
	@echo "Building the web bundle…"
	$(NPM) run build

## seed: load the 6 content banks into DuckDB (idempotent; safe to re-run)
seed: node_modules
	@echo "Seeding DuckDB content banks…"
	@$(NODE) scripts/seed-banks.mjs

## dev: vite dev server (hot reload) — for development, NOT the party
dev: node_modules
	$(NPM) run dev

## reset-db: re-seed from scratch (wipe the DB file, then seed). Use if content changed.
reset-db: wipe seed
	@echo "DuckDB reset + re-seeded."

## wipe: delete the DuckDB file (player names + 18+ answers). Do this AFTER the party.
wipe:
	@rm -f $(DB_FILE) $(DB_FILE).wal 2>/dev/null || true
	@echo "Wiped $(DB_FILE) (+ WAL)."

## stop: kill any running game server on this machine
stop:
	@pkill -f "node server/index.js" 2>/dev/null && echo "Server stopped." || echo "No server running."

## clean: remove build output + the DuckDB file (keeps node_modules)
clean: wipe
	@rm -rf dist .vite 2>/dev/null || true
	@echo "Cleaned dist/ + .vite/."

## data-url: print the /data panel URL with the current token (server must be running with a fixed token)
data-url:
	@if [ -z "$$DESPEDIDA_DATA_TOKEN" ]; then \
		echo "Set a fixed token first, e.g.:  DESPEDIDA_DATA_TOKEN=secret make start"; \
		echo "(otherwise the server prints a random token in its boot banner.)"; \
	else \
		echo "http://localhost:$(PORT)/data?token=$$DESPEDIDA_DATA_TOKEN"; \
	fi

## help: list the targets
help:
	@echo "The F.A.B.I.O of one Pablo — make targets:"
	@grep -E '^## ' $(MAKEFILE_LIST) | sed 's/## /  /'
