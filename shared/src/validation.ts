import { z } from 'zod'
import type { Field } from './fields'

const blank = (v: unknown) => (v === '' || v === undefined ? null : v)

/** Zod schema for one field. The same rules run in forms and on the API. */
export function fieldSchema(f: Field): z.ZodType {
  const miss = `${f.label} is required`
  let base: z.ZodType
  switch (f.type) {
    case 'number': case 'money': base = z.coerce.number({ error: `${f.label} must be a number` }).min(-1e13).max(1e13); break
    case 'percent': base = z.coerce.number({ error: `${f.label} must be a number` }).min(0, 'Cannot be below 0').max(100, 'Cannot be above 100'); break
    case 'ref': base = z.coerce.number({ error: miss }).int().positive(miss); break
    case 'bool': return z.preprocess((v) => (v === '' || v == null ? false : v === 'true' || v === true), z.boolean())
    case 'date': base = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date').refine((v) => !Number.isNaN(Date.parse(v)), 'Enter a valid date'); break
    case 'email': base = z.email('Enter a valid email address').max(200); break
    case 'phone': base = z.string().regex(/^[+()\d\s-]{7,20}$/, 'Enter a valid phone number'); break
    case 'select': case 'status': base = z.enum(f.options as [string, ...string[]], { error: `Choose a valid ${f.label.toLowerCase()}` }); break
    case 'password': base = z.string().min(10, 'Use at least 10 characters').max(200); break
    case 'image': base = z.string().max(300).regex(/^(\/images\/|\/media\/)[\w./-]+$/, 'Choose an image from the library'); break
    default: {
      let str = z.string().trim().max(f.type === 'textarea' ? 10000 : 300, 'This text is too long')
      if (f.pattern) str = str.regex(new RegExp(f.pattern.re), f.pattern.message)
      base = f.required ? str.min(1, miss) : str
    }
  }
  // Optional and read-only values may be empty.
  if (!f.required) return z.preprocess(blank, base.nullable())
  return z.preprocess((v) => (v === '' || v === null ? undefined : v), base.optional().refine((v) => v !== undefined, miss))
}

export const writableFields = (fields: Field[]) => fields.filter((f) => !f.readOnly)
export const objectSchema = (fields: Field[]) => z.object(Object.fromEntries(writableFields(fields).map((f) => [f.key, fieldSchema(f)])))

const round = (x: number, p = 2) => Math.round((x + Number.EPSILON) * 10 ** p) / 10 ** p
const N = (v: unknown) => Number(v ?? 0) || 0

/** Amounts for a line item; used for live totals in the editor and re-run on the server. */
export function computeLine<T extends Record<string, any>>(line: T): T {
  if (!('qty' in line) || !('rate' in line)) return line
  const amount = round(N(line.qty) * N(line.rate))
  return { ...line, amount, total: round(amount * (1 + N(line.tax_pct) / 100)) }
}

/** Derived header values. Pure, so the client can preview them. */
export function computeRecord(key: string, x: Record<string, any>): Record<string, any> {
  switch (key) {
    case 'purchase_bills': case 'client_invoices': return { total_amount: round(N(x.taxable) + N(x.tax_amount)) }
    case 'payroll': return { net_pay: round(N(x.basic) + N(x.allowances) - N(x.deductions)) }
    case 'appraisals': return { score: round((N(x.quality) + N(x.ownership) + N(x.teamwork)) / 3, 1) }
    default: return {}
  }
}
