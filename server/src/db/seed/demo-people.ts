import { addDays } from '../../lib/http'
import type { Queryable, Row } from '../client'
import { MONTHS, type Profile } from './demo-profiles'
import { ins, table, type rng } from './util'

interface People { q: Queryable; R: ReturnType<typeof rng>; t: string; p: Profile; ids: number[] }

/** Attendance, pay, leave, hiring, growth and exit records for one company. */
export async function seedPeople({ q, R, t, p, ids }: People) {
  const day = (n: number) => addDays(t, n), N = ids.length, newest = ids[N - 1], leaving = ids[N - 3]
  const at: Row[] = []
  for (let d = 12; d >= 1; d--) { const work_date = day(-d); if (new Date(work_date + 'T00:00:00Z').getUTCDay() === 0) continue; ids.forEach((employee_id, i) => { const x = R.next(), status = i === 9 && d > 7 && d < 10 ? 'On Leave' : x > 0.97 ? 'Absent' : x > 0.93 ? 'Half Day' : x > 0.9 ? 'Work From Home' : 'Present', off = status === 'Absent' || status === 'On Leave'; at.push({ employee_id, work_date, check_in: off ? null : `09:${String(R.int(5, 35)).padStart(2, '0')}`, check_out: off ? null : status === 'Half Day' ? '13:45' : `18:${R.int(15, 50)}`, status }) }) }
  await ins(q, 'employee_attendance', at)
  const pay: Row[] = []
  for (const o of [3, 2, 1]) { const from = new Date(t.slice(0, 7) + '-01T00:00:00Z'), pd = new Date(from); from.setUTCMonth(from.getUTCMonth() - o); pd.setUTCMonth(pd.getUTCMonth() - o + 1); p.people.forEach(([, , , s], i) => pay.push({ employee_id: ids[i], period: `${MONTHS[from.getUTCMonth()]} ${from.getUTCFullYear()}`, pay_date: pd.toISOString().slice(0, 10), basic: Math.round(s * 0.5), allowances: Math.round(s * 0.5), deductions: Math.round(s * (s > 1e5 ? 0.18 : 0.08)), status: o === 1 ? 'Processed' : 'Paid' })) }
  await ins(q, 'payroll', pay)
  await ins(q, 'overtime', Array.from({ length: 8 }, (_, i) => ({ work_date: day(-i * 2 - 1), employee_id: ids[7 + (i % 4)], hours: R.int(1, 4), rate: 300, reason: ['Late material receipt', 'Month-end closing', 'Urgent dispatch', 'Maintenance support'][i % 4], status: i < 3 ? 'Claimed' : 'Approved' })))
  const leave = await ins(q, 'leaves', table('employee_id type from_date to_date days reason status', [[ids[8], 'Casual', day(5), day(6), 2, 'Family function', 'Draft'], [ids[10], 'Earned', day(14), day(18), 5, 'Travel to home town', 'Draft'], [ids[9], 'Sick', day(-9), day(-8), 2, 'Fever', 'Approved'], [ids[4], 'Casual', day(-1), day(1), 3, 'Personal work', 'Approved'], [ids[7], 'Earned', day(-40), day(-36), 5, 'Family visit', 'Approved']]))

  const jobs = (await q.query('SELECT id FROM job_openings ORDER BY id')).map((j) => j.id as number)
  if (!jobs.length) { const dep = Object.fromEntries((await q.query('SELECT id, name FROM departments')).map((d) => [d.name, d.id])); jobs.push(...(await ins(q, 'job_openings', table('title department_id location employment_type experience vacancies description requirements show_on_website status', [['Accounts Executive', dep['Accounts & Finance'], 'Rajkot', 'Full-time', '1 - 3 years', 1, 'Enter vouchers, match bank entries and follow up receipts.', 'Commerce degree\nComfortable with GST invoices', false, 'Open'], ['Sales Executive', dep['Sales & Distribution'], p.branch[1], 'Full-time', '2 - 4 years', 2, 'Visit customers, take orders and follow up payments.', 'Own two-wheeler\nGujarati and Hindi', false, 'Open']])))) }
  await ins(q, 'job_applications', table('name job_id email phone experience current_company cover_note status', [['Kunal Bhatt', jobs[0], 'kunal@example.com', '+91 90000 50101', '4 years', 'Regional firm (Sample)', 'Available within 30 days.', 'Interview'], ['Isha Modi', jobs[1], 'isha@example.com', '+91 90000 50102', '3 years', 'Trading company (Sample)', 'Looking for a role closer to home.', 'Screening'], ['Devang Rank', jobs[0], 'devang@example.com', '+91 90000 50103', '2 years', null, null, 'New'], ['Mansi Kotak', jobs[1], 'mansi@example.com', '+91 90000 50104', '5 years', 'Services firm (Sample)', 'References on request.', 'Offered']]))
  await ins(q, 'onboardings', ['Collect educational certificates', 'Issue laptop and email account', 'Safety induction', 'PF and bank details', 'Introduction to the team'].map((task, i) => ({ employee_id: newest, task, area: ['Documents', 'IT & Assets', 'Induction', 'Payroll Setup', 'Induction'][i], due_on: day(i - 2), status: i < 3 ? 'Done' : 'Pending' })))
  await ins(q, 'appraisals', ids.slice(1, 11).map((employee_id, i) => ({ employee_id, period: 'Annual review', quality: R.int(3, 5), ownership: R.int(3, 5), teamwork: R.int(3, 5), status: ['Completed', 'Manager Review', 'Self Review'][i % 3] })))
  await ins(q, 'trainings', table('topic type held_on trainer attendees duration_hours status', [['Fire safety drill', 'Safety', day(-12), 'External trainer', N, 2, 'Completed'], ['GST invoicing basics', 'Technical', day(-26), 'Accounts team', 6, 3, 'Completed'], ['New joiner induction', 'Induction', day(4), 'HR team', 3, 4, 'Planned'], ['Handling customer calls', 'Behavioural', day(11), 'External trainer', 8, 3, 'Planned']]))
  await ins(q, 'assets', table('name type serial_no employee_id assigned_on value status', [['Laptop 14"', 'Laptop', `SN-${p.phone}021`, ids[2], day(-300), 68000, 'Assigned'], ['Laptop 15"', 'Laptop', `SN-${p.phone}022`, ids[1], day(-420), 74000, 'Assigned'], ['Mobile phone', 'Mobile', `SN-${p.phone}023`, ids[6], day(-150), 24000, 'Assigned'], ['Laser printer', 'Equipment', `SN-${p.phone}024`, null, null, 19500, 'In Stock'], ['Projector', 'Equipment', `SN-${p.phone}025`, null, null, 42000, 'Under Repair']]))
  await ins(q, 'resignations', [{ employee_id: leaving, submitted_on: day(-9), last_working_day: day(51), reason: 'Higher studies', status: 'Accepted' }])
  await q.query(`UPDATE employees SET status = 'Notice Period' WHERE id = $1`, [leaving])
  await ins(q, 'exits', ['Return of laptop', 'Final settlement', 'Handover notes', 'Experience letter'].map((clearance, i) => ({ employee_id: leaving, clearance, department: ['IT', 'Accounts', 'Department', 'HR'][i], due_on: day(45 + i), status: 'Pending' })))
  return leave
}

