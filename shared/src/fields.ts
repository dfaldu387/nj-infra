/** Field model shared by the SQL generator, API validation, tables and forms. */
export type FieldType =
  | 'text' | 'textarea' | 'number' | 'money' | 'percent' | 'date' | 'select' | 'status'
  | 'ref' | 'bool' | 'email' | 'phone' | 'password' | 'image' | 'code'

export interface Field {
  key: string
  label: string
  type: FieldType
  required?: boolean
  options?: string[]
  /** The options a person may choose; the system sets the others. */
  pick?: string[]
  /** Target resource for `ref` fields. */
  ref?: string
  default?: string | number | boolean
  /** Shown in the default table layout. */
  col?: boolean
  /** Computed by the server or by workflow, never typed in by a user. */
  readOnly?: boolean
  /** Only returned to roles that can view one of these modules. */
  sensitive?: string[]
  group?: string
  help?: string
  placeholder?: string
  /** Not stored as a column (e.g. a password that becomes a hash). */
  virtual?: boolean
  pattern?: { re: string; message: string }
}

type Opts = Partial<Omit<Field, 'key' | 'label' | 'type'>>
const make = (type: FieldType) => (key: string, label: string, o: Opts = {}): Field => ({ key, label, type, ...o })

export const t = make('text')
export const ta = make('textarea')
export const n = make('number')
export const m = make('money')
export const pct = make('percent')
export const d = make('date')
export const b = make('bool')
export const em = make('email')
export const ph = make('phone')
export const img = make('image')
export const s = (key: string, label: string, options: string[], o: Opts = {}): Field => ({ key, label, type: 'select', options, ...o })
export const st = (options: string[], o: Opts & { label?: string } = {}): Field => ({ key: 'status', label: 'Status', type: 'status', options, default: options[0], col: true, required: true, ...o })
export const r = (key: string, label: string, ref: string, o: Opts = {}): Field => ({ key, label, type: 'ref', ref, ...o })

export const C = { col: true } as const
export const RC = { col: true, required: true } as const
export const R = { required: true } as const

export const GSTIN = { re: '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$', message: 'Enter a 15-character GSTIN, e.g. 24ABCDE1234F1Z5' }
export const PAN = { re: '^[A-Z]{5}[0-9]{4}[A-Z]$', message: 'Enter a 10-character PAN, e.g. ABCDE1234F' }
export const IFSC = { re: '^[A-Z]{4}0[A-Z0-9]{6}$', message: 'Enter an 11-character IFSC, e.g. SBIN0001234' }

/** Line-item tables attached to a header document (BOQ, PO, RA bill ...). */
export interface LineConfig {
  table: string
  fields: Field[]
  /** Header columns updated when lines are saved. */
  totals?: { net?: string; tax?: string; gross?: string }
}

export interface Resource {
  key: string
  label: string
  singular: string
  /** Owning module, used for permission checks. */
  module: string
  /** Auto-number prefix; adds a `code` column. */
  prefix?: string
  /** Column used as the display label in references. */
  title: string
  fields: Field[]
  lines?: LineConfig
  /** Records can be submitted to the approval engine. */
  approval?: { type: string; amount?: string; approved: string; rejected: string; pending: string }
  /** Default sort. */
  sort?: [string, 'asc' | 'desc']
  /** Date column used by date-range filters. */
  dateField?: string
  /** Records are written by the system only. */
  system?: boolean
}
