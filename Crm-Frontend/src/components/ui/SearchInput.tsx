'use client'

import { Search } from 'lucide-react'

// ─── Shared search box (used on every list page) ──────────────────────────────

interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

export default function SearchInput({ value, onChange, placeholder = 'Search…' }: SearchInputProps) {
  return (
    <div className="relative w-full min-w-0 max-w-xl flex-1 sm:w-auto sm:min-w-[220px]">
      <Search
        size={15}
        className="absolute left-3.5 top-1/2 -translate-y-1/2"
        style={{ color: 'var(--text-secondary)' }}
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        style={{ border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--text-primary)' }}
      />
    </div>
  )
}
