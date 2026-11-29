# KANTOR AI — Source Snapshot (`Team Kreatif Agent AI Yazid`)

**Live application:** [kantor-kcsh.vercel.app](https://kantor-kcsh.vercel.app/)  
**Portfolio case study:** [porto-ayasi.vercel.app/en/work/kantor-ai](https://porto-ayasi.vercel.app/en/work/kantor-ai)

An interactive 3D multi-agent operations workspace combining a navigable Three.js virtual office with Vercel serverless APIs, a Telegram orchestration bot, and a local AI/MCP bridge.

> **Repository Status — Text-Only Source Snapshot (v3, 21 October 2026):**  
> This repository preserves the source code, architecture documents, and audit reports for KANTOR AI. Binary 3D/image assets (`.glb`, `.png`), `node_modules/`, build outputs (`dist/`), and all secrets (`.env`, API keys, bridge tokens) are **intentionally excluded**. To explore the fully rendered 3D office immediately, open the live deployment at [kantor-kcsh.vercel.app](https://kantor-kcsh.vercel.app/) in **Visitor Mode** (no login required).

## Problem & Motivation

Multi-agent workflows and large skill catalogs are typically hidden inside flat text logs, making it difficult to inspect agent specialization, track shared task queues, or tell real backend operations apart from idle UI animations.

KANTOR AI explores a spatial operations interface backed by real serverless endpoints while explicitly labeling **Real (`NYATA`)** backend operations vs. **Simulated (`SIMULASI`)** ambient 3D office movement.

## Architecture Overview

```text
Browser (Three.js r180 + Vite)
  ├── Static / Spatial Layer: 13 office zones, 14 agent characters, A* / state-machine ambient movement (SIMULASI)
  └── Live API Layer (Vercel Serverless — NYATA)
        ├── GET /api/health  ──► Relay & backend diagnostics
        └── POST /api/chat   ──► Primary: local kantor-bridge tunnel (bridge/bridge.py)
                             └── Fallback: Google Gemini API (configured via Vercel env)

Telegram Bot (backend-telegram-bot/)
  └── Authoritative task/delegation writer (tasks.json / delegations.json) & orchestration loop
```

## Repository Structure

| Directory | Contents |
|---|---|
| `website-v3/` | Primary v3 web app source: `src/` (Three.js scene, behavior, state, UI, integration), `api/` (Vercel serverless `chat` & `health`), `public/data/`, `scripts/`, Vite/Vercel config, and `.env.example`. |
| `backend-telegram-bot/` | Python Telegram bot (`super_bot.py`, `super_agent_core.py`, `office_ops.py`, `delegation.py`) handling chat actions and multi-agent task delegation. |
| `bridge/` | Local HTTP bridge (`bridge.py`) connecting chat routing and local MCP tooling (auth `.token` excluded). |
| `asset-gen/` | Local 3D asset conversion helper (`glb_convert.py`, TripoSR image-to-GLB workflow). |
| `konektor-huggingface/` | Helper connector for Hugging Face Space 3D generation. |
| `skills/` | Agent skill catalog documentation (`CATALOG.md`). |
| `dokumen/` | Architecture specs, art direction, asset pipeline docs, model routing notes, and v3 audit reports. |
| `office3d/`, `kantor-bridge/` | Legacy v2 snapshot retained for architectural history prior to the `website-v3/` migration. |

For the full component inventory and known integration gaps, see [`README-AUDIT.md`](./README-AUDIT.md).

## Technology Stack

- **Frontend (`website-v3`):** Vanilla JavaScript (ES Modules), `three` (`0.180.0`), `vite` (`6.3.5`), `meshoptimizer`, `@gltf-transform/*`
- **Serverless Backend:** Vercel Functions (`/api/health`, `/api/chat`), Google Gemini API fallback
- **Automation & Local Bridge:** Python 3 (Telegram bot orchestration, local HTTP/MCP bridge)

## Local Inspection & Prerequisites

Because binary `.glb` furniture/character models are omitted from this text-only snapshot, building `website-v3/` locally requires supplying the corresponding `public/assets/*.glb` files and environment variables:

```bash
git clone https://github.com/AHMADYAZIDALFARISI/Kantor-AI-Backup.git
cd Kantor-AI-Backup/website-v3
cp .env.example .env.local   # Configure GEMINI_API_KEY and optional BRIDGE_URL / BRIDGE_TOKEN
npm ci
npm run dev
```

## Honest Boundaries & Limitations

- **Real vs. Simulated:** Live API telemetry (`/api/health`) and task/chat endpoints run against real infrastructure; 3D agent walking routines inside the office are visual simulations and are labeled accordingly in the UI.
- **Owner-gated live chat:** Public visitors can freely inspect rooms, agents, and status in Visitor Mode; live LLM chat and mutations are restricted behind owner authentication.
- **Snapshot scope:** This repository is a sanitized source backup rather than a self-contained binary distribution.

---

### Ringkasan (Bahasa Indonesia)

Snapshot kode sumber **KANTOR AI** ("Team Kreatif Agent AI Yazid") — ruang kerja operasi multi-agen 3D berbasis Three.js dan fungsi serverless Vercel yang berjalan live di [kantor-kcsh.vercel.app](https://kantor-kcsh.vercel.app/). Mencakup sumber `website-v3/`, bot Telegram (`backend-telegram-bot/`), jembatan lokal (`bridge/`), pipa aset 3D (`asset-gen/`), dan dokumen audit lengkap di `dokumen/`. Aset biner (`.glb`/`.png`), `node_modules/`, dan kredensial (`.env`, token, kunci API) sengaja dikecualikan.
