# N J GROUP: unified business management ERP

One Group. Multiple Businesses. Complete Control.

One ERP for every company in the group, plus the public website of N J INFRA. Each company has its own books, people, document numbers, settings and modules. Group accounts can compare companies side by side.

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
| ERP | http://localhost:4100/erp/business |

The first start creates an embedded PostgreSQL database in `server/.data` and fills it with sample data. On the sign-in page, choose a role under "Explore as a role"; no password is needed in demo mode.

For development, `npm run dev` starts the API on 4100 and the client with live reload on http://localhost:5180. The port is set by `PORT` in `.env`.

To open the original N J INFRA app on the same port, start it and set `ORIGINAL_APP_URL` in `.env` to its address. The group ERP stays at `/erp/business`; every other address shows the original app.

| Command | Purpose |
|---|---|
| `npm run typecheck` | Type checks client and server |
| `npm test` | Accounting, security, workflow and screen coverage tests, on an in-memory database |
| `npm run db:seed` | Loads the sample data into an empty database |
| `npm run db:reset` | Starts again with fresh sample data (embedded database only); the old data is kept in `server/.data-backup-*` |
| `npm run db:schema` | Writes the SQL schema to `server/db/schema.sql` |
| `npm run db:setup` | Creates the schema on the server named in `DATABASE_URL` |

Stop the app before `db:seed` or `db:reset`. Both need `DEMO_MODE=true` and a `DEMO_PASSWORD` in `.env`.

Tests can also run on a real PostgreSQL server: set `TEST_DATABASE_URL` to an empty database and run one test file, for example `npx tsx --test test/tenancy.test.ts` inside `server`.

## Accounts

The accounts module works like Tally: entry first, no charts on the opening page.

- **Entry.** F4 Contra, F5 Payment, F6 Receipt, F7 Journal, F8 Sales, F9 Purchase, from any accounts page. F2 goes to the date, Enter to the next field, Ctrl+S saves. Each voucher can have many lines, and the balancing amount and GST are filled in until you type your own.
- **Outstanding.** Receivable and payable, bill by bill, with due dates and days overdue. Receipts and payments settle the oldest bills first unless you choose otherwise; anything left stays on account.
- **Books.** Day book, ledgers, trial balance, cash and bank books. Every total opens down to its voucher. Income and expenses start again each April.
- **Rules.** Debit must equal credit (the database checks this too). A posted voucher can be changed or cancelled, never deleted: its number, lines and history stay. Drafts are listed and stay out of every total until posted. Invoices, bills, supplier payments, expenses and income post their own vouchers, which change only through that document.

The code is in `server/src/accounting` and `client/src/erp/modules/accounts`.

## Companies

| Term | Meaning |
|---|---|
| Group View | All companies at once. Lists show a Company column and are read-only; approvals can still be decided. |
| Open company | The one chosen in the top bar. New records always belong to it. Each browser tab keeps its own. |
| Group role | Group Owner, Group Master Admin, Group Finance Head. They reach every company. |
| Company role | All other roles. They reach the home company, plus companies given under Group console, Company access. |

Add companies and switch modules on or off under Group console, Companies. Nothing in the code depends on company names or how many there are.

**How companies are kept apart.** Every company record carries a `company_id`. Each request runs as a restricted database role limited to the open company, and PostgreSQL row-level security filters every read and blocks every write outside it (`server/src/db/tenant.ts`, `ddl.ts`). Links between records include the company, so a record cannot point at another company's supplier or account. `server/test/tenancy.test.ts` checks all of this.

**Combined figures** in Group View are company figures added together before intercompany elimination. They are not a consolidated financial statement.

**Databases from the single-company version** are refused at start-up and left unchanged. For a demonstration, run `npm run db:reset`. Real data needs a planned migration first.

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
4. Under Group console, Companies, enter GSTIN, PAN, CIN and logo for each company. In N.J. Infra under Website CMS, add contact details and replace sample projects, testimonials, client names and stock photographs.
5. Schedule database backups.

## Demonstration only

Shown and labelled in the interface, but not connected to a real service: email delivery, SMS, WhatsApp Business alerts, biometric devices, Tally, GST e-invoicing and portal filing. Importing a BOQ from PDF stores the file but does not read its items; Excel and CSV import are fully working.

## Running one copy at a time

The embedded database can be open in only one copy of the app. Use either `npm run dev` or `npm start`, not both; a second copy stops with a message. `server/.data.lock` is that lock and is cleared automatically after a crash. A real PostgreSQL server has no such limit.
