'use client'

import { useState } from 'react'
import { CalendarCheck } from 'lucide-react'
import SearchInput from '@/components/ui/SearchInput'
import { useBookingStore } from '@/store/bookingStore'
import { useLocationStore, BRANCHES } from '@/store/locationStore'
import Link from 'next/link'
import DataTable, { type TableRow } from '@/components/ui/DataTable'
import CustomerHistoryModal, { type CustomerBooking } from '@/components/ui/CustomerHistoryModal'
import KpiCards from '@/components/ui/KpiCards'
import StatusFilter, { type StatusFilterKey } from '@/components/ui/StatusFilter'
import { downloadInvoice } from '@/utils/invoiceDownload'
import React from 'react'

// ─── Component ────────────────────────────────────────────────────────────────

export default function AdvBookingListPage() {
  const { bookings, removeBooking, updateBooking } = useBookingStore()
  const { branchId } = useLocationStore()
  const branch = BRANCHES.find(b => b.id === branchId) ?? BRANCHES[0]

  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<StatusFilterKey>('all')
  const [historyCustomer, setHistoryCustomer] = useState<{ name: string; phone: string; bookings: CustomerBooking[] } | null>(null)

  // Status shown in the table badge, the KPI cards and the filter:
  //   paid  → 'completed'  → green
  //   unpaid → 'pending'   → amber
  //   cancelled booking → 'cancelled' → red
  const displayStatus = (b: (typeof bookings)[number]) =>
    b.status === 'cancelled' ? 'cancelled' : b.paymentStatus === 'paid' ? 'completed' : 'pending'

  // ── Filter: appointments only ────────────────────────────────────────────
  const filtered = bookings.filter(b => {
    if (b.type !== 'appointment') return false

    const matchSearch =
      b.customerName.toLowerCase().includes(search.toLowerCase()) ||
      b.customerPhone.includes(search)

    const matchStatus = filterStatus === 'all' || displayStatus(b) === filterStatus

    return matchSearch && matchStatus
  })

  // ── Stats ────────────────────────────────────────────────────────────────
  const kpi = {
    total: filtered.length,
    pending: filtered.filter(b => displayStatus(b) === 'pending').length,
    completed: filtered.filter(b => displayStatus(b) === 'completed').length,
    cancelled: filtered.filter(b => displayStatus(b) === 'cancelled').length,
    revenue: filtered
      .filter(b => displayStatus(b) === 'completed')
      .reduce((sum, b) => sum + b.totalAmount, 0),
  }

  const rows: TableRow[] = filtered.map(b => ({
    id: b.id,
    name: b.customerName || 'Unknown',
    phone: b.customerPhone || '—',
    email: b.customerEmail,
    service: b.services.map(s => s.name).join(', ') || '—',
    stylist: b.services[0]?.staffName || 'Unassigned',
    date: b.date || b.createdAt,
    time: b.time,
    amount: b.totalAmount,
    // Show payment status as the coloured status badge
    status: displayStatus(b),
    // Show payment method only when payment is completed; '—' when pending
    paymentMethod: b.paymentStatus === 'paid' ? (b.paymentMethod || 'cash') : '—',
    // Extra fields
    bookingType: b.type,
    duration: b.totalDuration,
    notes: b.notes,
    // Keep raw paymentStatus for the edit modal
    paymentStatus: displayStatus(b),
  }))

  // ── Open customer appointment history (same modal as Billing list / Clients) ──
  const handleNameClick = (row: TableRow) => {
    const customerBookings: CustomerBooking[] = bookings
      .filter(b => b.customerPhone === row.phone)
      .map(b => ({
        id: b.id,
        date: b.date || b.createdAt,
        time: b.time,
        service: b.services.map(s => s.name).join(', ') || '—',
        stylist: b.services[0]?.staffName || 'Unassigned',
        amount: b.totalAmount,
        totalAmount: b.totalAmount,
        status: b.status,
        paymentStatus: displayStatus(b),
        paymentMethod: b.paymentMethod,
        notes: b.notes,
        createdAt: b.createdAt,
        bookedOn: b.bookedOn,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        customerEmail: b.customerEmail,
        services: b.services.map(s => ({ serviceId: s.id, serviceName: s.name, price: s.price, quantity: s.quantity })),
      }))
    setHistoryCustomer({ name: row.name, phone: row.phone, bookings: customerBookings })
  }

  // ── Invoice download ─────────────────────────────────────────────────────
  const handleDownload = (row: TableRow) => {
    const b = bookings.find(x => x.id === row.id)
    if (!b) return
    downloadInvoice({
      id: b.id,
      type: b.type,
      customerName: b.customerName,
      customerPhone: b.customerPhone,
      customerEmail: b.customerEmail,
      services: b.services.map(s => ({
        id: s.id,
        name: s.name,
        price: s.price,
        duration: s.duration,
        quantity: s.quantity,
        staffId: s.staffId,
        staffName: s.staffName,
      })),
      totalAmount: b.totalAmount,
      discountAmount: b.discountAmount,
      taxAmount: b.taxAmount,
      finalAmount: b.finalAmount,
      totalDuration: b.totalDuration,
      paymentMethod: b.paymentMethod,
      paymentStatus: b.paymentStatus,
      status: b.status,
      branchId,
      createdAt: b.createdAt,
    })
  }

  // ── Edit: allow changing status and payment status ───────────────────────
  const handleEdit = (original: TableRow, updated: TableRow) => {
    const rawStatus = String(updated.status ?? updated.paymentStatus ?? '').toLowerCase()
    const newPaymentStatus: 'paid' | 'unpaid' =
      rawStatus === 'completed' ? 'paid' : 'unpaid'

    // Map UI status values to BookingStatus store type
    const statusMap: Record<string, 'pending' | 'completed' | 'cancelled'> = {
      pending: 'pending',
      confirmed: 'pending',
      'in-progress': 'pending',
      completed: 'completed',
      cancelled: 'cancelled',
      'no-show': 'cancelled',
    }
    const mappedStatus = statusMap[rawStatus]

    updateBooking(original.id, {
      customerName: updated.name,
      customerPhone: updated.phone,
      customerEmail: updated.email,
      paymentStatus: newPaymentStatus,
      ...(mappedStatus ? { status: mappedStatus } : {}),
    })
  }

  const handleDelete = (row: TableRow) => {
    removeBooking(row.id)
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Booking List
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            All scheduled bookings — update payment status after service.
          </p>
        </div>
        <Link
          href="/booking/walkin"
          className="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white transition hover:opacity-90"
          style={{ background: 'var(--accent)' }}
        >
          <CalendarCheck size={15} /> New Booking
        </Link>
      </div>

      {/* Stats */}
      <KpiCards values={kpi} />

      {/* Table — search, status filter and Export share one line */}
      <DataTable
        rows={rows}
        toolbar={
          <>
            {/* Search */}
            <SearchInput value={search} onChange={setSearch} placeholder="Search by name or phone…" />

            {/* Status filter — shared component */}
            <StatusFilter className="ml-auto" value={filterStatus} onChange={setFilterStatus} />
          </>
        }
        onDownload={handleDownload}
        onNameClick={handleNameClick}
        onSendMsg={row => alert(`Send message to ${row.phone}`)}
        onEdit={handleEdit}
        onDelete={handleDelete}
        statusOptions={['pending', 'completed', 'cancelled']}
        extraFields={[
          { key: 'bookingType', label: 'Booking Type' },
          { key: 'duration',    label: 'Duration (min)' },
          { key: 'notes',       label: 'Notes' },
        ]}
        emptyMessage="No bookings found. Try adjusting your filters."
      />

      {/* Customer appointment history modal */}
      {historyCustomer && (
        <CustomerHistoryModal
          customerName={historyCustomer.name}
          customerPhone={historyCustomer.phone}
          bookings={historyCustomer.bookings}
          onClose={() => setHistoryCustomer(null)}
        />
      )}
    </div>
  )
}
