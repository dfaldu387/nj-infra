import { addDays } from '../../lib/http'
import type { Row } from '../client'
import type { Ctx } from './demo'
import { ins, table } from './util'

const r2 = (x: number) => Math.round(x * 100) / 100
const k = (x: number) => Math.round(x / 1000) * 1000
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** Share of cost by head for each type of work. */
const MIX: Record<string, number[]> = { road: [0.4, 0.13, 0.2, 0.2, 0.07], default: [0.47, 0.17, 0.22, 0.07, 0.07] }

/** Month-by-month contract activity. Every amount is posted to the ledger, so all reports agree. */
export async function seedFinance(c: Ctx) {
  const { q, R, t, projects, prj, acc, ven, day } = c
  const V: Row[] = [], invoices: Row[] = [], bills: Row[] = [], subBills: Row[] = [], payments: Row[] = []
  const post = (voucher_date: string, type: string, dr: string, cr: string, amount: number, x: Row = {}) => { if (amount > 0 && voucher_date <= t) V.push({ voucher_date, type, debit_account_id: acc[dr], credit_account_id: acc[cr], amount: r2(amount), status: 'Posted', reconciled: voucher_date < day(-20), narration: '', ...x }) }

  const first = projects.map((p) => p.start_date as string).filter((d) => d < t).sort()[0], open = addDays(first.slice(0, 8) + '01', -1)
  post(open, 'Journal', '1010', '3000', 25e7, { narration: 'Opening balance: share capital' })
  post(open, 'Journal', '1010', '3100', 9e7, { narration: 'Opening balance: reserves' })
  post(open, 'Journal', '1500', '2200', 14e7, { narration: 'Opening balance: plant financed by term loan' })
  post(open, 'Journal', '1510', '3100', 2.4e7, { narration: 'Opening balance: vehicles' })
  post(addDays(open, 3), 'Contra', '1020', '1010', 8e7, { narration: 'Transfer to project account' })
  post(addDays(open, 3), 'Contra', '1000', '1010', 1.2e7, { narration: 'Cash withdrawn for site imprest' })

  const suppliers = ['Shree Cement Traders', 'Western TMT & Steel', 'Girnar Stone Quarry', 'Ecoblock AAC Industries', 'Volt Electricals', 'AquaFlow Pipes', 'ChemBond Solutions']
  const custName = Object.fromEntries((await q.query('SELECT id, name FROM customers')).map((x) => [x.id, x.name])), venName = Object.fromEntries((await q.query('SELECT id, name FROM vendors')).map((x) => [x.id, x.name]))
  const wo: Row[] = [], woOf: number[] = []
  const subs = ['Patel RCC Contractors', 'Skyline PEB Systems', 'BlackTop Road Works', 'Marutinandan Masonry Works', 'Skyline PEB Systems', 'BlackTop Road Works', 'Patel RCC Contractors', 'Skyline PEB Systems', 'Patel RCC Contractors', 'Patel RCC Contractors', 'DryShield Waterproofing', 'Patel RCC Contractors']
  projects.forEach((p, i) => { if (p.progress > 0) { woOf[i] = wo.length; wo.push({ scope: `${['RCC frame and shuttering', 'PEB supply and erection', 'Pavement layers and structures', 'Masonry, plaster and finishing', 'Structural steel and roofing', 'Pile and pier works', 'Foundation package', 'Insulated panel works', 'Water-retaining structures', '', 'Facade waterproofing', ''][i]}`, type: 'To Subcontractor', vendor_id: ven[subs[i]], project_id: prj[i], value: k(p.contract_value * 0.19), issued_on: addDays(p.start_date, 20), complete_by: addDays(p.end_date, -30), progress: p.progress, status: p.progress === 100 ? 'Completed' : 'In Progress' }) } })
  wo.push(...[0, 2, 3, 4].map((i) => ({ scope: `Main works: ${projects[i].name}`, type: 'From Client', project_id: prj[i], value: projects[i].contract_value, issued_on: addDays(projects[i].start_date, -15), complete_by: projects[i].end_date, progress: projects[i].progress, status: 'In Progress' })))
  const woIds = await ins(q, 'work_orders', wo)

  for (const [i, p] of projects.entries()) {
    if (!p.progress) continue
    // Spread earned value over the months worked, with a slow start and a taper at the end.
    const months: string[] = [], end = p.end_date < t ? p.end_date : t
    for (let d = new Date(p.start_date.slice(0, 7) + '-01T00:00:00Z'); d.toISOString().slice(0, 10) <= end; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 7))
    const w = months.map((_, m) => R.near(0.35 + Math.min(1, m / 4) * (p.progress === 100 ? Math.min(1, (months.length - m) / 4) : 1), 0.13)), total = w.reduce((a, b) => a + b, 0)
    const earned = (p.contract_value * p.progress) / 100, ratio = { Delayed: 0.925, 'On Hold': 0.95 }[p.status as string] ?? R.near(0.845, 0.02), mix = MIX[[2, 5].includes(i) ? 'road' : 'default']
    months.forEach((mth, m) => {
      const value = k((earned * w[m]) / total), on = (dd: number) => `${mth}-${String(dd).padStart(2, '0')}`, cost = value * ratio * R.near(1, 0.05), ref = { project_id: prj[i] }
      // Client invoice: raised on the 24th; the current month may not be due yet.
      if (on(24) <= t && value > 0) {
        const tax = r2(value * 0.18), due = addDays(on(24), [30, 30, 60, 45, 30, 60, 30, 30, 60][i] ?? 45), gross = value + tax, party = custName[p.customer_id]
        const age = Math.round((Date.parse(t) - Date.parse(due)) / 864e5), paid = age > 25 || (age > 0 && R.next() > 0.4) ? gross : age > -12 && R.next() > 0.6 ? k(gross * 0.5) : 0
        const code = `INV-${String(invoices.length + 1).padStart(4, '0')}`
        invoices.push({ code, customer_id: p.customer_id, project_id: prj[i], description: `RA bill ${m + 1}: ${MONTHS[+mth.slice(5) - 1]} ${mth.slice(0, 4)}`, invoice_date: on(24), due_date: due, taxable: value, tax_amount: tax, received_amount: paid, status: paid >= gross ? 'Paid' : paid ? 'Partially Paid' : due < t ? 'Overdue' : 'Sent' })
        post(on(24), 'Sales', '1100', '4000', value, { ...ref, party, reference: code, narration: `Invoice ${code}` }); post(on(24), 'Sales', '1100', '2100', tax, { ...ref, party, reference: code, narration: `Output GST on ${code}` })
        const rd = addDays(due, R.int(-4, 16)); post(rd <= t ? rd : t, 'Receipt', R.next() > 0.82 ? '1020' : '1010', '1100', paid, { ...ref, party, reference: code, narration: `Receipt against ${code}` })
      }
      // Two supplier bills a month.
      for (const [n, dd] of [8, 19].entries()) {
        const d = on(dd); if (d > t) continue
        const s = ven[suppliers[(i + m + n * 2) % suppliers.length]], taxable = k(cost * mix[0] * (n ? 0.45 : 0.55)), tax = r2(taxable * 0.18), gross = taxable + tax, due = addDays(d, 45), old = addDays(due, 6) < t, paid = old ? gross : due < t && R.next() > 0.5 ? k(gross * 0.6) : 0
        const code = `PB-${String(bills.length + 1).padStart(4, '0')}`, party = venName[s]
        bills.push({ code, bill_no: `S/${mth.slice(2, 4)}${mth.slice(5)}/${R.int(100, 999)}`, vendor_id: s, project_id: prj[i], bill_date: d, due_date: due, taxable, tax_amount: tax, paid_amount: paid, status: paid >= gross ? 'Paid' : paid ? 'Partially Paid' : 'Unpaid' })
        post(d, 'Purchase', '5000', '2000', taxable, { ...ref, party, reference: code, narration: `Purchase bill ${code}` }); post(d, 'Purchase', '1200', '2000', tax, { ...ref, party, reference: code, narration: `Input GST on ${code}` })
        if (paid) { const pd = addDays(due, 2) <= t ? addDays(due, 2) : t; payments.push({ vendor_id: s, bill: bills.length - 1, project_id: prj[i], paid_on: pd, amount: paid, mode: paid > 2e6 ? 'RTGS' : 'NEFT', reference: `UTR${R.int(10000000, 99999999)}`, status: 'Paid' }); post(pd, 'Payment', '2000', '1010', paid, { ...ref, party, reference: code, narration: `Payment to ${party}` }) }
      }
      if (on(6) <= t) post(on(6), 'Payment', '5100', '1010', k(cost * mix[1]), { ...ref, party: 'Labour contractors', narration: `Labour wages, ${MONTHS[+mth.slice(5) - 1]}` })
      if (on(20) <= t) {
        const gross = k(cost * mix[2]), retention = k(gross * 0.05), tds = k(gross * 0.02), vId = ven[subs[i]], paid = addDays(on(20), 30) <= t, code = `SCB-${String(subBills.length + 1).padStart(4, '0')}`, party = venName[vId]
        subBills.push({ code, bill_no: `SC-${i + 1}/${m + 1}`, work_order_id: woIds[woOf[i]], vendor_id: vId, project_id: prj[i], bill_date: on(20), gross, retention, tds, status: paid ? 'Paid' : 'Approved' })
        const x = { ...ref, party, reference: code }
        post(on(20), 'Purchase', '5200', '2000', gross - retention - tds, { ...x, narration: `Subcontract bill ${code}` }); post(on(20), 'Purchase', '5200', '2020', retention, { ...x, narration: `Retention on ${code}` }); post(on(20), 'Purchase', '5200', '2110', tds, { ...x, narration: `TDS on ${code}` })
        if (paid) post(addDays(on(20), 30), 'Payment', '2000', '1020', gross - retention - tds, { ...x, narration: `Payment of ${code}` })
      }
      if (on(15) <= t) post(on(15), 'Payment', '5300', '1010', k(cost * mix[3]), { ...ref, party: 'Plant and fuel', narration: 'Equipment hire, fuel and repairs' })
      if (on(12) <= t) post(on(12), 'Payment', '5400', m % 4 === 0 ? '1000' : '1010', k(cost * mix[4] * (m % 4 === 0 ? 0.1 : 1)), { ...ref, party: 'Site imprest', narration: 'Site overheads' })
    })
  }

  // Head office: salaries, administration, interest, depreciation, GST and TDS settlement.
  for (let d = new Date(open.slice(0, 7) + '-01T00:00:00Z'); ; ) {
    d.setUTCMonth(d.getUTCMonth() + 1)
    const mth = d.toISOString().slice(0, 7); if (mth > t.slice(0, 7)) break
    post(`${mth}-01`, 'Payment', '6000', '1010', k(R.near(36e5, 0.03)), { narration: 'Head office salaries' })
    post(`${mth}-10`, 'Payment', '6100', '1010', k(R.near(7.4e5, 0.15)), { narration: 'Office rent, utilities and administration' })
    post(`${mth}-05`, 'Payment', '6200', '1010', k(9.8e5), { narration: 'Interest on term loan' }); post(`${mth}-05`, 'Payment', '2200', '1010', 18e5, { narration: 'Term loan instalment' })
    post(`${mth}-28`, 'Journal', '6300', '1520', 14.5e5, { narration: 'Depreciation for the month' })
    const prev = new Date(d); prev.setUTCMonth(prev.getUTCMonth() - 1); const pm = prev.toISOString().slice(0, 7)
    const sum = (a: string, side: 'debit' | 'credit', types: string[]) => V.filter((v) => v.voucher_date.startsWith(pm) && v[`${side}_account_id`] === acc[a] && types.includes(v.type)).reduce((x, v) => x + v.amount, 0)
    const out = sum('2100', 'credit', ['Sales']), inp = sum('1200', 'debit', ['Purchase'])
    post(`${mth}-20`, 'Journal', '2100', '1200', Math.min(out, inp), { narration: `GST input set-off for ${pm}` }); post(`${mth}-20`, 'Payment', '2100', '1010', out - inp, { narration: `GST paid for ${pm}` })
    post(`${mth}-07`, 'Payment', '2110', '1010', sum('2110', 'credit', ['Purchase']), { narration: `TDS deposited for ${pm}` })
  }
  // Keep the cash and project accounts funded from the current account.
  const topUp = (code: string, floor: number, amount: number) => {
    let bal = 0; const id = acc[code], add: Row[] = []
    for (const v of [...V].sort((a, b) => a.voucher_date.localeCompare(b.voucher_date))) { bal += v.debit_account_id === id ? v.amount : v.credit_account_id === id ? -v.amount : 0; if (bal < floor) { add.push({ voucher_date: v.voucher_date, type: 'Contra', debit_account_id: id, credit_account_id: acc['1010'], amount, status: 'Posted', reconciled: v.voucher_date < day(-20), narration: code === '1000' ? 'Cash withdrawn for site imprest' : 'Transfer to project account' }); bal += amount } }
    V.push(...add)
  }
  topUp('1000', 2e5, 15e5); topUp('1020', 2e6, 3e7)

  const extras: Row[] = table('received_on description category project_id amount received_from status', [[day(-96), 'Sale of steel scrap', 'Scrap Sale', prj[0], 485000, 'Scrap dealer', 'Received'], [day(-52), 'Excavator hired out', 'Equipment Hire', null, 320000, 'Local contractor', 'Received'], [day(-21), 'Interest on fixed deposit', 'Interest', null, 214000, 'Bank', 'Received'], [day(12), 'Insurance claim: pump damage', 'Insurance Claim', prj[2], 640000, 'Insurer', 'Expected']])
  await ins(q, 'incomes', extras)
  for (const e of extras) if (e.status === 'Received') post(e.received_on, 'Receipt', '1010', '4100', e.amount, { project_id: e.project_id, party: e.received_from, narration: e.description })

  const invIds = await ins(q, 'client_invoices', invoices), billIds = await ins(q, 'purchase_bills', bills)
  await ins(q, 'subcontractor_bills', subBills)
  await ins(q, 'vendor_payments', [...payments.sort((a, b) => a.paid_on.localeCompare(b.paid_on)).map(({ bill, ...p }) => ({ ...p, bill_id: billIds[bill] })), { vendor_id: ven['Western TMT & Steel'], project_id: prj[3], paid_on: day(3), amount: 1845000, mode: 'RTGS', status: 'Draft' }, { vendor_id: ven['HeavyLift Equipment Hire'], project_id: prj[2], paid_on: day(2), amount: 685000, mode: 'NEFT', status: 'Draft' }])
  V.sort((a, b) => a.voucher_date.localeCompare(b.voucher_date))
  await ins(q, 'vouchers', V)

  // ───────────── Budgets, contracts, RA bills
  const heads = ['Material', 'Subcontract', 'Labour', 'Equipment', 'Site Overheads', 'Contingency']
  await ins(q, 'project_budgets', projects.flatMap((p, i) => { const s = [2, 5].includes(i) ? [0.39, 0.2, 0.13, 0.19, 0.06, 0.03] : [0.46, 0.21, 0.165, 0.07, 0.065, 0.03]; return heads.map((head, h) => ({ project_id: prj[i], head, amount: k(p.budget * s[h]), remarks: 'Based on approved BOQ', status: p.status === 'Planning' ? 'Draft' : 'Approved' })) }))
  const con = await ins(q, 'contracts', [...projects.map((p, i) => ({ title: `Main contract: ${p.name}`, type: 'Client', customer_id: p.customer_id, project_id: prj[i], value: p.contract_value, retention_pct: 5, advance_pct: 10, signed_on: addDays(p.start_date, -25) < t ? addDays(p.start_date, -25) : null, valid_until: addDays(p.end_date, 365), dlp_months: 12, status: p.progress === 100 ? 'Completed' : p.status === 'Planning' ? 'Draft' : 'Active' })), ...[0, 1, 2, 3, 4].map((i) => ({ title: `Subcontract: ${wo[i].scope}`, type: 'Subcontract', vendor_id: wo[i].vendor_id, project_id: prj[i], value: wo[i].value, retention_pct: 5, advance_pct: 5, signed_on: wo[i].issued_on, valid_until: wo[i].complete_by, dlp_months: 12, status: 'Active' }))])
  const raItems: [string, string, number, number][] = [['Reinforced cement concrete M30 in beams and slabs', 'Cum', 7850, 0.34], ['TMT reinforcement Fe550D, cut, bent and placed', 'MT', 78500, 0.36], ['Formwork to slabs, beams and columns', 'Sqm', 540, 0.18], ['AAC block masonry 200 mm in CM 1:6', 'Cum', 6250, 0.12]]
  const raRoad: [string, string, number, number][] = [['Embankment with approved material, compacted', 'Cum', 310, 0.22], ['Granular sub-base, Grade I', 'Cum', 2150, 0.26], ['Wet mix macadam', 'Cum', 2480, 0.27], ['Dense bituminous macadam', 'Cum', 9650, 0.25]]
  let n = 0
  for (const [i] of projects.entries()) {
    const list = invoices.map((x, j) => ({ ...x, id: invIds[j] }) as Row).filter((x) => x.project_id === prj[i]).slice(-4)
    for (const [j, inv] of list.entries()) {
      const final = projects[i].progress === 100 && j === list.length - 1, retention = k(inv.taxable * 0.05), status = final || j < list.length - 2 ? 'Paid' : j === list.length - 1 ? 'Submitted' : 'Certified'
      const lines = (([2, 5].includes(i) ? raRoad : raItems)).map(([description, unit, rate, share], x) => { const qty = Math.round(((inv.taxable * share) / rate) * 100) / 100, amount = r2(qty * rate); return { position: x + 1, description, unit, qty, rate, amount, tax_pct: 18, total: r2(amount * 1.18) } })
      const sub = r2(lines.reduce((a, l) => a + l.amount, 0)), gross = r2(lines.reduce((a, l) => a + l.total, 0)), adv = k(inv.taxable * 0.04)
      const [id] = await ins(q, 'ra_bills', [{ title: `${inv.description}`, type: final ? 'Final' : 'Running', project_id: prj[i], contract_id: con[i], bill_date: addDays(inv.invoice_date, -6), subtotal: sub, tax_amount: r2(gross - sub), total_amount: gross, retention, advance_recovery: adv, status }]); n++
      await ins(q, 'ra_bill_items', lines.map((l) => ({ ...l, parent_id: id })))
      await q.query('UPDATE client_invoices SET ra_bill_id = $2 WHERE id = $1', [inv.id, id])
      if (status !== 'Submitted') { await ins(q, 'retentions', [{ project_id: prj[i], ra_bill_id: id, amount: retention, released: final ? retention : 0, release_due: addDays(projects[i].end_date, 365), remarks: '5% of work done', status: final ? 'Released' : 'Held' }]); await ins(q, 'payment_certificates', [{ project_id: prj[i], ra_bill_id: id, certified_by: 'Client engineer', certified_on: addDays(inv.invoice_date, -1), amount: r2(gross - retention - adv), status: status === 'Paid' ? 'Paid' : 'Issued' }]) }
    }
  }
  await ins(q, 'advances', [0, 1, 2, 3, 4].map((i) => ({ project_id: prj[i], contract_id: con[i], type: 'Mobilisation', received_on: addDays(projects[i].start_date, 12), amount: k(projects[i].contract_value * 0.05), recovered: k(projects[i].contract_value * 0.05 * Math.min(1, projects[i].progress / 85)), guarantee_no: `BG/SAMPLE/${1001 + i}`, status: 'Active' })))
  await ins(q, 'variations', table('contract_id project_id title type amount time_impact raised_on justification status', [[con[0], prj[0], 'Additional basement ventilation shafts', 'Extra Item', 3850000, 12, day(-18), 'Fire authority requirement after drawing approval', 'Draft'], [con[2], prj[2], 'Culvert at Ch. 8+450 changed to box type', 'Quantity Change', 7400000, 21, day(-44), 'Revised hydrology by the authority', 'Approved'], [con[4], prj[4], 'Deeper machine foundation MF-07', 'Quantity Change', 1260000, 6, day(-9), 'Revised equipment loads', 'Draft'], [con[3], prj[3], 'Clubhouse finishes upgraded', 'Rate Change', 2250000, 0, day(-63), 'Client instruction', 'Approved'], [con[1], prj[1], 'Two additional dock levellers', 'Extra Item', 980000, 8, day(-30), 'Operational requirement', 'Rejected']]))
  await ins(q, 'measurements', [0, 1, 2, 3, 4, 7].flatMap((i) => table('description location nos length breadth depth unit status', [['RCC slab concrete', 'Level 4, Grid A–D', 1, 24.6, 18.2, 0.15, 'Cum', 'Certified'], ['Column concrete', 'Level 5, Grid 1–6', 14, 0.6, 0.6, 3.3, 'Cum', 'Checked'], ['Block masonry', 'Level 3, external walls', 1, 86.4, 0.2, 3, 'Cum', 'Recorded']]).map((x, j) => ({ ...x, project_id: prj[i], measured_on: day(-4 - j * 6 - i), measured_by: c.emp['Riddhi Pandya'], certified_by: x.status === 'Certified' ? 'Client engineer' : null }))))

  const ex = ['Site office electricity', 'Tea and refreshments', 'Survey consumables', 'Local transport', 'Drinking water tankers', 'Site signage printing', 'Security services', 'Generator diesel', 'Labour camp maintenance', 'Testing charges']
  await ins(q, 'expenses', Array.from({ length: 42 }, (_, i) => ({ expense_date: day(-i * 2 - 1), description: ex[i % ex.length], category: i % 5 === 4 ? 'Travel' : i % 7 === 6 ? 'Office' : 'Site Overheads', project_id: prj[i % 7], site_id: c.site[i % 9], amount: R.int(18, 620) * 100, paid_by: i % 3 ? 'Petty Cash' : 'Bank', status: i < 3 ? 'Draft' : i < 8 ? 'Approved' : 'Paid' })))
  const mn = (o: number) => { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + o); return d }
  await ins(q, 'tax_filings', [-4, -3, -2, -1, 0].flatMap((o) => { const m = mn(o), nx = mn(o + 1).toISOString().slice(0, 8), period = `${MONTHS[m.getUTCMonth()]} ${m.getUTCFullYear()}`; return [['GSTR-1', '11'], ['GSTR-3B', '20']].map(([return_type, dd]) => ({ return_type, period, due_on: nx + dd, filed_on: nx + dd < t ? addDays(nx + dd, -2) : null, liability: return_type === 'GSTR-3B' ? k(R.near(62e5, 0.2)) : null, acknowledgement: nx + dd < t ? `SAMPLE${R.int(100000, 999999)}` : null, status: nx + dd < t ? 'Filed' : 'Upcoming' })) }))
}
