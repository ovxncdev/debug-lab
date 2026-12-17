# DebugLab

A small EV charging station dashboard for hands-on troubleshooting practice.
FastAPI backend with in-memory synthetic data (2,000 stations) and a React + TypeScript + Vite
frontend using Tabler and TanStack Query.

Each tab in the app is an independent scenario with exactly one deliberate problem.

| Tab | Reported symptom |
|-----|------------------|
| 1 · Slow station list | The table takes seconds to appear and searches are sluggish, though only 25 rows show. |
| 2 · Laggy search | The API is fast, but typing in the filter stutters and the page feels heavy. Capped at 1,000 rows. |
| 3 · Stats out of sync | After a status change, the row updates but the statistics cards don't. |

Use **Reset data** in the top bar to restore the original seeded data between attempts.

## Requirements

- Python 3.11+
- Node.js 20+
- Chrome or Edge with the React Developer Tools extension

## Run (two PowerShell windows)

Backend:

```powershell
cd D:\Projects\DebugLab\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

Frontend:

```powershell
cd D:\Projects\DebugLab\frontend
npm install
npm run dev
```

Open http://localhost:5173. API docs: http://127.0.0.1:8000/docs

## Project layout

```
backend/main.py              FastAPI app and in-memory data
frontend/src/api.ts          fetch helpers
frontend/src/components/     shared UI (stats cards, table, search, status controls)
frontend/src/labs/           one file per scenario
```
