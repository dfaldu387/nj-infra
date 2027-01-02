import { VOUCHER_KEYS, VOUCHER_TYPES, type VoucherType } from '@shared'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { api } from '@/lib/api'

/** An account, customer or supplier as it appears in every ledger list. */
export interface LedgerRow { key: string; id: number; of: 'account' | 'customer' | 'vendor'; label: string; code: string; kind: string; grp: string; nature: string; credit_days: number | null; usable: boolean; balance: number }
export interface Bill { party_id: number; party: string; phone: string | null; number: string | null; voucher_id: number | null; doc_date: string | null; due_date: string | null; amount: number; outstanding: number; overdue_days: number }
export type Side = 'receivable' | 'payable'

export const useLedgers = () => useQuery({ queryKey: ['ledgers'], queryFn: () => api.get<LedgerRow[]>('/accounting/ledgers'), staleTime: 30_000 })

// Amounts are held as whole paise on screen as well, so a voucher can never be a fraction out.
export const paise = (v: number) => Math.round(v * 100)
const two = { minimumFractionDigits: 2, maximumFractionDigits: 2 }
/** 1,23,456.00: full figures, as in an account book. */
export const amt = (v: number | null | undefined) => (v ? Math.abs(v).toLocaleString('en-IN', two) : '')
export const amt0 = (v: number) => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-IN', two)}`
export const drcr = (v: number) => `${Math.abs(v).toLocaleString('en-IN', two)}${Math.abs(v) < 0.005 ? '' : v > 0 ? ' Dr' : ' Cr'}`
/** Adds in paise and returns rupees. */
export const total = (rows: any[], k: string) => rows.reduce((a, r) => a + paise(Number(r[k]) || 0), 0) / 100

export const entryUrl = (p: { type?: VoucherType; id?: number; party?: string; bill?: string }) => `/erp/business/finance/entry?${new URLSearchParams(Object.entries(p).filter(([, v]) => v).map(([k, v]) => [k, String(v)]))}`
export const ledgerUrl = (key: string, r?: { from: string; to: string }) => `/erp/business/finance/ledger?key=${key}${r ? `&from=${r.from}&to=${r.to}` : ''}`

/** F4 to F9 open a voucher type, the same keys as Tally. They rest while a dialog is open. */
export function useVoucherKeys(on: (t: VoucherType) => void, enabled = true) {
  const fn = useRef(on)
  fn.current = on
  useEffect(() => {
    if (!enabled) return
    const key = (e: KeyboardEvent) => {
      const t = VOUCHER_TYPES.find((x) => VOUCHER_KEYS[x] === e.key)
      if (!t || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      if (!document.querySelector('[data-overlay]')) fn.current(t)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [enabled])
}
