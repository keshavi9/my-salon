'use client'

import { formatCurrency } from '@/utils/helpers'

// ─── Shared KPI cards (Billing list, Booking list, Clients list) ──────────────

export type KpiKey = 'total' | 'pending' | 'completed' | 'cancelled' | 'revenue'

export interface KpiValues {
  total: number
  pending: number
  completed: number
  cancelled: number
  revenue: number
}

const KPI_META: Record<KpiKey, { label: string; color: string }> = {
  total:     { label: 'Total',     color: 'var(--accent)' },
  pending:   { label: 'Pending',   color: 'var(--warning)' },
  completed: { label: 'Completed', color: 'var(--success)' },
  cancelled: { label: 'Cancelled', color: 'var(--danger)' },
  revenue:   { label: 'Revenue',   color: '#3B82F6' },
}

const ALL_KEYS: KpiKey[] = ['total', 'pending', 'completed', 'cancelled', 'revenue']

// Static class names so Tailwind can see them
const GRID_COLS: Record<number, string> = {
  3: 'grid-cols-2 sm:grid-cols-3',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
}

interface KpiCardsProps {
  /** Only the values for the cards being shown are needed */
  values: Partial<KpiValues>
  /** Which cards to show, in order. Defaults to all five. */
  show?: KpiKey[]
}

export default function KpiCards({ values, show = ALL_KEYS }: KpiCardsProps) {
  return (
    <div className={`grid gap-3 sm:gap-4 ${GRID_COLS[show.length] ?? 'grid-cols-2 sm:grid-cols-4'}`}>
      {show.map(key => (
        <div
          key={key}
          className="rounded-2xl border p-4"
          style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border)' }}
        >
          <p className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {KPI_META[key].label}
          </p>
          <p className="mt-1 text-xl font-bold" style={{ color: KPI_META[key].color }}>
            {key === 'revenue' ? formatCurrency(values.revenue ?? 0) : (values[key] ?? 0)}
          </p>
        </div>
      ))}
    </div>
  )
}
