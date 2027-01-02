import type { Queryable } from '../client'
import { fyOf, today } from '../../lib/http'
import { ins, resetCounters, table } from './util'

/** What differs between industries when a company starts. Everything stays editable. */
const PROFILE: Record<string, { vendors: string[][]; revenue: string; costs: [string, string, string, string, string] }> = {
  construction: { vendors: [['Materials', 'Cement, steel and other supplies'], ['Contractors', 'Outsourced work'], ['Services', 'Testing, hire and consultancy'], ['Transport', 'Haulage and logistics']], revenue: 'Contract Revenue', costs: ['Material Cost', 'Labour Cost', 'Subcontract Cost', 'Equipment & Fuel', 'Operating Overheads'] },
  food: { vendors: [['Raw Material', 'Grains, oils and spices'], ['Packaging', 'Pouches, film and cartons'], ['Transport', 'Distribution and haulage'], ['Services', 'Testing, maintenance and utilities']], revenue: 'Product Sales', costs: ['Raw Material Consumed', 'Production Wages', 'Job Work & Packing', 'Power & Fuel', 'Factory Overheads'] },
  furniture: { vendors: [['Raw Material', 'Board, timber and laminates'], ['Hardware', 'Fittings and accessories'], ['Transport', 'Dispatch and delivery'], ['Job Work', 'Polishing and upholstery']], revenue: 'Furniture Sales', costs: ['Raw Material Consumed', 'Workshop Wages', 'Job Work', 'Power & Machine Running', 'Factory Overheads'] },
  general: { vendors: [['Supplier', 'Goods suppliers'], ['Services', 'Service providers'], ['Transport', 'Logistics']], revenue: 'Sales Revenue', costs: ['Material Cost', 'Direct Wages', 'Outsourced Work', 'Power & Fuel', 'Operating Overheads'] },
}

