# Signal to Decision

**An AI-Assisted Product Intelligence System for Data-Driven Product Decisions**

Signal to Decision transforms scattered user feedback, interview observations, and product usage telemetry into evidence-backed problems, transparent weighted feature prioritization, sensitivity analyses, audited human overrides, product decisions, and statistically grounded experiment evaluations.

---

## Architecture & Documentation
- [System Architecture Diagram](docs/architecture.md)
- [Database ER Diagram](docs/database-er.md)
- [REST API Reference](docs/api.md)
- [Mathematical & Statistical Methodology](docs/methodology.md)

---

## Prerequisites
- **Node.js** >= 20 (tested on Node v25) & **npm** >= 10
- **Python** >= 3.11 (tested on Python 3.14) & **pip**
- **PostgreSQL** >= 15 (or Docker + Docker Compose)

---

## Environment Variables

### `backend/.env` (copy from `backend/.env.example`)
```env
NODE_ENV=development
PORT=4000
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/signal_to_decision?schema=public"
JWT_SECRET="replace-with-a-strong-random-32-char-secret-in-production"
COOKIE_SECRET="replace-with-another-strong-random-secret"
FRONTEND_URL="http://localhost:5173"
AI_SERVICE_URL="http://localhost:8000"
AI_SERVICE_TIMEOUT_MS=30000
```

### `ai-service/.env` (copy from `ai-service/.env.example`)
```env
PORT=8000
USE_SENTENCE_TRANSFORMERS=false
EMBEDDING_MODEL=all-MiniLM-L6-v2
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1
```

---

## Installation & Database Setup

### 1. Install Dependencies
Run each block from the repository root (`Signal to Ai`):

```powershell
# Backend
cd "backend"; npm install; cd ..

# Frontend
cd "frontend"; npm install; cd ..

# Python AI Service (already pre-installed in ai-service/.venv if cloned/setup locally)
cd "ai-service"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd ..
```

### 2. PostgreSQL Setup & Prisma Migrations
Ensure PostgreSQL is running and database `signal_to_decision` exists, then run:
```bash
cd backend
npx prisma generate
npx prisma migrate dev --name init
```

### 3. Seed the FlowDesk Synthetic Demo Dataset
```bash
cd backend
npm run prisma:seed
```
This seeds the synthetic **FlowDesk** workspace:
- **336 feedback records** (including **36 user interview observations**)
- **1,200+ product usage events** across 300 user journeys
- **7 semantic feedback clusters**
- **6 product problems** with observed & inferred evidence
- **8 feature opportunities**
- **1 baseline prioritization run** + **1 audited override**
- **5 product decisions** (with rejected alternatives)
- **3 experiments** (two evaluated A/B tests + one before/after benchmark)

---

## Demo Account Credentials

| Role | Email | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Product Manager** | `pm@flowdesk.io` | `FlowDeskPM!2026` | Full access: validate problems, save prioritization runs, record human overrides, create/approve decisions, launch & evaluate experiments, delete datasets. |
| **Product Analyst** | `analyst@flowdesk.io` | `FlowDeskAnalyst!2026` | Upload/clean CSVs, run NLP clustering, build funnels/cohorts, submit problems for review, run exploratory sensitivity analyses. |

---

## Starting Each Service (Local Development)

Open three terminals from the repository root:

1. **AI Service (`http://localhost:8000`)**:
```bash
cd ai-service
uvicorn app.main:app --reload --port 8000
```

2. **Backend API (`http://localhost:4000`)**:
```bash
cd backend
npm run dev
```

3. **React Frontend (`http://localhost:5173`)**:
```bash
cd frontend
npm run dev
```

---

## Running Automated Tests

### Backend Unit & Integration Tests (Vitest)
```bash
cd backend
npm test
```

### Python AI Service Tests (Pytest)
```bash
cd ai-service
pytest
```

### Frontend Production Build Check
```bash
cd frontend
npm run build
```

---

## Deploying with Docker Compose

1. Create a root `.env` file with production `POSTGRES_PASSWORD` and `JWT_SECRET`.
2. Build and start all services:
```bash
docker compose up --build -d
```
3. Run the initial seed inside the backend container (optional for demo):
```bash
docker compose exec backend npx tsx prisma/seed.ts
```
4. Access the application at `http://localhost:5173`.
