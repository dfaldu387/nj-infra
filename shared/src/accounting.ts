/** Voucher types in the order of their keys, as in Tally. */
export const VOUCHER_TYPES = ['Contra', 'Payment', 'Receipt', 'Journal', 'Sales', 'Purchase'] as const
export type VoucherType = (typeof VOUCHER_TYPES)[number]
export const VOUCHER_KEYS: Record<VoucherType, string> = { Contra: 'F4', Payment: 'F5', Receipt: 'F6', Journal: 'F7', Sales: 'F8', Purchase: 'F9' }

/** Ageing columns on every outstanding screen. */
export const AGE_BUCKETS = ['Not due', '1–30 days', '31–60 days', '61–90 days', 'Over 90 days'] as const
export const ageBucket = (overdueDays: number): (typeof AGE_BUCKETS)[number] => AGE_BUCKETS[overdueDays <= 0 ? 0 : overdueDays <= 30 ? 1 : overdueDays <= 60 ? 2 : overdueDays <= 90 ? 3 : 4]