/** Reference data every company needs, kept separately for each. Runs inside that company's context. */
export async function seedMasters(q: Queryable, co: { name: string; industry: string; city?: string | null; state?: string | null }) {
  resetCounters()
  const building = co.industry === 'construction', prof = PROFILE[co.industry] ?? PROFILE.general, city = co.city || 'Rajkot', state = co.state || 'Gujarat'
  const names = (xs: string[][]) => xs.map(([name, description]) => ({ name, description, status: 'Active' }))
  await ins(q, 'branches', table('name city state address is_head_office status', [['Head Office', city, state, `${city}, ${state}, India`, true, 'Active']]))
  const dep = await ins(q, 'departments', names([['Management', 'Direction, governance and approvals'], building ? ['Projects', 'Project delivery and planning'] : ['Production', 'Manufacturing and planning'], building ? ['Engineering', 'Design coordination, estimation and tendering'] : ['Product Development', 'New products, costing and samples'], ['Procurement', 'Sourcing, orders and vendor management'], ['Accounts & Finance', 'Accounts, taxation and treasury'], ['Human Resources', 'People, payroll and administration'], ['Stores', 'Warehousing and material control'], ['Quality & Safety', 'QA/QC and HSE'], building ? ['Plant & Machinery', 'Equipment, fleet and maintenance'] : ['Maintenance', 'Machines, utilities and fleet'], building ? ['Business Development', 'Client relations and new business'] : ['Sales & Distribution', 'Customers, orders and dispatch']]))
  const grade = (rows: [string, number, string][]) => rows.map(([name, d, g]) => [name, dep[d], g, 'Active'])
  await ins(q, 'designations', table('name department_id grade status', !building ? grade([['Director', 0, 'M1'], ['Factory Manager', 1, 'M2'], ['Production Supervisor', 1, 'S1'], ['Product Developer', 2, 'E2'], ['Purchase Manager', 3, 'E1'], ['Accounts Manager', 4, 'E1'], ['Accountant', 4, 'S1'], ['HR Manager', 5, 'E1'], ['Store Manager', 6, 'E2'], ['Quality Engineer', 7, 'E2'], ['Maintenance Technician', 8, 'S1'], ['Sales Manager', 9, 'E1'], ['Sales Executive', 9, 'S1']]) : [['Managing Director', dep[0], 'M1', 'Active'], ['Director', dep[0], 'M1', 'Active'], ['General Manager', dep[1], 'M2', 'Active'], ['Project Manager', dep[1], 'E1', 'Active'], ['Site Engineer', dep[1], 'E2', 'Active'], ['Planning Engineer', dep[1], 'E2', 'Active'], ['Estimation Engineer', dep[2], 'E2', 'Active'], ['Purchase Manager', dep[3], 'E1', 'Active'], ['Accounts Manager', dep[4], 'E1', 'Active'], ['Accountant', dep[4], 'S1', 'Active'], ['HR Manager', dep[5], 'E1', 'Active'], ['Store Manager', dep[6], 'E2', 'Active'], ['Quality Engineer', dep[7], 'E2', 'Active'], ['Safety Officer', dep[7], 'E2', 'Active'], ['Plant Manager', dep[8], 'E1', 'Active'], ['Business Development Manager', dep[9], 'E1', 'Active'], ['Site Supervisor', dep[1], 'S1', 'Active']]))
  await ins(q, 'vendor_categories', names(prof.vendors))

  const g = await ins(q, 'account_groups', table('name nature schedule', [['Cash & Bank', 'Asset', 'Current Assets'], ['Trade Receivables', 'Asset', 'Current Assets'], ['Tax Assets', 'Asset', 'Current Assets'], ['Fixed Assets', 'Asset', 'Fixed Assets'], ['Trade Payables', 'Liability', 'Current Liabilities'], ['Duties & Taxes', 'Liability', 'Current Liabilities'], ['Loans', 'Liability', 'Borrowings'], ['Equity', 'Equity', 'Shareholders’ Funds'], [prof.revenue, 'Income', 'Revenue from Operations'], ['Other Income', 'Income', 'Other Income'], ['Direct Costs', 'Expense', building ? 'Cost of Construction' : 'Cost of Goods Sold'], ['Indirect Costs', 'Expense', 'Administration & Finance']]))
  await ins(q, 'accounts', table('account_code name group_id kind status', [
    ['1000', 'Cash in Hand', g[0], 'Cash'], ['1010', 'Bank – Current Account', g[0], 'Bank'], ['1020', 'Bank – Second Account', g[0], 'Bank'], ['1100', 'Sundry Debtors', g[1], 'Receivable'], ['1200', 'GST Input Credit', g[2], 'Tax'], ['1210', 'TDS Receivable', g[2], 'Tax'],
    ['1500', 'Plant & Machinery', g[3], 'General'], ['1510', 'Vehicles', g[3], 'General'], ['1520', 'Accumulated Depreciation', g[3], 'General'], ['2000', 'Sundry Creditors', g[4], 'Payable'], ['2020', 'Retention Payable', g[4], 'Payable'], ['2100', 'GST Output Liability', g[5], 'Tax'], ['2110', 'TDS Payable', g[5], 'Tax'],
    ['2200', 'Equipment Term Loan', g[6], 'General'], ['3000', 'Share Capital', g[7], 'General'], ['3100', 'Reserves & Surplus', g[7], 'General'], ['4000', prof.revenue, g[8], 'General'], ['4100', 'Other Income', g[9], 'General'],
    ['5000', prof.costs[0], g[10], 'General'], ['5100', prof.costs[1], g[10], 'General'], ['5200', prof.costs[2], g[10], 'General'], ['5300', prof.costs[3], g[10], 'General'], ['5400', prof.costs[4], g[10], 'General'],
    ['6000', 'Salaries & Benefits', g[11], 'General'], ['6100', 'Office & Administration', g[11], 'General'], ['6200', 'Interest & Bank Charges', g[11], 'General'], ['6300', 'Depreciation', g[11], 'General'],
  ].map((r) => [...r, 'Active'])))
  await ins(q, 'tax_rates', table('name type rate section applies_to status', [['GST 5%', 'GST', 5, 'Schedule I', 'Goods in the 5% slab'], ['GST 18%', 'GST', 18, 'Schedule III', 'Most goods and services'], ['TDS Contractors (Company)', 'TDS', 2, '194C', 'Contract and labour bills'], ['TDS Contractors (Individual)', 'TDS', 1, '194C', 'Individual and HUF contractors'], ['TDS Professional Fees', 'TDS', 10, '194J', 'Consultancy'], ['TDS Rent of Machinery', 'TDS', 2, '194I', 'Equipment hire']].map((r) => [...r, 'Active'])))
  const y = +fyOf(today()).from.slice(0, 4)
  await ins(q, 'financial_years', [y - 1, y, y + 1].map((s) => ({ name: `${s}-${String(s + 1).slice(2)}`, start_date: `${s}-04-01`, end_date: `${s + 1}-03-31`, is_current: s === y, status: s < y ? 'Closed' : 'Open' })))

  const role = Object.fromEntries((await q.query('SELECT id, name FROM roles')).map((r) => [r.name, r.id]))
  await ins(q, 'approval_rules', table('type level role_id min_amount sla_days status', [
    ['Payment', 1, role['Accounts Manager'], 0, 1], ['Payment', 2, role['Company Director'], 1000000, 2], ['Expense', 1, role['Accounts Manager'], 0, 2], ['Leave Request', 1, role['HR Manager'], 0, 2],
  ].map((r) => [...r, 'Active'])))

  const settings: Record<string, unknown> = {
    company: !building ? { name: co.name, tagline: null, about: null, address: `${city}, ${state}, India`, city, state, cin: null, gstin: null, pan: null } : { name: co.name, tagline: 'Building the foundations of tomorrow', about: 'N J INFRA PVT. LTD. is a construction and infrastructure company based in Rajkot, Gujarat. We plan, engineer and build for industry, commerce, communities and public infrastructure.', address: 'Rajkot, Gujarat, India', city: 'Rajkot', state: 'Gujarat', cin: null, gstin: null, pan: null },
    contact: { phone: null, email: null, careers_email: null, hours: 'Monday to Saturday, 9:30 AM to 6:30 PM', whatsapp_enabled: false, whatsapp: null, whatsapp_message: building ? 'Hello N J INFRA, I would like to discuss a project.' : null, linkedin: null, instagram: null, facebook: null, youtube: null },
    gst: { registration_type: 'Regular', state_code: '24', filing: 'Monthly', default_rate: 18, reverse_charge: true, einvoice: false },
    notifications: { approvals: true, enquiries: true, email_enabled: true, from_email: null },
    documents: { max_mb: 25, expiry_days: 30 },
  }
  for (const [k, v] of Object.entries(settings)) await q.query('INSERT INTO settings (key, value) VALUES ($1,$2)', [k, JSON.stringify(v)])
}
