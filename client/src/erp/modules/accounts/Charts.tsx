import { AGE_BUCKETS, ageBucket } from '@shared'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { inr, monthLabel, num } from '@/lib/format'
import { Card, Load, MoreLink } from '@/ui/core'
import { Columns, HBars } from '@/ui/charts'
import { Figures, Page, useRange, type PageProps } from '../../kit'
import { total } from './lib'

/** The charts that used to sit on the accounts page, now under Reports. */
export function FinanceCharts({ item, module }: PageProps) {
  const range = useRange(), q = useQuery({ queryKey: ['finance-overview', range.from, range.to], queryFn: () => api.get('/analytics/finance-overview', { from: range.from, to: range.to }) })
  return (
    <Page item={item} module={module} actions={range.control}>
      <Load q={q}>{(d) => {
        const rev = total(d.months, 'revenue'), exp = total(d.months, 'expense'), age = (k: string, b: string) => total(d[k].filter((x: any) => x.number !== null && ageBucket(x.overdue_days) === b), 'outstanding'), ages = AGE_BUCKETS.map((b) => ({ bucket: b, receivable: age('receivable', b), payable: age('payable', b) }))
        return <><Figures items={[{ label: 'Revenue', value: inr(rev) }, { label: 'Expenses', value: inr(exp) }, { label: rev >= exp ? 'Profit' : 'Loss', value: inr(Math.abs(rev - exp)), tone: rev >= exp ? 'good' : 'bad', note: rev ? `${num(((rev - exp) / rev) * 100, 1)}% margin` : undefined }, { label: 'Cash and bank', value: inr(d.cash) }]} />
          <div className="grid gap-4 xl:grid-cols-2"><Card className="xl:col-span-2" title="Revenue and expenses by month" action={<MoreLink to="/erp/business/finance/profit-loss">Profit and loss</MoreLink>}><Columns data={d.months} x="month" labelFormat={monthLabel} format="money" height={280} series={[{ key: 'revenue', label: 'Revenue' }, { key: 'expense', label: 'Expenses' }]} /></Card><Card title="Outstanding by age" sub="Pending bills, by days past the due date" action={<MoreLink to="/erp/business/finance/receivable">Bill by bill</MoreLink>}><HBars data={ages} x="bucket" format="money" series={[{ key: 'receivable', label: 'Receivable' }, { key: 'payable', label: 'Payable' }]} /></Card><Card title="Largest expenses" sub="By ledger"><HBars data={d.heads} x="head" format="money" series={[{ key: 'actual', label: 'Spent' }]} /></Card></div></>
      }}</Load>
    </Page>
  )
}
