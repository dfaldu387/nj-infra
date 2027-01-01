# N J INFRA: website and construction ERP

A public website and a construction management ERP for N J INFRA PVT. LTD. in one application. The ERP also manages the website content.

## Run it

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env    # skip if .env already exists; then set DEMO_PASSWORD (10+ characters)
npm run build
npm start
```

| | Address |
|---|---|
| Website | http://localhost:4100 |
| ERP | http://localhost:4100/erp |

The first start creates an embedded PostgreSQL database in `server/.data` and fills it with sample data. On the sign-in page, choose a role under "Explore as a role"; no password is needed in demo mode.

For development, `npm run dev` starts the API on 4100 and the client with live reload on http://localhost:5180. The port is set by `PORT` in `.env`.

| Command | Purpose |
|---|---|
| `npm run typecheck` | Type checks client and server |
| `npm test` | Security, workflow and screen coverage tests, on an in-memory database |
| `npm run db:seed` | Loads the sample data into an empty database |
| `npm run db:reset` | Starts again with fresh sample data (embedded database only); the old data is kept in `server/.data-backup-*` |
| `npm run db:schema` | Writes the SQL schema to `server/db/schema.sql` |
| `npm run db:setup` | Creates the schema on the server named in `DATABASE_URL` |

Stop the app before `db:seed` or `db:reset`. Both need `DEMO_MODE=true` and a `DEMO_PASSWORD` in `.env`.

## How it is organised

```
shared/   Resource definitions, navigation, roles, validation (used by both sides)
server/   Express API, database, approvals, ledger, reports, file storage
client/   React app: src/site (website), src/erp (ERP), src/ui (design system)
```

Each record type is described once in `shared/src/resources-*.ts`. That definition creates the database table, validation, permissions, list, form and detail view. Add a field there and it appears in all of them; an existing database also needs the matching column added. `shared/src/nav.ts` maps screens to modules.

## Before going live

1. Set `DEMO_MODE=false`. This turns off sample data and one-click sign-in.
2. Set `DATABASE_URL` to an empty PostgreSQL database, set `ADMIN_EMAIL`, review `server/db/schema.sql`, then run `npm run db:setup`. The app never changes a PostgreSQL server by itself.
3. Set `NODE_ENV=production` and `SECURE_COOKIES=true`, and serve it over HTTPS behind a reverse proxy.
4. In the ERP under Website CMS, add contact details and replace sample projects, testimonials, client names and stock photographs.
5. Schedule database backups.

## Demonstration only

Shown and labelled in the interface, but not connected to a real service: email delivery, SMS, WhatsApp Business alerts, biometric devices, Tally, GST e-invoicing and portal filing. Importing a BOQ from PDF stores the file but does not read its items; Excel and CSV import are fully working.

## Running one copy at a time

The embedded database can be open in only one copy of the app. Use either `npm run dev` or `npm start`, not both; a second copy stops with a message. `server/.data.lock` is that lock and is cleared automatically after a crash. A real PostgreSQL server has no such limit.
