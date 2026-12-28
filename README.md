<img width="1865" height="850" alt="Screenshot 2026-12-28 225750" src="https://github.com/user-attachments/assets/8535e5c6-18d7-4463-853f-113a8ab41067" />
# EVOLearn AI

**Analyze. Reflect. Learn. Improve.**

EVOLearn AI is an autonomous, memory-based self-learning AI Data Analyst platform built for **PS07: AI Agents That Learn From Experience and Mistakes**. It analyzes uploaded CSV/XLSX/XLS datasets using deterministic math, validates its own results, identifies root causes, persists reusable lessons, retrieves past experiences on future runs, and measures verified improvements.

> **Transparency Note:** EVOLearn AI uses **memory-based adaptive learning** (persistent experience retrieval + rule validation + hybrid semantic/keyword search). It does not claim to retrain the underlying foundation model's weights.

## Features

- **7 Dedicated Pages**: Dashboard, New Analysis, Live Agent, Experience Memory, Learning Insights, Analytics, and Task History.
- **100% Real Data**: Zero hardcoded KPIs, fake logs, or fabricated charts. Empty databases show clean empty states until real datasets (or clearly labeled Demo Datasets) are analyzed.
- **Deterministic Analysis Engine**: All mathematical aggregations, data quality checks (duplicate IDs, missing values, invalid dates, currency/numeric formatting, negative values, outliers), and cleaning transformations execute deterministically on the backend while preserving raw uploaded files untouched.
- **Gemini AI Integration (`@google/genai`)**: Server-side Interactions API (`gemini-helium`) generates executive summaries, recommendations, and structured reflection lessons strictly from verified metrics, plus `gemini-embedding-2` vectors for semantic experience retrieval (with reliable keyword fallback).
- **Real-Time Live Agent Streaming**: Server-Sent Events (SSE) push actual backend events across the 9-stage pipeline (`User Task` -> `Dataset Validation` -> `Experience Retrieval` -> `Data Analysis` -> `Result Evaluation` -> `Reflection` -> `Learning` -> `Experience Memory` -> `Final Result`).
- **Persistent Database**: Automatically runs local SQLite (`data/evolearn.db`) with all 9 normalized tables. Also includes `/migrations/002_supabase_postgres_pgvector.sql` for optional Supabase PostgreSQL + `pgvector` deployment.

## Repeatable Hackathon Demo (PS07)

1. Navigate to **New Analysis** and click **Load Demo** on **Sales Q1 (Contains Duplicate IDs)** (`Demo Data · Step 1`).
2. Run in **Self-Learning** (or **Baseline Control**) mode and observe the **Live Agent** stream.
3. The backend detects 3 duplicate `transaction_id` records, flags the issue in **Result Evaluation**, reflects on the root cause, and stores a validated lesson in **Experience Memory**.
4. Return to **New Analysis**, click **Load Demo** on **Sales Q2 (Test Memory Reuse)** (`Demo Data · Step 2`), and run in **Self-Learning** mode.
5. Watch **Experience Retrieval** fetch the Q1 lesson, deduplicate repeated transaction IDs *before* summing revenue, verify the improved evaluation score, and log the measured dollar delta in **Learning Insights**.

## Local Development (Windows 11 / macOS / Linux)

```powershell
# 1. Install dependencies
npm install

# 2. Create .env from example and set GEMINI_API_KEY
copy .env.example .env

# 3. Start full-stack dev server (Express API + Vite frontend on port 3000)
npm run dev
```

Open `http://localhost:3000` in your browser.

## End-to-End Verification

```powershell
# Type-check frontend and backend
npm run lint

# Build production bundle
npm run build
```

## Database Migrations

- **SQLite (Active Default)**: `/migrations/001_sqlite_schema.sql` (applied automatically on server startup to `data/evolearn.db`).
- **Supabase PostgreSQL + pgvector (Optional Cloud)**: `/migrations/002_supabase_postgres_pgvector.sql`.
