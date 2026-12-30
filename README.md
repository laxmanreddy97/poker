# POKER LAB

> **Play. Think. Outsmart.**

A real-time, browser-based multiplayer **Texas Hold'em** platform built with React, TypeScript, Tailwind CSS, Framer Motion, Node.js, Express, and Socket.IO.

> **Disclaimer:** POKER LAB is strictly a **play-money** platform for friendly games and learning. It does not support real-money gambling, deposits, withdrawals, or monetary prizes.

---

## Features

- **Authoritative Multiplayer Texas Hold'em**
  - Server-side deck with cryptographically secure Fisher-Yates shuffling (`crypto.randomInt`)
  - Strict private card isolation (each player receives only their own hole cards; opponents receive hidden card metadata until showdown)
  - Full Texas Hold'em rules: heads-up & multi-player blind rotation, minimum raise rules (including non-reopening short all-in raises), side pots, split pots with odd-chip clockwise distribution, and automatic board runout when all remaining players are all-in
  - Session-token reconnection preserving seat, chips, and hole cards on transient disconnects
- **Six-Seat Private Rooms & Cross-Network Play**
  - Unique 6-character room codes & shareable invite links (`#/lobby?room=CODE`)
  - Configurable blinds (`5/10` default), starting stack (`1,000` default), turn timer, and optional auto-deal
  - Real-time room chat (sanitized, safe text rendering), game log, and hand history
- **Heuristic AI Opponents**
  - Three selectable profiles: **Conservative**, **Balanced**, and **Aggressive**
  - Explicitly labeled as **heuristic probability-based bots** (not GTO-certified strategies)
  - Preflop Chen hand-strength heuristic + fair postflop Monte Carlo equity estimator against random unknown hands
  - Clean `PokerAIStrategy` interface designed so a CFR solver can replace or supplement the heuristic bot without touching the UI or Socket.IO protocol (see [`server/src/ai/README.md`](server/src/ai/README.md))
- **Premium Casino-Inspired UI**
  - Dark charcoal aesthetic, deep emerald-green poker felt, champagne gold accents, layered chip graphics, realistic cards, and smooth Framer Motion animations
  - Fully responsive desktop and mobile layout with legal-action-only controls and raise slider + pot presets

---

## Architecture

```
pokerigi/
├── client/                  # React + Vite + TypeScript + Tailwind + Framer Motion (GitHub Pages)
│   ├── src/
│   │   ├── components/      # Navbar, PokerTable, PlayerSeat, PlayingCard, ChipStack, ActionControls, ChatPanel
│   │   ├── pages/           # HomePage, LobbyPage, TablePage
│   │   ├── services/        # Socket.IO client + session persistence, Web Audio sound effects
│   │   ├── store/           # React Context game state manager
│   │   └── types/           # Client protocol types
│   ├── .env.example
│   └── vite.config.ts
├── server/                  # Node.js + TypeScript + Express + Socket.IO (Render)
│   ├── src/
│   │   ├── poker/           # Deck, 5/6/7-card hand evaluator, side-pot calculator, state-machine engine
│   │   ├── ai/              # Pluggable PokerAIStrategy interface, equity estimator, heuristic bot
│   │   ├── rooms/           # Room lifecycle, 6-seat cap, reconnect tokens, bot turn loop
│   │   ├── sockets/         # Zod validation, rate limiting, Socket.IO event handlers
│   │   ├── types/           # Shared authoritative game & protocol types
│   │   └── index.ts         # Express server, CORS, Helmet, /health endpoint
│   ├── tests/               # Unit + Socket.IO end-to-end integration tests (Vitest)
│   └── .env.example
├── .github/workflows/
│   └── deploy.yml           # Automatic GitHub Pages deployment for client/
├── render.yaml              # Render Blueprint for server/
└── package.json
```

---

## Local Development

### Prerequisites
- Node.js **20+** (LTS recommended)

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Files (Optional for local dev)
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```
For local development, leave `client/.env` unset (it automatically connects to `http://<hostname>:3001`) or set `VITE_SERVER_URL=http://localhost:3001`.

