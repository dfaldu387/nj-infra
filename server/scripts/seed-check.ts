// Quick look at the seeded numbers. Run: npx tsx server/test/seed-check.ts
import { connect } from '../src/db/client'
import { setup } from '../src/db/setup'
import { balances, projectFinance, lowStock, aging } from '../src/analytics/queries'
import { today } from '../src/lib/http'
const db = await connect('memory://')
console.time('setup'); await setup(db); console.timeEnd('setup')
console.table((await projectFinance(db)).map((p) => ({ n: p.name.slice(0, 24), cv: p.contract_value / 1e7, bud: p.budget / 1e7, cost: +(p.cost / 1e7).toFixed(1), billed: +(p.billed / 1e7).toFixed(1), rec: +(p.received / 1e7).toFixed(1), prog: p.progress, behind: p.behind })))
const b = await balances(db, null, today())
console.table(b.map((x) => ({ c: x.account_code, n: x.name, cr: +(x.balance / 1e7).toFixed(2) })))
const s = (ns: string[]) => b.filter((x) => ns.includes(x.nature)).reduce((a, x) => a + x.balance, 0)
console.log('A - (L+E+I-X) =', s(['Asset']) - s(['Liability', 'Equity']) - s(['Income']) + s(['Expense']))
console.log('low', (await lowStock(db)).map((m) => `${m.name}:${m.qty}/${m.min_stock}`).join(', '))
for (const k of ['receivable', 'payable'] as const) console.log(k, (await aging(db, k)).reduce((a, x) => a + x.outstanding, 0) / 1e7)
console.log(await db.query(`SELECT status, count(*)::int n FROM approvals GROUP BY 1`), await db.query('SELECT count(*)::int n FROM vouchers'), await db.query('SELECT count(*) FILTER (WHERE q < -0.001)::int neg FROM (SELECT sum(qty) q FROM stock_moves GROUP BY material_id, warehouse_id) x'))
