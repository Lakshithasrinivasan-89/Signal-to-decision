# REST API Documentation

All endpoints are served under `/api` and return consistent JSON:
```json
{ "success": true, "data": ... }
```
Errors return appropriate 4xx/5xx HTTP status codes without leaking stack traces:
```json
{ "success": false, "error": { "code": "...", "message": "..." } }
```

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Create organization, user, and default product; sets HTTP-only JWT cookie.
- `POST /api/auth/login` — Authenticate email + bcrypt password; sets HTTP-only JWT cookie (rate-limited).
- `POST /api/auth/logout` — Clear authentication cookie.
- `GET /api/auth/me` — Return currently authenticated user profile and organization.

## Products & Dashboard (`/api/products`)
- `GET /api/products` — List products the authenticated user holds membership for within their organization.
- `POST /api/products` — Create a new product workspace.
- `GET /api/products/:id` — Product details and entity counts.
- `GET /api/products/:id/dashboard` — Computed KPIs, feedback trend, top clusters, funnel, top 5 opportunities, and recent decisions. Supports `startDate`, `endDate`, `source`, `sentiment`, `category`.

## Feedback & NLP Clustering (`/api/feedback`)
- `POST /api/feedback/preview` — Preview uploaded CSV headers and first 10 rows.
- `POST /api/feedback/import` — Validate, clean, deduplicate, and ingest feedback CSV with column mapping.
- `GET /api/feedback` — Paginated, searchable, filterable feedback list + sentiment distribution.
- `GET /api/feedback/:id` — Inspect individual feedback record.
- `GET /api/feedback/clusters` — List clusters with representative comments, keywords, confidence, and linked features.
- `POST /api/feedback/clusters/analyze` — Run Python FastAPI NLP clustering + sentiment pipeline.
- `PATCH /api/feedback/clusters/:id` — Rename or mark cluster irrelevant.
- `POST /api/feedback/clusters/merge` — Merge 2+ clusters into a unified cluster.
- `POST /api/feedback/clusters/:id/split` — Split feedback matching keywords into a new cluster.
- `GET /api/feedback/clusters/export` — Download cluster summary CSV.

## Product Usage Analytics (`/api/events/import`, `/api/analytics/*`)
- `POST /api/events/import` — Validate, deduplicate, and ingest event telemetry CSV.
- `GET /api/analytics/events` — Event explorer (volume, unique users, frequency/user, daily trends, area distribution).
- `GET /api/analytics/funnels` — List saved funnel definitions.
- `POST /api/analytics/funnels` — Compute ordered sequential funnel conversion, drop-offs, median inter-step times, comparison periods, and device segments.
- `GET /api/analytics/funnels/:id` — Evaluate a saved funnel definition.
- `GET /api/analytics/cohorts` — Weekly first-activity cohort subsequent activity matrix.

## Problem Discovery (`/api/problems`)
- `GET /api/problems` — List problems with linked evidence and representative quotes.
- `POST /api/problems` — Create a problem (`UNVALIDATED` by default).
- `GET /api/problems/:id` — Full problem evidence provenance.
- `PATCH /api/problems/:id` — Update problem or submit `UNDER_REVIEW` (Analyst) / mark `VALIDATED` (PM only).
- `POST /api/problems/:id/evidence` — Attach `OBSERVED` or `INFERRED` evidence.

## Feature Opportunities & Prioritization (`/api/features`, `/api/prioritization`)
- `GET /api/features` / `POST /api/features` / `PATCH /api/features/:id`
- `POST /api/prioritization/run` (PM only) — Validate weights sum to 100%, normalize frequency, score & persist run.
- `GET /api/prioritization/runs` / `GET /api/prioritization/runs/:id`
- `POST /api/prioritization/sensitivity` — Compare baseline vs scenario weights (Spearman $\rho$, rank movement, sensitivity flags).
- `POST /api/prioritization/overrides` (PM only) — Record audited human rank override without overwriting system scores.

## Decision Log (`/api/decisions`) & Experiments (`/api/experiments`)
- `GET /api/decisions` / `GET /api/decisions/:id` / `POST /api/decisions` (PM) / `PATCH /api/decisions/:id` (PM)
- `GET /api/experiments` / `POST /api/experiments` (PM) / `POST /api/experiments/:id/evaluate` (PM)

## Recommendations & Shared Notifications (`/api/recommendations`, `/api/notifications`)
- `GET /api/recommendations` — List recommendations with linked problem evidence, AI scores, review notes, roadmap allocation, and outcome status.
- `POST /api/recommendations` — Create & AI-score a recommendation (`Frequency`, `Impact`, `Effort`, `Confidence`).
- `PATCH /api/recommendations/:id` — Author updates a `DRAFT` or `CHANGES_REQUESTED` recommendation.
- `POST /api/recommendations/:id/submit` — Submit recommendation for managerial review (notifies `PRODUCT_MANAGER`).
- `POST /api/recommendations/:id/review` (`PRODUCT_MANAGER` only) — `APPROVE`, `REJECT`, or `REQUEST_CHANGES`; supports manual priority override with mandatory justification and creates linked `ProductDecision` + `FeatureOpportunity` on approval.
- `PATCH /api/recommendations/:id/roadmap` (`PRODUCT_MANAGER` only) — Manage `roadmapQuarter`, `resourceAllocation`, and `outcomeStatus`.
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all` — Shared role/user notifications.

## Data Sources, Audit & Search (`/api/datasets`, `/api/analytics/report`, `/api/audit`, `/api/search`)
- `GET /api/datasets` / `GET /api/datasets/:id` / `POST /api/datasets/import` / `POST /api/datasets/:id/clean` / `POST /api/datasets/:id/reprocess` / `DELETE /api/datasets/:id` (PM)
- `GET /api/analytics/report` — Generate structured analytical summary report (JSON + Markdown).
- `GET /api/audit` / `GET /api/search`