### 3. Start Backend & Frontend
In terminal 1:
```bash
npm run dev:server
```
In terminal 2:
```bash
npm run dev:client
```
Open **http://localhost:5173** in two browser tabs or incognito windows to test multiplayer locally.

### 4. Run Tests & Production Builds
```bash
npm test
npm run typecheck
npm run build
```

---

## Deployment

### Backend: Render (Free Web Service)
1. Push this repository to GitHub.
2. In [Render](https://render.com/), create a **New Web Service** connected to your repo (or use **Blueprint** to read `render.yaml`).
3. Configure:
   - **Root Directory:** `server`
   - **Build Command:** `npm ci --include=dev && npm run build` *(required so pinned `typescript@5.9.3` and `@types/*` install even with `NODE_ENV=production`)*
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
4. Set environment variables:
   - `NODE_ENV=production`
   - `CLIENT_ORIGIN=https://YOUR_USERNAME.github.io` *(no trailing slash; multiple origins can be comma-separated)*
5. Copy your public Render URL, e.g. `https://poker-lab-server.onrender.com`.

> Note: Render's free tier spins down after ~15 minutes of inactivity. The first request after idle takes ~20–40 seconds to wake up; the frontend connection indicator displays this status cleanly.

### Frontend: GitHub Pages
1. In your GitHub repository settings, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Go to **Settings → Secrets and variables → Actions → Variables** and add:
   - `VITE_SERVER_URL` = `https://YOUR-BACKEND.onrender.com` *(your Render URL, no trailing slash)*
3. Push to `main` (or trigger **Actions → Deploy Frontend to GitHub Pages → Run workflow**).
4. Your app will be live at:
   `https://YOUR_USERNAME.github.io/YOUR_REPOSITORY/`

---

## Socket.IO Protocol Events

| Direction | Event | Purpose |
|---|---|---|
| Client → Server | `create_room` | Create a private room (optional practice bots & config) |
| Client → Server | `join_room` | Join room by code or reconnect with `sessionToken` |
| Client → Server | `leave_room` | Leave current room |
| Client → Server | `add_bot` / `remove_bot` | Host adds/removes heuristic AI players |
| Client → Server | `update_config` | Host updates blinds, stack, turn timer, auto-deal |
| Client → Server | `start_game` / `next_hand` | Start game or deal next hand |
| Client → Server | `player_action` | Submit validated `fold`, `check`, `call`, `bet`, `raise`, `all_in` |
| Client → Server | `chat_message` | Send room chat message (rate-limited, sanitized) |
| Server → Client | `game_state` | Player-isolated authoritative state snapshot |
| Server → Client | `hand_complete` | Completed hand summary & awards |
| Server → Client | `player_joined` / `player_left` | Roster updates |
| Server → Client | `player_disconnected` / `player_reconnected` | Connection state updates |
| Server → Client | `chat_message` | Broadcast sanitized chat/system message |
| Server → Client | `error` | Human-readable error message |

---

## Security Highlights
- Cryptographically secure shuffling (`crypto.randomInt`)
- Server-authoritative game engine; clients never report cards, balances, or winners
- Per-socket isolated `game_state` payloads (unrevealed hole cards never leave the server)
- Session tokens (`crypto.randomBytes(24)`) for safe seat recovery on reconnect
- Zod payload validation, per-socket event & chat rate limiting, Helmet security headers, and strict CORS origin allowlist

---

## Known Limitations & Future Improvements
- **In-memory storage:** Active rooms reset if the backend server restarts. Adding Redis or PostgreSQL persistence is a natural next step.
- **Heuristic AI:** Bots use fast probability heuristics (Chen formula + Monte Carlo simulation), not a GTO/CFR solver. The `PokerAIStrategy` interface allows swapping in a CFR engine later.
- **Future ideas:** Spectator mode, tournaments with escalating blind levels, player-run statistics, and custom card/table themes.
