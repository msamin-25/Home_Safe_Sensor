# StillHot — one-command developer workflow.
#   make dev        everything (Docker if available, else local: SQLite + Vite)
#   make sim        three looping simulated households (needs `make dev` running)
#   make test       all tests: detection vectors (3 implementations), backend, firmware, frontend
#   make e2e        Playwright end-to-end + axe accessibility checks
#   make e2e-demo   the static online demo (production build, no backend), as deployed to Vercel
#   make demo-data  re-record the online demo from the real backend
#   make lint       ruff, mypy --strict, eslint, tsc --noEmit
#   make enclosure  CadQuery → STL/STEP (+ copies STLs into the web explorer)
#   make install    Python venv + frontend dependencies

SHELL := /bin/bash
VENV ?= .venv
PY := $(VENV)/bin/python
PIP := $(VENV)/bin/pip
NPM := npm --prefix frontend

.PHONY: vapid demo-data e2e-demo help dev install install-py install-js backend frontend sim test test-detection test-backend \
        test-firmware test-frontend e2e lint vectors firmware-sync enclosure wiring bom openapi api-types storybook

help:
	@grep -E '^#   make' Makefile | sed 's/^#   //'

dev:
	@if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then \
		echo "▶ Docker found: backend, frontend, postgres, mosquitto, mailpit"; docker compose up --build; \
	else \
		echo "▶ Docker not found: local dev (SQLite, HTTP ingest, no MQTT broker)"; ./scripts/dev-local.sh; \
	fi

$(VENV)/bin/activate:
	python3 -m venv $(VENV)

install-py: $(VENV)/bin/activate
	$(PIP) install -q --upgrade pip
	$(PIP) install -q -e "backend[dev]"

install-js:
	$(NPM) ci --no-audit --no-fund || $(NPM) install --no-audit --no-fund

install: install-py install-js

backend:
	mkdir -p .data
	cd backend && STILLHOT_DATABASE_URL=sqlite:///../.data/stillhot.db STILLHOT_SIM_AUTOSTART=true \
		../$(VENV)/bin/uvicorn app.main:app --reload --reload-dir app --port 8000

frontend:
	$(NPM) run dev

sim:
	cd backend && ../$(PY) -m app.cli sim --speed $${SPEED:-20}

vectors:
	$(PY) shared/vectors/build_vectors.py

firmware-sync:
	$(PY) scripts/sync_firmware.py

test: test-detection test-backend test-firmware test-frontend

test-detection:
	$(PY) -m pytest shared/tests -q -p no:asyncio

test-backend:
	cd backend && ../$(PY) -m pytest -q --cov=app/services --cov-report=term-missing --cov-fail-under=85

test-firmware:
	$(PY) scripts/sync_firmware.py --check
	$(PY) -m pytest firmware/tests -q -p no:asyncio

test-frontend:
	$(NPM) run test

e2e:
	$(NPM) run e2e:install
	$(NPM) run e2e

e2e-demo:
	$(NPM) run e2e:install
	$(NPM) run e2e:demo

demo-data:
	$(PY) scripts/export_demo_data.py

lint:
	cd backend && ../$(VENV)/bin/ruff check app tests && ../$(VENV)/bin/ruff format --check app tests && ../$(VENV)/bin/mypy app
	$(VENV)/bin/ruff check shared firmware scripts hardware/enclosure --select E,F,W --ignore E501
	$(NPM) run lint
	$(NPM) run typecheck

enclosure:
	$(PY) hardware/enclosure/enclosure.py

wiring:
	$(PY) scripts/gen_wiring.py

bom:
	cd frontend && node scripts/bom-to-json.mjs

openapi:
	cd backend && ../$(PY) -m app.cli openapi
	$(PY) scripts/gen_api_docs.py

api-types: openapi
	$(NPM) run gen:api

storybook:
	$(NPM) run storybook

vapid:
	cd backend && ../$(PY) -m app.cli vapid
