/** Module map: drives the sidebar, routing, module hubs and view-scoped permissions. */
export interface NavItem {
  slug: string
  label: string
  desc: string
  /** Generic record screen for a resource ... */
  res?: string
  filter?: Record<string, string>
  cols?: string[]
  /** ... or a bespoke screen. */
  page?: string
  param?: string
  section?: string
}
export interface NavModule { key: string; label: string; short: string; icon: string; desc: string; items: NavItem[] }

type X = Partial<Omit<NavItem, 'slug' | 'label' | 'desc' | 'res' | 'page'>>
const L = (slug: string, label: string, res: string, desc: string, x: X = {}): NavItem => ({ slug, label, res, desc, ...x })
const P = (slug: string, label: string, page: string, desc: string, x: X = {}): NavItem => ({ slug, label, page, desc, ...x })
const sec = (section: string, items: NavItem[]) => items.map((i) => ({ ...i, section }))
const docs = (slug: string, label: string, category: string, desc: string) => L(slug, label, 'documents', desc, { filter: { category } })

export const navModules: NavModule[] = [
  { key: 'organization', label: 'Company & Organization', short: 'Organization', icon: 'Building2', desc: 'Branches, departments, people and who approves what', items: [
    ...sec('Company', [P('company', 'Company Profile', 'settings-form', 'Legal identity, registrations and contact details', { param: 'company' }), L('branches', 'Branches', 'branches', 'Offices and regional establishments'), L('departments', 'Departments', 'departments', 'Functional departments and their heads'), L('designations', 'Designations', 'designations', 'Job titles and grades'), P('hierarchy', 'Organization Hierarchy', 'org-chart', 'Reporting lines across the company')]),
    ...sec('People & access', [L('employees', 'Employee Management', 'employees', 'Everyone on the company payroll'), L('users', 'User Management', 'users', 'Login accounts and their roles'), L('roles', 'Role Management', 'roles', 'Access roles used across the platform'), P('permissions', 'Permission Management', 'permissions', 'Module and action rights for every role'), L('approval-hierarchy', 'Approval Hierarchy', 'approval_rules', 'Who signs off each request, at what value')]),
  ] },
  { key: 'hr', label: 'HR & Payroll', short: 'HR', icon: 'IdCard', desc: 'The employee journey from hiring to exit', items: [
    ...sec('People', [P('directory', 'Employee Directory', 'directory', 'Find anyone in the company'), L('employees', 'Employee Master', 'employees', 'Employment, pay and statutory details'), docs('documents', 'Employee Documents', 'Employee', 'Personnel files')]),
    ...sec('Time & leave', [L('attendance', 'Attendance', 'employee_attendance', 'Daily staff attendance'), L('overtime', 'Overtime', 'overtime', 'Overtime claims'), L('leave', 'Leave Management', 'leaves', 'Leave requests and approvals')]),
    ...sec('Pay', [L('payroll', 'Payroll', 'payroll', 'Monthly payslips'), P('reports', 'HR Reports', 'reports', 'Headcount, attendance, leave and pay', { param: 'hr' })]),
    ...sec('Hiring', [L('recruitment', 'Recruitment', 'job_openings', 'Open positions'), L('applications', 'Job Applications', 'job_applications', 'Candidates by stage'), L('onboarding', 'Employee Onboarding', 'onboardings', 'Joining checklist')]),
    ...sec('Growth & exit', [L('performance', 'Employee Performance', 'appraisals', 'Review cycle and scores'), L('training', 'Training', 'trainings', 'Training calendar'), L('assets', 'Company Assets', 'assets', 'Devices and equipment issued'), L('resignation', 'Resignation', 'resignations', 'Resignations and notice'), L('exit', 'Exit Management', 'exits', 'Clearance checklist')]),
  ] },
  { key: 'finance', label: 'Accounts & Finance', short: 'Accounts', icon: 'IndianRupee', desc: 'Entries, books, outstanding and statements', items: [
    ...sec('Entry', [P('entry', 'Voucher Entry', 'voucher-entry', 'Contra, payment, receipt, journal, sales and purchase, from the keyboard'), P('day-book', 'Day Book', 'day-book', 'Every entry, day by day'), L('vouchers', 'Voucher Register', 'vouchers', 'Find any voucher, with drafts and cancelled ones')]),
    ...sec('Outstanding', [P('receivable', 'Receivable Outstanding', 'outstanding', 'Who owes us, bill by bill', { param: 'receivable' }), P('payable', 'Payable Outstanding', 'outstanding', 'Whom we owe, bill by bill', { param: 'payable' })]),
    ...sec('Books', [P('ledger', 'Ledger', 'ledger', 'Any ledger or party with its running balance'), P('trial-balance', 'Trial Balance', 'trial-balance', 'Group and ledger totals, down to each voucher'), P('cash-book', 'Cash Book', 'ledger', 'Cash receipts and payments', { param: 'Cash' }), P('bank-book', 'Bank Book', 'ledger', 'Bank receipts and payments', { param: 'Bank' }), P('reconciliation', 'Bank Reconciliation', 'reconciliation', 'Match book entries with the bank')]),
    ...sec('Sales', [L('customers', 'Customers', 'customers', 'Who you sell to, with GST and credit terms'), L('invoices', 'Customer Invoices', 'client_invoices', 'Tax invoices raised on customers'), L('income', 'Other Income', 'incomes', 'Income outside invoicing')]),
    ...sec('Purchases', [L('vendors', 'Suppliers', 'vendors', 'Suppliers, contractors and service providers'), L('vendor-categories', 'Supplier Categories', 'vendor_categories', 'Supplier classification'), L('vendor-bank', 'Supplier Bank Details', 'vendors', 'Payment instructions by supplier', { cols: ['code', 'name', 'bank_name', 'bank_account', 'ifsc', 'status'] }), L('purchase-invoices', 'Purchase Bills', 'purchase_bills', 'Supplier bills'), L('vendor-payments', 'Supplier Payments', 'vendor_payments', 'Payments that need approval first'), L('expenses', 'Expenses & Claims', 'expenses', 'Operating expenses and staff claims')]),
    ...sec('Tax & statements', [L('tax', 'Tax Returns', 'tax_filings', 'Return calendar and filings'), P('gst', 'GST Summary', 'gst', 'Output, input and net GST by month'), P('profit-loss', 'Profit & Loss', 'statement', 'Income and expenditure', { param: 'pnl' }), P('balance-sheet', 'Balance Sheet', 'statement', 'Assets, liabilities and equity', { param: 'balance' }), P('cash-flow', 'Cash Flow', 'cash-flow', 'Monthly cash movement')]),
    ...sec('Masters', [L('accounts', 'Chart of Accounts', 'accounts', 'Ledger accounts'), L('groups', 'Account Groups', 'account_groups', 'Groups and statement schedules')]),
  ] },
  { key: 'documents', label: 'Document Management', short: 'Documents', icon: 'FolderOpen', desc: 'One controlled repository for every file', items: [
    ...sec('Repository', [P('all', 'All Documents', 'documents', 'Folders, versions and expiry')]),
    ...sec('Libraries', [docs('company', 'Company Documents', 'Company', 'Registrations and policies'), docs('contracts', 'Contracts', 'Contract', 'Signed agreements'), docs('employee', 'Employee Documents', 'Employee', 'Personnel files'), docs('customer', 'Customer Documents', 'Customer', 'Customer papers'), docs('vendor', 'Vendor Documents', 'Vendor', 'Vendor compliance papers'), docs('invoices', 'Invoices', 'Invoice', 'Invoice copies'), docs('purchase', 'Purchase Documents', 'Purchase', 'Bills and challans'), docs('reports', 'Reports', 'Report', 'Issued reports'), docs('compliance', 'Compliance Documents', 'Compliance', 'Licences and statutory documents')]),
  ] },
  { key: 'reports', label: 'Reports & Analytics', short: 'Reports', icon: 'ChartColumn', desc: 'Every number, ready to export', items: [P('all', 'Report Center', 'reports', 'Filter, print and export any report'), P('finance', 'Finance Reports', 'reports', 'Trial balance, registers and outstanding', { param: 'finance' }), P('charts', 'Finance Charts', 'finance-charts', 'Revenue, cost and dues as charts'), P('hr', 'HR Reports', 'reports', 'Headcount, attendance, leave and pay', { param: 'hr' })] },
  { key: 'approvals', label: 'Approvals & Workflow', short: 'Approvals', icon: 'ListChecks', desc: 'One inbox for every decision', items: [
    P('pending', 'Pending Approvals', 'approvals', 'Requests waiting for a decision', { param: 'status:Pending' }), P('approved', 'Approved Requests', 'approvals', 'Requests signed off', { param: 'status:Approved' }), P('rejected', 'Rejected Requests', 'approvals', 'Requests sent back', { param: 'status:Rejected' }), P('history', 'Approval History', 'approvals', 'Every decision with comments', { param: 'status:' }), L('workflows', 'Approval Workflows', 'approval_rules', 'Levels, approver roles and value limits'),
  ] },
  { key: 'communication', label: 'Notifications', short: 'Notifications', icon: 'BellRing', desc: 'Alerts, reminders and announcements', items: [
    P('inbox', 'In-App Notifications', 'notifications', 'All alerts in one place'), P('approval-alerts', 'Approval Alerts', 'notifications', 'Approval requests and outcomes', { param: 'approval' }), P('expiry-alerts', 'Document Expiry Alerts', 'notifications', 'Documents due for renewal', { param: 'expiry' }),
    L('reminders', 'Reminders', 'reminders', 'Follow-ups and due dates'), L('payment-reminders', 'Payment Reminders', 'reminders', 'Collections and dues', { filter: { type: 'Payment' } }), L('announcements', 'System Announcements', 'announcements', 'Notices to all staff'),
  ] },
  { key: 'website', label: 'Website CMS', short: 'Website', icon: 'Globe', desc: 'Edit everything visitors see on the public site', items: [
    ...sec('Pages', [L('banners', 'Homepage Banners', 'cms_banners', 'Hero slides on the homepage'), P('content', 'Website Text', 'cms-content', 'Headings and copy on each page'), P('company', 'Company Profile', 'settings-form', 'Company identity used on the site', { param: 'company' }), P('contact', 'Contact & Social', 'settings-form', 'Phone, email, WhatsApp and social links', { param: 'contact' }), L('seo', 'SEO Metadata', 'cms_seo', 'Titles and descriptions for search')]),
    ...sec('Content', [L('services', 'Services', 'cms_services', 'Services listed on the website'), L('projects', 'Projects', 'cms_projects', 'Project portfolio'), P('media', 'Project Images', 'media', 'Image library for the website'), L('testimonials', 'Testimonials', 'cms_testimonials', 'Client quotes'), L('clients', 'Client Logos', 'cms_clients', 'Client names and logos'), L('news', 'News & Blogs', 'cms_posts', 'Articles and updates'), L('careers', 'Careers', 'job_openings', 'Positions shown on the careers page')]),
    ...sec('Responses', [L('enquiries', 'Website Enquiries', 'enquiries', 'Submissions from website forms', { filter: { source: 'Website' } })]),
  ] },
  { key: 'settings', label: 'Master Settings', short: 'Settings', icon: 'Settings', desc: 'System-wide configuration for the Master Admin', items: [
    ...sec('Access', [L('users', 'User Management', 'users', 'Login accounts'), L('roles', 'Roles', 'roles', 'Access roles'), P('permissions', 'Roles & Module Permissions', 'permissions', 'Module and action rights')]),
    ...sec('Company', [P('company', 'Company Settings', 'settings-form', 'Legal identity and registrations', { param: 'company' }), L('financial-years', 'Financial Year', 'financial_years', 'Accounting periods'), P('gst', 'GST Configuration', 'settings-form', 'GST registration and defaults', { param: 'gst' }), L('tax', 'Tax Configuration', 'tax_rates', 'GST and TDS rates')]),
    ...sec('Masters', [L('designations', 'Employee Designations', 'designations', 'Job titles and grades')]),
    ...sec('System', [L('approvals', 'Approval Settings', 'approval_rules', 'Approval levels and limits'), P('notifications', 'Notification Settings', 'settings-form', 'Which events raise an alert', { param: 'notifications' }), P('documents', 'Document Settings', 'settings-form', 'Upload limits and expiry reminders', { param: 'documents' }), P('integrations', 'Integration Settings', 'integrations', 'Accounting, messaging and device connectors'), L('emails', 'Email Log', 'email_outbox', 'Emails the platform has queued'), P('backup', 'Backup Settings', 'backup', 'Download a full data export'), P('audit', 'Audit Logs', 'audit', 'Who changed what, and when'), P('website', 'Website CMS Settings', 'cms-content', 'Public website text')]),
  ] },
]

/** Modules from which a resource can be reached, with the filters that apply there. */
export const resourceAccess: Record<string, { module: string; filter?: Record<string, string> }[]> = {}
for (const mod of navModules) for (const it of mod.items) if (it.res) (resourceAccess[it.res] ??= []).push({ module: mod.key, filter: it.filter })
