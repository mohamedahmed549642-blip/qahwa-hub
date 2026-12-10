# Qahwa Hub ☕

Multi-tenant cafe management SaaS. One account owns a business (tenant); employees get role-based access (OWNER / MANAGER / CASHIER). Includes a POS with table service and product customization, receipt printing, inventory with recipe-linked stock deduction, expenses, and a sales dashboard. English/Arabic UI with full RTL support.

**Demo account:** `demo@wassally.com` / `Demo123!` (seeded with a full menu, inventory, and a week of orders)

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, PWA-ready |
| Backend | NestJS 10, TypeScript, JWT auth (access + refresh tokens) |
| Database | PostgreSQL 16 (portable copy bundled in `pgsql/`, gitignored), Prisma ORM |
| Receipts | Browser print — 80mm thermal layout on `/receipt/[id]` |

## Running locally (Windows)

Three terminals, in order:

**1. Database** (portable PostgreSQL already initialized in `pgsql/`):

```bat
cd D:\wassally
pgsql\bin\pg_ctl.exe -D pgsql\data -l pgsql\server.log start
```

Connection: `postgresql://postgres:wassally123@localhost:5432/wassally` (user `postgres`, password `wassally123`, database `wassally`). Copy `backend/.env.example` to `backend/.env` first.

**2. Backend** (port 4000):

```bat
cd D:\wassally\backend
npm install
npx prisma migrate deploy
npm run db:seed        (only needed once; demo data)
npm run build
node dist\src\main.js
```

**3. Frontend** (port 3000):

```bat
cd D:\wassally\frontend
npm install
npm run build
npm start
```

Open http://localhost:3000 and log in with the demo account, or register a new business. The login page also has a one-tap "Try demo account" button (dev convenience — remove before production).

> Docker alternative: `docker-compose.yml` provides a PostgreSQL service if you prefer that over the bundled portable binaries.

## Features

- **Auth & tenancy** — register creates account + business + OWNER membership; JWT access token (15m) with silent refresh; every query is scoped by `tenantId` from the token (never trusted from the client).
- **POS** (`/pos`) — order panel with item cards, table selection via floor-plan modal (free / open tabs with elapsed time), takeaway, product customization popup (option groups like Hot/Cold, Milk, Add-ons with extra prices), discount, live total. Stock is deducted automatically per product recipe.
- **Table service** — open a tab per table, add items over time (lines merge by product + options), settle with discount, cancel with stock restore.
- **Receipts** (`/receipt/[id]`) — 80mm thermal receipt layout with print button, open-tab banner, options text per line.
- **Orders** (`/orders`) — history with date filter, detail view with option chips, refund (restores stock).
- **Products** (`/products`) — categories, products with cost/price/photo/availability, recipe editor (links products to inventory items), option-groups manager.
- **Inventory** (`/inventory`) — stock items with low-stock alerts, movements (purchase / waste / adjustment).
- **Expenses** (`/expenses`) — categorized business expenses.
- **Employees** (`/employees`) — invite by email, change roles, deactivate (plan-limited).
- **Settings** (`/settings`) — business profile + subscription plans (STARTER 499 / PROFESSIONAL 899 / BUSINESS 1499 EGP).
- **Dashboard** (`/dashboard`) — today/week/month sales, order counts, avg order value, expenses, 7-day sales chart, top products, low-stock list.
- **Design system** — Minimalist Modern theme: Electric Blue gradient accent (#0052FF → #4D7CFF), Plus Jakarta Sans / Inter / Noto Sans Arabic dual-script typography, entrance animations, accent-tinted shadows.

## API overview

All routes under `http://localhost:4000/api`:

- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me`
- `GET|PATCH /tenants/me`, `GET|POST /tenants/me/subscription`, `GET|POST /tenants/me/employees`, `PATCH|DELETE /tenants/me/employees/:userId`
- `GET|POST /catalog/categories`, `PATCH|DELETE /catalog/categories/:id`, `GET|POST /catalog/products`, `PATCH|DELETE /catalog/products/:id`, `POST /catalog/products/:id/recipe`, `POST /catalog/products/:id/option-groups`, `DELETE /catalog/option-groups/:id`
- `POST|GET /orders`, `GET /orders/open-tables`, `GET /orders/:id`, `POST /orders/:id/items`, `POST /orders/:id/settle`, `POST /orders/:id/cancel`, `POST /orders/:id/refund`
- `GET|POST /inventory`, `PATCH|DELETE /inventory/:id`, `POST /inventory/:id/movements`, `GET /inventory/movements`
- `GET|POST /expenses`, `DELETE /expenses/:id`, `GET /expenses/categories`
- `GET /reports/dashboard`

## Project structure

```
backend/    NestJS app — prisma/schema.prisma (17 models), src/<module>/{controller,service,dto}
frontend/   Next.js app — src/app/(app)/<page>, src/lib (api client, auth context, i18n), src/components
pgsql/      Portable PostgreSQL 16 (binaries + data dir) — no installation needed (gitignored)
docker-compose.yml   PostgreSQL service for Docker users
smoke-test.mjs       End-to-end API test: `node smoke-test.mjs` (needs backend running)
```

## Notes

- The bundled `pgsql/` is a portable PostgreSQL 16.9 (EDB binaries) — no Windows service or installer required. To reset the database: stop the server, delete `pgsql/data`, re-run `initdb` as documented in PostgreSQL docs.
- Frontend API base URL defaults to `http://localhost:4000/api`; override with `NEXT_PUBLIC_API_URL`.
- Backend secrets live in `backend/.env` (rotate `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` before any real deployment).
- Before production: remove the demo fast-login button on the login page.