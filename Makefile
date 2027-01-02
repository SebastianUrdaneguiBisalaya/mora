.DEFAULT_GOAL := help
.PHONY: help install dev try-update web www build check format format-check lint typecheck test clippy bench lock-rust icons peru-boundaries ui-add clean

SHADCN := bunx --bun shadcn@4.24.1
ICONS := apps/desktop/src-tauri/icons

help: ## List the available commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "  make %-14s %s\n", $$1, $$2}'

install: ## Install JavaScript and Rust dependencies
	bun install
	cargo fetch --locked

dev: ## Run the desktop app in development mode
	bun run dev

try-update: ## Run the app with a made-up new version: make try-update or make try-update bad=1
	bun scripts/try-update.ts $(if $(bad),--bad)

web: ## Run only the interface in the browser
	bun run --cwd apps/desktop dev

www: ## Run the website in development mode
	bun run --cwd apps/www dev

build: ## Build the desktop installers for this system
	bun run build

check: format-check lint typecheck test clippy ## Run every check required before a pull request

format: ## Format every file
	bun run format
	cargo fmt --all

format-check: ## Check formatting without writing
	bun run format:check
	cargo fmt --all --check

lint: ## Lint TypeScript
	bun run lint

typecheck: ## Type-check TypeScript
	bun run typecheck

test: ## Run the tests
	bun run test
	cargo test --workspace

clippy: ## Lint Rust
	cargo clippy --workspace --all-targets -- -D warnings

bench: ## Measure again and save the results: make bench or make bench only="maps"
	bun benchmarks/run.ts $(only)

# `--publish-time` is still unstable in Cargo, hence RUSTC_BOOTSTRAP.
lock-rust: ## Rewrite Cargo.lock with crates published at least 7 days ago
	rm -f Cargo.lock
	RUSTC_BOOTSTRAP=1 cargo generate-lockfile -Z unstable-options --publish-time "$$(bun -p 'new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19) + "Z"')"

icons: ## Regenerate the app icons from their SVG sources
	rm -rf target/icons
	bun run --cwd apps/desktop tauri icon src-tauri/icons/source/macos.svg -o ../../target/icons/macos
	bun run --cwd apps/desktop tauri icon src-tauri/icons/source/windows.svg -o ../../target/icons/windows
	cp target/icons/macos/icon.icns $(ICONS)/
	cd target/icons/windows && cp icon.ico icon.png 32x32.png 128x128.png 128x128@2x.png $(CURDIR)/$(ICONS)/
	cp target/icons/windows/icon.png apps/www/src/app/icon.png

peru-boundaries: ## Rebuild the map of Peru from Natural Earth
	bun scripts/build-peru-boundaries.ts

ui-add: ## Add shadcn components: make ui-add c="dialog sonner"
	@test -n "$(c)" || { echo 'usage: make ui-add c="dialog sonner"'; exit 1; }
	$(SHADCN) add $(c) --overwrite -c packages/ui
	bun scripts/sync-catalog.ts
	bun install
	bun fmt packages/ui

clean: ## Delete build output
	rm -rf target apps/desktop/dist apps/www/.next
