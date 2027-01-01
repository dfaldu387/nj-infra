import { GSTIN, PAN, b, em, n, ph, s, t, ta, type Field } from './fields'

/** Key/value configuration forms stored in the `settings` table. */
export const settingsForms: Record<string, { title: string; module: string; public?: boolean; fields: Field[] }> = {
  company: { title: 'Company Profile', module: 'organization', public: true, fields: [
    t('name', 'Registered Name', { required: true, group: 'Identity' }), t('tagline', 'Tagline', { group: 'Identity' }), ta('about', 'Company Introduction', { group: 'Identity' }),
    t('address', 'Registered Office', { group: 'Location' }), t('city', 'City', { group: 'Location' }), t('state', 'State', { group: 'Location' }),
    t('cin', 'CIN', { group: 'Registrations', placeholder: 'To be provided by the company' }), t('gstin', 'GSTIN', { group: 'Registrations', pattern: GSTIN }), t('pan', 'PAN', { group: 'Registrations', pattern: PAN }),
  ] },
  contact: { title: 'Contact & Social', module: 'website', public: true, fields: [
    ph('phone', 'Phone', { group: 'Contact' }), em('email', 'Email', { group: 'Contact' }), em('careers_email', 'Careers Email', { group: 'Contact' }), t('hours', 'Office Hours', { group: 'Contact' }),
    b('whatsapp_enabled', 'Show WhatsApp Button', { group: 'WhatsApp' }), ph('whatsapp', 'WhatsApp Number', { group: 'WhatsApp', help: 'Include the country code, e.g. 919800000000' }), t('whatsapp_message', 'Pre-filled Message', { group: 'WhatsApp' }),
    t('linkedin', 'LinkedIn URL', { group: 'Social media' }), t('instagram', 'Instagram URL', { group: 'Social media' }), t('facebook', 'Facebook URL', { group: 'Social media' }), t('youtube', 'YouTube URL', { group: 'Social media' }),
  ] },
  gst: { title: 'GST Configuration', module: 'settings', fields: [
    s('registration_type', 'Registration Type', ['Regular', 'Composition'], { group: 'Registration' }), t('state_code', 'State Code', { group: 'Registration' }), s('filing', 'Filing Frequency', ['Monthly', 'Quarterly (QRMP)'], { group: 'Registration' }),
    n('works_contract_rate', 'Works Contract Rate %', { group: 'Defaults' }), n('default_rate', 'Default Rate %', { group: 'Defaults' }), b('reverse_charge', 'Enable Reverse Charge', { group: 'Defaults' }), b('einvoice', 'E-invoicing Applicable', { group: 'Defaults', help: 'Flag only. IRP connection is not part of this demonstration' }),
  ] },
  notifications: { title: 'Notification Settings', module: 'settings', fields: [
    b('approvals', 'Approval Requests and Outcomes', { group: 'In-app alerts' }), b('stock', 'Material Below Minimum Stock', { group: 'In-app alerts' }), b('enquiries', 'New Website Enquiries', { group: 'In-app alerts' }),
    b('email_enabled', 'Queue Email Copies', { group: 'Email', help: 'Emails are written to the Email Log. No mail server is connected in this demonstration' }), em('from_email', 'From Address', { group: 'Email' }),
  ] },
  documents: { title: 'Document Settings', module: 'settings', fields: [
    n('max_mb', 'Maximum File Size (MB)', { group: 'Uploads', help: 'The server never accepts more than 25 MB' }), n('expiry_days', 'Remind Before Expiry (days)', { group: 'Expiry' }),
  ] },
}
