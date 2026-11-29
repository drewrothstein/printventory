# Printventory — common tasks.
# Run `make` (or `make help`) to list targets.

SHELL := /bin/bash

COMPOSE        ?= docker compose
COMPOSE_FILE   ?= docker-compose.yml
SPOOLMAN_FILE  ?= docker-compose.spoolman.yml
SERVICE        ?= printventory
CONTAINER      ?= printventory-server
IMAGE          ?= printventory/printventory
VERSION        := $(shell sed -n 's/^  "version": "\(.*\)",/\1/p' package.json)
-include .env
PORT           ?= $(or $(PRINTVENTORY_PORT),5000)

DC          := $(COMPOSE) -f $(COMPOSE_FILE)
DC_SPOOLMAN := $(COMPOSE) -f $(SPOOLMAN_FILE)

.DEFAULT_GOAL := help

##@ General

.PHONY: help
help: ## 📖 Show this help
	@awk 'BEGIN {FS = ":.*## "} \
		/^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5); next } \
		/^[a-zA-Z0-9_.-]+:.*## / { printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@echo

##@ Local development

.PHONY: install
install: ## 📦 Install npm dependencies (runs electron-builder install-app-deps)
	npm install

.PHONY: start
start: ## 🖥️  Run the Electron desktop app
	npm start

.PHONY: start-server
start-server: ## 🌐 Run the app locally in server mode on PRINTVENTORY_PORT
	PRINTVENTORY_PORT=$(PORT) npm run start:server

.PHONY: test
test: ## 🧪 Run the Playwright end-to-end tests
	npm test

.PHONY: test-unit
test-unit: ## 🔬 Run every `npm run test:*` unit-test script
	@set -e; for s in $$(node -p "Object.keys(require('./package.json').scripts).filter(k => k.startsWith('test:')).join(' ')"); do \
		echo "▶ npm run $$s"; npm run --silent $$s; \
	done

##@ Builds

.PHONY: build-mac
build-mac: ## 🍎 Build the macOS DMG
	npm run build:mac

.PHONY: build-win
build-win: ## 🪟 Build the Windows installer
	npm run build:win

.PHONY: build-linux
build-linux: ## 🐧 Build the Linux AppImage (via WSL or Docker)
	npm run build:linux

.PHONY: build-docker-dist
build-docker-dist: ## 🗜️  Build the Docker distribution zip
	npm run build:docker

##@ Docker (docker-compose.yml)

.PHONY: build
build: ## 🏗️  Build the Docker image from the local Dockerfile
	$(DC) build $(SERVICE)

.PHONY: rebuild
rebuild: ## 🔨 Rebuild the Docker image without cache
	$(DC) build --no-cache $(SERVICE)

.PHONY: pull
pull: ## ⬇️  Pull the latest published image from Docker Hub
	$(DC) pull $(SERVICE)

.PHONY: up
up: ## 🚀 Start the container in the background
	$(DC) up -d $(SERVICE)
	@echo "Printventory: http://localhost:$(PORT)"

.PHONY: up-build
up-build: ## 🛠️  Build the image, then start the container
	$(DC) up -d --build $(SERVICE)
	@echo "Printventory: http://localhost:$(PORT)"

.PHONY: down
down: ## 🛑 Stop and remove the container (keeps ./data)
	$(DC) down

.PHONY: stop
stop: ## ⏸️  Stop the container without removing it
	$(DC) stop $(SERVICE)

.PHONY: restart
restart: ## 🔄 Restart the container
	$(DC) restart $(SERVICE)

.PHONY: recreate
recreate: ## ♻️  Force-recreate the container (picks up compose/env changes)
	$(DC) up -d --force-recreate $(SERVICE)

.PHONY: update
update: pull recreate ## ⏫ Pull the latest image and recreate the container

.PHONY: status
status: ## 📊 Show container status
	$(DC) ps

.PHONY: logs
logs: ## 📜 Follow container logs
	$(DC) logs -f --tail=200 $(SERVICE)

.PHONY: shell
shell: ## 🐚 Open a shell inside the running container
	$(DC) exec $(SERVICE) /bin/bash || $(DC) exec $(SERVICE) /bin/sh

.PHONY: stats
stats: ## 📈 Show live CPU/memory usage of the container
	docker stats $(CONTAINER)

.PHONY: config
config: ## 🧾 Print the resolved docker compose config
	$(DC) config

.PHONY: clean
clean: ## 🧹 Stop the container and remove the locally built image (keeps ./data)
	$(DC) down --rmi local

##@ Spoolman (docker-compose.spoolman.yml)

.PHONY: spoolman-up
spoolman-up: ## 🧵 Start Spoolman (http://localhost:7912)
	$(DC_SPOOLMAN) up -d

.PHONY: spoolman-down
spoolman-down: ## 🪢 Stop and remove Spoolman
	$(DC_SPOOLMAN) down

.PHONY: spoolman-logs
spoolman-logs: ## 📃 Follow Spoolman logs
	$(DC_SPOOLMAN) logs -f --tail=200

##@ Docker Hub (needs DOCKER_HUB_USERNAME)

.PHONY: hub-build
hub-build: ## 🐳 Build the image tagged for Docker Hub
	npm run docker:build

.PHONY: hub-push
hub-push: ## 📤 Build, tag and push the package.json version + latest to Docker Hub
	npm run docker:hub:all

##@ Info

.PHONY: version
version: ## 🏷️  Print the app version from package.json
	@echo $(VERSION)
