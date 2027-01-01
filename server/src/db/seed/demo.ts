import { ROLES } from '@shared'
import { addDays, fyOf, today } from '../../lib/http'
import type { Queryable, Row } from '../client'
import { seedFinance } from './demo-finance'
import { seedOperations } from './demo-operations'
import { ins, rng, table } from './util'

/** Shared ids passed between the demo seeders. All people, firms and figures are fictional. */
export interface Ctx { q: Queryable; R: ReturnType<typeof rng>; t: string; day: (n: number) => string; emp: Record<string, number>; empIds: number[]; cust: number[]; ven: Record<string, number>; prj: number[]; projects: Row[]; site: number[]; sites: Row[]; mat: Record<string, number>; materials: Row[]; wh: number[]; acc: Record<string, number>; users: Record<string, number> }
const L = 1e5, Cr = 1e7

export async function seedDemo(q: Queryable, passwordHash: string) {
  const R = rng(20260401), t = today(), day = (n: number) => addDays(t, n)
  const map = async (tb: string, k = 'name') => Object.fromEntries((await q.query(`SELECT id, ${k} AS k FROM ${tb}`)).map((r) => [r.k, r.id])) as Record<string, number>
  const dep = await map('departments'), des = await map('designations'), pc = await map('project_categories'), vc = await map('vendor_categories'), mc = await map('material_categories'), acc = await map('accounts', 'account_code'), role = await map('roles')
  await ins(q, 'branches', table('name city state address status', [['Ahmedabad Office', 'Ahmedabad', 'Gujarat', 'Ahmedabad, Gujarat (sample)', 'Active'], ['Jamnagar Project Office', 'Jamnagar', 'Gujarat', 'Jamnagar, Gujarat (sample)', 'Active']]))

  // ───────────── People
  const people: [string, string, string, number][] = [
    ['Nirav Jadeja', 'Management', 'Managing Director', 450000], ['Jigna Mehta', 'Management', 'Director', 380000], ['Harshad Vekariya', 'Projects', 'General Manager', 240000], ['Ketan Solanki', 'Projects', 'Project Manager', 165000], ['Bhavesh Rathod', 'Projects', 'Project Manager', 158000], ['Priyanka Dave', 'Projects', 'Project Manager', 162000], ['Mayur Chavda', 'Projects', 'Project Manager', 149000],
    ['Darshan Makwana', 'Projects', 'Site Engineer', 62000], ['Krupali Joshi', 'Projects', 'Site Engineer', 58000], ['Yash Gohil', 'Projects', 'Site Engineer', 54000], ['Ravi Parsana', 'Projects', 'Site Engineer', 60000], ['Hetal Vaghela', 'Projects', 'Site Engineer', 56000], ['Chirag Bhatti', 'Projects', 'Site Engineer', 52000],
    ['Sneha Trivedi', 'Projects', 'Planning Engineer', 72000], ['Amit Kothari', 'Engineering', 'Estimation Engineer', 78000], ['Riddhi Pandya', 'Engineering', 'Estimation Engineer', 66000], ['Manish Dobariya', 'Procurement', 'Purchase Manager', 118000], ['Foram Shah', 'Accounts & Finance', 'Accounts Manager', 125000], ['Jignesh Parekh', 'Accounts & Finance', 'Accountant', 46000], ['Nidhi Raval', 'Human Resources', 'HR Manager', 98000],
    ['Vijay Kansagara', 'Stores', 'Store Manager', 64000], ['Paresh Zala', 'Stores', 'Store Manager', 56000], ['Tejal Oza', 'Quality & Safety', 'Quality Engineer', 68000], ['Imran Sheikh', 'Quality & Safety', 'Safety Officer', 61000], ['Kalpesh Ajmera', 'Plant & Machinery', 'Plant Manager', 92000], ['Urvi Desai', 'Business Development', 'Business Development Manager', 112000],
    ['Sagar Bhalodia', 'Projects', 'Site Supervisor', 34000], ['Dipak Chauhan', 'Projects', 'Site Supervisor', 32000], ['Mehul Limbasiya', 'Projects', 'Site Supervisor', 33000], ['Pooja Nathwani', 'Accounts & Finance', 'Accountant', 42000], ['Rohan Sarvaiya', 'Projects', 'Site Engineer', 50000], ['Alpa Kanani', 'Human Resources', 'Accountant', 38000],
  ]
  const empIds = await ins(q, 'employees', people.map(([name, d, ds, salary], i) => ({ name, email: `${name.toLowerCase().replace(' ', '.')}@demo.njinfra.example`, phone: `+91 90000 ${String(10000 + i * 137).slice(0, 5)}`, department_id: dep[d], designation_id: des[ds], branch_id: 1, joined_on: day(-R.int(200, 2600)), salary, status: i === 12 ? 'On Leave' : i === 30 ? 'Notice Period' : 'Active' })))
  const emp = Object.fromEntries(people.map((p, i) => [p[0], empIds[i]]))
  const boss: Record<string, string> = { Director: 'Nirav Jadeja', 'General Manager': 'Jigna Mehta', 'Project Manager': 'Harshad Vekariya', 'Planning Engineer': 'Harshad Vekariya', 'Site Supervisor': 'Ketan Solanki' }
  const heads: Record<string, string> = { Management: 'Nirav Jadeja', Projects: 'Harshad Vekariya', Engineering: 'Amit Kothari', Procurement: 'Manish Dobariya', 'Accounts & Finance': 'Foram Shah', 'Human Resources': 'Nidhi Raval', Stores: 'Vijay Kansagara', 'Quality & Safety': 'Tejal Oza', 'Plant & Machinery': 'Kalpesh Ajmera', 'Business Development': 'Urvi Desai' }
  const pms = ['Ketan Solanki', 'Bhavesh Rathod', 'Priyanka Dave', 'Mayur Chavda']
  for (const [i, [name, d, ds]] of people.entries()) {
    if (i === 0) continue
    const m = boss[ds] ?? (ds === 'Site Engineer' ? pms[i % 4] : heads[d] === name ? 'Jigna Mehta' : heads[d])
    await q.query('UPDATE employees SET manager_id = $2 WHERE id = $1', [emp[name], emp[m]])
  }
  for (const [d, h] of Object.entries(heads)) await q.query('UPDATE departments SET head_id = $2, branch_id = 1 WHERE id = $1', [dep[d], emp[h]])

  const logins: Record<string, string> = { 'Super Admin': 'Nirav Jadeja', Admin: 'Harshad Vekariya', Director: 'Jigna Mehta', 'Project Manager': 'Ketan Solanki', 'Site Engineer': 'Darshan Makwana', 'Accounts Manager': 'Foram Shah', 'Purchase Manager': 'Manish Dobariya', 'HR Manager': 'Nidhi Raval', 'Store Manager': 'Vijay Kansagara', Employee: 'Jignesh Parekh' }
  const userIds = await ins(q, 'users', ROLES.map((r) => ({ name: logins[r.name], email: `${r.name.toLowerCase().replace(' ', '.')}@demo.njinfra.example`, role_id: role[r.name], employee_id: emp[logins[r.name]], status: 'Active', password_hash: passwordHash })))
  const users = Object.fromEntries(ROLES.map((r, i) => [r.name, userIds[i]]))

  // ───────────── Clients, vendors, materials
  const cust = await ins(q, 'customers', table('name type contact_person phone email city credit_days status', [
    ['Saurashtra Realty Developers (Sample)', 'Developer', 'Vikram Ghelani', '+91 90000 20101', 'projects@client-a.example', 'Rajkot', 45, 'Active'], ['Kathiawar Logistics Pvt. Ltd. (Sample)', 'Industrial', 'Neha Bhimani', '+91 90000 20102', 'infra@client-b.example', 'Rajkot', 30, 'Active'], ['Regional Roads Authority (Sample)', 'Government', 'Executive Engineer', '+91 90000 20103', 'ee@client-c.example', 'Jamnagar', 60, 'Active'], ['Greenfield Habitat LLP (Sample)', 'Developer', 'Anand Thakkar', '+91 90000 20104', 'build@client-d.example', 'Rajkot', 45, 'Active'],
    ['Precision Auto Components Ltd. (Sample)', 'Industrial', 'Sunil Iyer', '+91 90000 20105', 'plant@client-e.example', 'Sanand', 30, 'Active'], ['District Water Utility (Sample)', 'PSU', 'Superintending Engineer', '+91 90000 20106', 'se@client-f.example', 'Surendranagar', 60, 'Active'], ['Vidya Education Trust (Sample)', 'Private', 'Dr. Meera Nanavati', '+91 90000 20107', 'campus@client-g.example', 'Gandhinagar', 30, 'Active'], ['Coastal Agro Foods Ltd. (Sample)', 'Industrial', 'Farid Lakhani', '+91 90000 20108', 'projects@client-h.example', 'Gondal', 30, 'Active'],
  ]))
  const vendors: [string, string, string, string, number][] = [
    ['Shree Cement Traders', 'Supplier', 'Cement & Concrete', 'Rajkot', 4.4], ['Western TMT & Steel', 'Supplier', 'Steel', 'Bhavnagar', 4.6], ['Girnar Stone Quarry', 'Supplier', 'Aggregates & Sand', 'Junagadh', 4.1], ['Bhadar Sand Suppliers', 'Supplier', 'Aggregates & Sand', 'Gondal', 3.6], ['Ecoblock AAC Industries', 'Supplier', 'Cement & Concrete', 'Morbi', 4.3], ['Volt Electricals', 'Supplier', 'Electrical & Plumbing', 'Rajkot', 4.0], ['AquaFlow Pipes', 'Supplier', 'Electrical & Plumbing', 'Ahmedabad', 4.2], ['ChemBond Solutions', 'Supplier', 'Cement & Concrete', 'Vadodara', 4.5],
    ['Patel RCC Contractors', 'Subcontractor', 'Civil Subcontract', 'Rajkot', 4.2], ['Skyline PEB Systems', 'Subcontractor', 'Specialist Subcontract', 'Ahmedabad', 4.5], ['DryShield Waterproofing', 'Subcontractor', 'Specialist Subcontract', 'Rajkot', 3.9], ['Marutinandan Masonry Works', 'Subcontractor', 'Civil Subcontract', 'Rajkot', 3.8], ['BlackTop Road Works', 'Subcontractor', 'Civil Subcontract', 'Jamnagar', 4.0],
    ['Jay Labour Services', 'Labour Contractor', 'Labour Supply', 'Rajkot', 4.0], ['Unity Manpower', 'Labour Contractor', 'Labour Supply', 'Jamnagar', 3.7], ['Khodiyar Labour Contractors', 'Labour Contractor', 'Labour Supply', 'Sanand', 4.1], ['HeavyLift Equipment Hire', 'Service Provider', 'Plant Hire', 'Ahmedabad', 4.3], ['Saurashtra Transport Co.', 'Transporter', 'Transport', 'Rajkot', 3.9], ['GeoTest Laboratories', 'Service Provider', 'Services', 'Rajkot', 4.7],
  ]
  const venIds = await ins(q, 'vendors', vendors.map(([name, type, cat, city, rating], i) => ({ name: `${name} (Sample)`, type, category_id: vc[cat], city, rating, contact_person: ['Ramesh Patel', 'Suresh Jain', 'Ashok Dangar', 'Kiran Modi', 'Lalit Vora', 'Gita Parmar'][i % 6], phone: `+91 90000 3${String(1000 + i * 37)}`, email: `sales${i + 1}@vendor.example`, msme: i % 3 !== 1, tds_section: type === 'Supplier' ? '194Q' : '194C', bank_name: 'Sample Bank', bank_account: `XXXXXXXX${String(1000 + i * 71)}`, status: i === 3 ? 'Under Review' : 'Active' })))
  const ven = Object.fromEntries(vendors.map((v, i) => [v[0], venIds[i]]))
  const materials = table('name cat unit specification hsn_code standard_rate gst_pct min_stock', [
    ['OPC 53 Grade Cement', 'Cement', 'Bag', 'IS 269, 50 kg bag', '2523', 385, 18, 1500], ['PPC Cement', 'Cement', 'Bag', 'IS 1489, 50 kg bag', '2523', 355, 18, 1000], ['TMT Steel Fe550D 8 mm', 'Steel', 'MT', 'IS 1786', '7214', 61500, 18, 12], ['TMT Steel Fe550D 12 mm', 'Steel', 'MT', 'IS 1786', '7214', 59800, 18, 15], ['TMT Steel Fe550D 20 mm', 'Steel', 'MT', 'IS 1786', '7214', 59200, 18, 15], ['Structural Steel ISMB 300', 'Steel', 'MT', 'IS 2062 E250', '7216', 66500, 18, 5],
    ['River Sand', 'Sand', 'Cum', 'Zone II', '2505', 1650, 5, 120], ['Manufactured Sand', 'Sand', 'Cum', 'IS 383', '2517', 1250, 5, 150], ['Aggregate 20 mm', 'Aggregate', 'Cum', 'IS 383', '2517', 1180, 5, 200], ['Aggregate 10 mm', 'Aggregate', 'Cum', 'IS 383', '2517', 1120, 5, 120], ['Granular Sub-base', 'Aggregate', 'Cum', 'MoRTH Grade I', '2517', 940, 5, 250], ['AAC Block 200 mm', 'Bricks & Blocks', 'Nos', '600×200×200 mm', '6810', 72, 18, 3000], ['Fly Ash Brick', 'Bricks & Blocks', 'Nos', '230×110×75 mm', '6815', 7.2, 12, 15000],
    ['Copper Cable 4 sqmm', 'Electrical', 'Rmt', 'FRLS', '8544', 78, 18, 1500], ['PVC Conduit 25 mm', 'Electrical', 'Rmt', 'Heavy duty', '3917', 34, 18, 1000], ['CPVC Pipe 25 mm', 'Plumbing', 'Rmt', 'SDR 11', '3917', 142, 18, 400], ['uPVC SWR Pipe 110 mm', 'Plumbing', 'Rmt', 'Type B', '3917', 285, 18, 300], ['Exterior Emulsion', 'Paint', 'Ltr', 'Weather resistant', '3209', 265, 18, 300], ['Wall Putty', 'Paint', 'Kg', 'White cement based', '3214', 24, 18, 800], ['Waterproofing Compound', 'Construction Chemicals', 'Ltr', 'Integral liquid', '3824', 165, 18, 250], ['PCE Admixture', 'Construction Chemicals', 'Kg', 'IS 9103', '3824', 98, 18, 400], ['Film-faced Plywood 12 mm', 'Shuttering', 'Nos', '8×4 ft', '4412', 1680, 18, 80],
  ]).map(({ cat, ...m }) => ({ ...m, category_id: mc[cat], status: 'Active' }) as Row)
  const matIds = await ins(q, 'materials', materials)
  const mat = Object.fromEntries(materials.map((m, i) => [m.name, matIds[i]]))

  // ───────────── Projects: start / end are day offsets from today
  const P = (name: string, cat: string, c: number, pm: string, location: string, image: string, s: number, e: number, value: number, prog: number, plan: number, status: string, description: string) => ({ name, category_id: pc[cat], customer_id: cust[c], manager_id: emp[pm], location, image: `/images/${image}.jpg`, start_date: day(s), end_date: day(e), contract_value: value * Cr, budget: Math.round(value * (['Delayed'].includes(status) ? 0.88 : 0.86) * 10) / 10 * Cr, progress: prog, planned_progress: plan, status, description })
  const projects: Row[] = [
    P('Commercial Complex Development', 'Commercial', 0, 'Ketan Solanki', 'Kalawad Road, Rajkot', 'glass-towers', -470, 290, 86.4, 64, 66, 'In Progress', 'Two-basement mixed-use complex with retail podium and two office towers. RCC frame, masonry, waterproofing, services coordination and external development.'),
    P('Industrial Warehouse Construction', 'Industrial', 1, 'Bhavesh Rathod', 'Shapar, Rajkot', 'warehouse-wide', -330, 75, 42.5, 83, 80, 'In Progress', 'High-bay warehouse with PEB roof, laser-screed floor, dock levellers, office block and heavy-duty yard.'),
    P('Road Infrastructure Development', 'Road & Highway', 2, 'Priyanka Dave', 'Jamnagar District', 'interchange', -520, 360, 128, 47, 59, 'Delayed', 'Four-lane widening and strengthening with embankment, GSB, WMM, DBM and BC layers, 14 culverts and two minor bridges.'),
    P('Residential Township Project', 'Residential', 3, 'Mayur Chavda', 'Mavdi, Rajkot', 'apartments', -410, 700, 156, 38, 37, 'In Progress', 'Eight apartment towers with internal roads, water supply, drainage, clubhouse and landscape.'),
    P('Industrial Factory Construction', 'Industrial', 4, 'Ketan Solanki', 'Sanand GIDC', 'process-plant', -380, 150, 68.2, 72, 73, 'In Progress', 'Production hall, machine foundations, utility block and effluent treatment plant civil works.'),
    P('Minor Bridge and Approach Works', 'Road & Highway', 2, 'Priyanka Dave', 'Morbi District', 'highway', -210, 240, 36.8, 29, 44, 'Delayed', 'RCC minor bridge with pile foundations and 1.8 km approach road.'),
    P('Academic Campus Block', 'Institutional', 6, 'Bhavesh Rathod', 'Gandhinagar', 'modern-facade', -75, 560, 54, 9, 10, 'In Progress', 'Academic block, laboratories and 800-seat auditorium.'),
    P('Cold Storage Facility', 'Industrial', 7, 'Mayur Chavda', 'Gondal', 'warehouse-racks', -690, -120, 18.6, 100, 100, 'Completed', 'Insulated cold storage with plant room and loading bay.'),
    P('Water Treatment Civil Works', 'Infrastructure', 5, 'Ketan Solanki', 'Surendranagar', 'power-plant', -840, -190, 29.4, 100, 100, 'Closed', 'Clarifiers, filter beds, clear-water reservoir and pump house.'),
    P('Logistics Park Phase I', 'Industrial', 1, 'Bhavesh Rathod', 'Bavla, Ahmedabad', 'earthworks', 30, 760, 74, 0, 0, 'Planning', 'Site development, internal roads and two warehouse blocks.'),
    P('Office Tower Interiors and Facade', 'Commercial', 0, 'Mayur Chavda', 'Vadodara', 'brick-facade', -260, 180, 22.5, 31, 58, 'On Hold', 'Facade retrofit and core-and-shell finishing. On hold pending client design approval.'),
    P('Storm Water Drainage Package', 'Infrastructure', 5, 'Priyanka Dave', 'Rajkot', 'rebar-deck', 15, 330, 31.2, 0, 0, 'Approved', 'RCC box drains, outfall structures and road restoration.'),
  ]
  const prj = await ins(q, 'projects', projects)
  projects.forEach((p, i) => (p.id = prj[i]))

  const se = ['Darshan Makwana', 'Krupali Joshi', 'Yash Gohil', 'Ravi Parsana', 'Hetal Vaghela', 'Rohan Sarvaiya']
  const S = (name: string, p: number, location: string, prog: number, cap: number, status: string, e: number) => ({ name, project_id: prj[p], location, manager_id: projects[p].manager_id, engineer_id: emp[se[e]], started_on: projects[p].start_date, labour_capacity: cap, progress: prog, status })
  const sites: Row[] = [S('Complex: Tower A', 0, 'Kalawad Road, Rajkot', 71, 95, 'Active', 0), S('Complex: Tower B', 0, 'Kalawad Road, Rajkot', 56, 85, 'Active', 0), S('Warehouse: Main Shed', 1, 'Shapar', 83, 60, 'Active', 1), S('Road: Section 1 (Ch. 0–12 km)', 2, 'Jamnagar', 61, 110, 'Active', 2), S('Road: Section 2 (Ch. 12–26 km)', 2, 'Jamnagar', 34, 90, 'Active', 2), S('Township: Phase 1 Towers', 3, 'Mavdi, Rajkot', 52, 140, 'Active', 3), S('Township: Phase 2 Towers', 3, 'Mavdi, Rajkot', 18, 80, 'Active', 3), S('Factory: Production Hall', 4, 'Sanand', 72, 75, 'Active', 4), S('Bridge: Pier and Approach', 5, 'Morbi', 29, 55, 'Active', 5), S('Campus: Block A', 6, 'Gandhinagar', 9, 45, 'Mobilising', 1), S('Facade: Vadodara', 10, 'Vadodara', 31, 30, 'Suspended', 5), S('Cold Storage', 7, 'Gondal', 100, 40, 'Closed', 4)]
  const site = await ins(q, 'sites', sites)
  sites.forEach((s, i) => (s.id = site[i]))
  const wh = await ins(q, 'warehouses', table('name type site_id location keeper_id status', [['Central Warehouse, Rajkot', 'Warehouse', null, 'Aji GIDC, Rajkot', emp['Vijay Kansagara'], 'Active'], ['Jamnagar Yard', 'Warehouse', null, 'Jamnagar', emp['Paresh Zala'], 'Active'], ['Complex Site Store', 'Site Store', site[0], 'Kalawad Road', emp['Vijay Kansagara'], 'Active'], ['Warehouse Site Store', 'Site Store', site[2], 'Shapar', emp['Vijay Kansagara'], 'Active'], ['Road Site Store', 'Site Store', site[3], 'Jamnagar', emp['Paresh Zala'], 'Active'], ['Township Site Store', 'Site Store', site[5], 'Mavdi', emp['Vijay Kansagara'], 'Active'], ['Factory Site Store', 'Site Store', site[7], 'Sanand', emp['Paresh Zala'], 'Active']]))

  const ctx: Ctx = { q, R, t, day, emp, empIds, cust, ven, prj, projects, site, sites, mat, materials, wh, acc, users }
  await seedFinance(ctx)
  await seedOperations(ctx)
  await q.query(`INSERT INTO audit_logs (user_name, action, resource, summary) VALUES ('System', 'create', 'system', 'Sample data loaded for FY ${fyOf(t).name}')`)
}
export { L, Cr }
