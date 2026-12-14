# System Architecture — Signal to Decision

## High-Level Architecture

```mermaid
flowchart LR
    User["Product Manager / Analyst (Browser)"] --> FE["React + Vite + TypeScript UI (:5173)"]
    FE -->|HTTP-Only Cookie JWT + REST JSON| BE["Node.js + Express + TypeScript API (:4000)"]
    BE -->|Prisma ORM| DB[("PostgreSQL 16 Database")]
    BE -->|HTTP JSON: NLP Clustering, Sentiment, Insights| AI["Python + FastAPI AI Service (:8000)"]
    AI -->|Optional LLM Grounded Call| LLM["OpenAI-Compatible LLM (Optional)"]
```

## Decision Intelligence Workflow

```mermaid
flowchart TD
    A["Raw CSV Feedback & Event Telemetry"] --> B["CSV Validation, Cleaning & Deduplication"]
    B --> C["NLP Embeddings & Clustering + Sentiment"]
    B --> D["Ordered Funnel & Cohort Activity Analysis"]
    C --> E["Problem Discovery & Evidence Provenance"]
    D --> E
    E --> F["Transparent Weighted Feature Prioritization"]
    F --> G["Sensitivity Analysis & Audited PM Overrides"]
    G --> H["Product Decision Log & Rejected Alternatives"]
    H --> I["A/B Z-Test & Quasi-Experimental Outcome Evaluation"]
```
