#!/usr/bin/env bash
# Local dev without Docker: FastAPI on :8000 (SQLite, simulator auto-start) + Vite on :5173.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)
VENV=${VENV:-.venv}

if [ ! -x "$VENV/bin/uvicorn" ]; then
  echo "▶ Setting up Python environment in $VENV (first run only)"
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -q --upgrade pip
  "$VENV/bin/pip" install -q -e "backend[dev]"
fi
if [ ! -d frontend/node_modules ]; then
  echo "▶ Installing frontend dependencies (first run only)"
  npm --prefix frontend ci --no-audit --no-fund || npm --prefix frontend install --no-audit --no-fund
fi
mkdir -p .data

export STILLHOT_DATABASE_URL="sqlite:///$ROOT/.data/stillhot.db"
export STILLHOT_SIM_AUTOSTART="${STILLHOT_SIM_AUTOSTART:-true}"
export STILLHOT_SEED_DEMO=true

pids=()
cleanup() { echo; echo "▶ Stopping"; kill "${pids[@]}" 2>/dev/null || true; wait 2>/dev/null || true; }
trap cleanup INT TERM EXIT

(cd backend && "$ROOT/$VENV/bin/uvicorn" app.main:app --reload --reload-dir app --port 8000) &
pids+=($!)
npm --prefix frontend run dev -- --port 5173 --strictPort &
pids+=($!)

sleep 3
cat <<MSG

  StillHot is running (local mode, everything simulated)
  ───────────────────────────────────────────────────────
  App ........ http://localhost:5173
  Simulator .. http://localhost:5173/simulator?scenario=04-walked-away-and-left
  Family app . http://localhost:5173/app   (amina@example.com / stillhot-demo)
  API docs ... http://localhost:8000/docs

  Liven up the dashboard:  make sim      Stop: Ctrl-C
MSG
wait