/** Document register, reminders and notices. */
export async function seedOffice({ q, t, p, ids }: People) {
  const day = (n: number) => addDays(t, n)
  const D: [string, string, string, number, number | null, string, number][] = [['GST registration certificate', 'Company', 'GST-SAMPLE', -900, null, 'All', 1], ['Board resolution: bank signatories', 'Company', 'BR-SAMPLE-7', -120, null, 'Confidential', 1], ['Office lease agreement', 'Contract', 'LEASE-SAMPLE', -500, 24, 'Managers', 2], ['Annual maintenance contract', 'Contract', 'AMC-SAMPLE', -300, 62, 'Managers', 1], ['Employee handbook', 'Employee', 'HR-HB-04', -210, null, 'All', 4], ['Offer letter template', 'Employee', 'HR-OL', -70, null, 'Managers', 2],
    [`Credit terms: ${p.customers[0][0]}`, 'Customer', 'CT-01', -90, 275, 'Managers', 1], [`Rate contract: ${p.vendors[0][0]}`, 'Vendor', 'RC-01', -90, 180, 'Managers', 1], ['Signed invoice copies, last quarter', 'Invoice', 'INV-COPY', -38, null, 'Managers', 1], ['Delivery challans, last month', 'Purchase', 'DC-COPY', -12, null, 'All', 1], ['Audited accounts, last year', 'Report', 'FS-SAMPLE', -140, null, 'Confidential', 1], ['Shops and establishment licence', 'Compliance', 'SE-SAMPLE', -350, 15, 'Managers', 1], ['Professional tax enrolment', 'Compliance', 'PT-SAMPLE', -600, 410, 'Managers', 1]]
  const docs = await ins(q, 'documents', D.map(([name, category, reference, iss, exp, access, version]) => ({ name, category, reference, issued_on: day(iss), expires_on: exp === null ? null : day(exp), access, version, status: 'Current' })))
  // Sample records carry history only. Files are added through the interface.
  await ins(q, 'document_versions', docs.flatMap((document_id, i) => Array.from({ length: D[i][6] }, (_, v) => ({ document_id, version: v + 1, note: v ? 'Revised issue (sample record)' : 'First issue (sample record)', uploaded_by: 'Document control' }))))
  await ins(q, 'announcements', table('title message audience published_on pinned status', [[p.notice[0], p.notice[1], 'Everyone', day(-2), true, 'Published'], ['Salary slips are ready', 'Payslips for last month are available with HR.', 'Everyone', day(-6), false, 'Published']]))
  await ins(q, 'reminders', table('title type remind_on owner_id status', [[`Call ${p.customers[3][0]} about overdue bills`, 'Payment', day(1), ids[2], 'Scheduled'], ['File GSTR-3B', 'General', day(8), ids[2], 'Scheduled'], ['Renew shops and establishment licence', 'Document Expiry', day(10), ids[1], 'Scheduled']]))
}
