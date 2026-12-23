'use client'

import { Filter } from 'lucide-react'

// ─── Shared status filter (Billing list, Booking list, Clients list) ──────────

export type StatusFilterKey = 'all' | 'pending' | 'completed' | 'cancelled'

const ALL_OPTIONS: StatusFilterKey[] = ['all', 'pending', 'completed', 'cancelled']

interface StatusFilterProps {
  value: StatusFilterKey
  onChange: (value: StatusFilterKey) => void
  /** Which buttons to show, in order. Defaults to all four. */
  options?: StatusFilterKey[]
}

export default function StatusFilter({ value, onChange, options = ALL_OPTIONS }: StatusFilterProps) {
  return (
    <div
      className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border p-1"
      style={{ borderColor: 'var(--border)', background: 'var(--bg-secondary)' }}
    >
      <Filter size={14} className="mx-2 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
      {options.map(s => (
        <button
          key={s}
          onClick={() => onChange(s)}
          className="whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
          style={{
            background: value === s ? 'var(--accent)' : 'transparent',
            color: value === s ? '#fff' : 'var(--text-secondary)',
          }}
        >
          {s.charAt(0).toUpperCase() + s.slice(1)}
        </button>
      ))}
    </div>
  )
}
