'use client'

import { useState, useMemo } from 'react'
import { MapPin } from 'lucide-react'
import SearchInput from '@/components/ui/SearchInput'
import DataTable, { type TableRow } from '@/components/ui/DataTable'
import CustomerHistoryModal, { type CustomerBooking } from '@/components/ui/CustomerHistoryModal'
import KpiCards from '@/components/ui/KpiCards'
import StatusFilter, { type StatusFilterKey } from '@/components/ui/StatusFilter'
import { useLocationStore, BRANCHES } from '@/store/locationStore'
import { downloadInvoice } from '@/utils/invoiceDownload'
import type { PaymentMethod, BookingStatus } from '@/store/bookingStore'
import api from '@/lib/api'
import toast from 'react-hot-toast'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Booking {
  id: string
  // Sequelize returns associations with the model name (PascalCase) when no alias is set.
  // We handle both so the code works regardless of alias configuration.
  customer?: { id: string; name: string; phone: string; email?: string }
  Customer?: { id: string; name: string; phone: string; email?: string }
  serviceId?: string
  staff?: { id: string; name: string }
  Staff?: { id: string; name: string }
  date: string
  time?: string
  startTime?: string
  status: string
  /** paymentStatus from the backend: 'unpaid' | 'partial' | 'paid' */
  paymentStatus?: string
  /** services from the backend */
  services?: Array<{ serviceId: string; serviceName?: string; price?: number; quantity?: number }>
  /** totalAmount from the backend */
  totalAmount?: number
  amount: number
  notes?: string
  paymentMethod?: string
  createdAt: string
  bookedOn?: string
}

// ─── Helper: map a Booking to a DataTable row ─────────────────────────────────

function toRow(b: Booking): TableRow {
  // Sequelize uses PascalCase keys (Customer, Staff) when no alias is set.
  // Fall back gracefully so either casing works.
  const customerData = b.customer ?? b.Customer
  const staffData    = b.staff    ?? b.Staff

  // Normalise paymentStatus: 'paid' → 'completed', anything else → 'pending'
  const paymentStatus = b.paymentStatus === 'paid' ? 'completed' : 'pending'

  // Use the actual booking status for display/edit when available
  const bookingStatus = b.status || paymentStatus

  return {
    id: b.id,
    name:  customerData?.name  || 'Walk-in Client',
    phone: customerData?.phone || '',
    email: customerData?.email,
    service: b.services && b.services.length > 0
      ? b.services.map(s => s.serviceName || s.serviceId).filter(Boolean).join(', ')
      : (b.serviceId || 'Service'),
    stylist: staffData?.name || 'Unassigned',
    date: b.date,
    time: b.startTime || b.time,
    amount: b.totalAmount ?? b.amount ?? 0,
    // Status badge uses booking status (pending, completed, confirmed, etc.)
    status: bookingStatus,
    // Show payment method ONLY when payment is completed; show '—' when pending
    paymentMethod: paymentStatus === 'completed' ? (b.paymentMethod || 'cash') : (b.paymentMethod || '—'),
    notes: b.notes,
    paymentStatus,
    // Store raw DB paymentStatus for reference
    rawPaymentStatus: b.paymentStatus,
  }
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function BookingListPage() {
  const { branchId } = useLocationStore()
  const activeBranch = BRANCHES.find(b => b.id === branchId) ?? BRANCHES[0]
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<StatusFilterKey>('all')
  const [historyCustomer, setHistoryCustomer] = useState<{ name: string; phone: string; bookings: CustomerBooking[] } | null>(null)

  // ── Fetch bookings ───────────────────────────────────────────────────────
  const { data: bookings = [], isLoading } = useQuery<Booking[]>({
    queryKey: ['bookings'],
    queryFn: async () => {
      // Backend caps each page at 100 rows, so fetch every page
      const all: Booking[] = []
      for (let page = 1; ; page++) {
        const res = await api.get('/bookings', { params: { page, limit: 100 } })
        const rows: Booking[] = res.data.data ?? []
        all.push(...rows)
        if (rows.length === 0 || all.length >= (res.data.total ?? 0)) break
      }
      return all
    },
  })

  // ── Update booking (all editable fields) ─────────────────────────────────
  // The edit modal shows all fields; we map them back to DB field names.
  const updateBookingMutation = useMutation({
    mutationFn: ({ id, orig, updated }: { id: string; orig: TableRow; updated: TableRow }) => {
      // ── Status mapping ─────────────────────────────────────────────────
      const rawStatus = String(updated.status ?? updated.paymentStatus ?? '').toLowerCase()

      // paymentStatus enum: completed → paid, pending → unpaid, others → no change
      const apiPaymentStatus = rawStatus === 'completed' ? 'paid'
        : rawStatus === 'pending' ? 'unpaid'
        : rawStatus === 'cancelled' || rawStatus === 'no-show' ? 'unpaid'
        : undefined

      // booking status enum (sent as-is — backend accepts these values)
      const validBookingStatuses = ['pending', 'confirmed', 'in-progress', 'completed', 'cancelled', 'no-show']
      const apiBookingStatus = validBookingStatuses.includes(rawStatus) ? rawStatus : undefined

      // ── Build payload (only include changed / relevant fields) ──────────
      const bookingPayload: Record<string, unknown> = {}

      if (apiPaymentStatus) bookingPayload.paymentStatus = apiPaymentStatus
      if (apiBookingStatus)  bookingPayload.status        = apiBookingStatus

      // Date: normalise both sides to YYYY-MM-DD before comparing
      const normaliseDate = (d: string | undefined) =>
        d ? (d.includes('T') ? d.slice(0, 10) : d) : ''
      const origDate    = normaliseDate(String(orig.date ?? ''))
      const updatedDate = normaliseDate(String(updated.date ?? ''))
      if (updatedDate && updatedDate !== origDate) {
        bookingPayload.date = updatedDate
      }

      // Time maps to startTime
      if (updated.time && updated.time !== orig.time) {
        bookingPayload.startTime = String(updated.time)
      }

      // Amount maps to totalAmount (only when actually different)
      if (Number(updated.amount) !== Number(orig.amount)) {
        bookingPayload.totalAmount = Number(updated.amount)
      }

      // Payment method — validate against allowed enum values
      const allowedMethods: Record<string, string> = { cash: 'cash', card: 'card', upi: 'upi', wallet: 'wallet' }
      const updatedMethod = String(updated.paymentMethod ?? '').toLowerCase()
      const origMethod    = String(orig.paymentMethod ?? '').toLowerCase()
      if (updatedMethod && updatedMethod !== '—' && updatedMethod !== origMethod) {
        bookingPayload.paymentMethod = allowedMethods[updatedMethod] ?? 'cash'
      }

      // Notes (allow clearing to empty string)
      if (String(updated.notes ?? '') !== String(orig.notes ?? '')) {
        bookingPayload.notes = String(updated.notes ?? '')
      }

      // Customer-level fields — backend strips these and updates the Customer record
      if (updated.name && updated.name !== orig.name)    bookingPayload.customerName  = updated.name
      if (updated.phone && updated.phone !== orig.phone) bookingPayload.customerPhone = updated.phone
      if ((updated.email ?? '') !== (orig.email ?? ''))  bookingPayload.customerEmail = updated.email ?? ''

      return api.put(`/bookings/${id}`, bookingPayload)
    },
    onSuccess: () => {
      toast.success('Booking updated successfully')
      queryClient.invalidateQueries({ queryKey: ['bookings'] })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update booking')
    },
  })

  // ── Delete booking ────────────────────────────────────────────────────────
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/bookings/${id}`),
    onSuccess: () => {
      toast.success('Booking deleted')
      queryClient.invalidateQueries({ queryKey: ['bookings'] })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to delete booking')
    },
  })

  // Billing list = walk-in bills only. Advance bookings (Booking form) always
  // carry a "Booked On" date, so they belong in the Booking list instead.
  const billingBookings = useMemo(() => bookings.filter(b => !b.bookedOn), [bookings])

  // ── Filter rows ───────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return billingBookings.filter(b => {
      const name  = (b.customer ?? b.Customer)?.name  || ''
      const phone = (b.customer ?? b.Customer)?.phone || ''
      const q = search.toLowerCase()

      if (q && !name.toLowerCase().includes(q) && !phone.includes(q)) return false

      if (filterStatus !== 'all') {
        const displayStatus =
          b.paymentStatus === 'paid' ? 'completed' : 'pending'
        if (displayStatus !== filterStatus) return false
      }

      return true
    })
  }, [billingBookings, search, filterStatus])

  // ── Metrics ───────────────────────────────────────────────────────────────
  const metrics = useMemo(
    () => ({
      total: billingBookings.length,
      completed: billingBookings.filter(b => b.paymentStatus === 'paid').length,
      revenue: billingBookings
        .filter(b => b.paymentStatus === 'paid')
        .reduce((s, b) => s + (b.totalAmount ?? b.amount ?? 0), 0),
    }),
    [billingBookings]
  )

  // ── Open customer history ─────────────────────────────────────────────────
  const handleNameClick = (row: TableRow) => {
    const customerBookings: CustomerBooking[] = bookings
      .filter(b => {
        const c = b.customer ?? b.Customer
        return c?.phone === row.phone || c?.name === row.name
      })
      .map(b => {
        const c = b.customer ?? b.Customer
        const staff = b.staff ?? b.Staff
        const paymentStatus = b.paymentStatus === 'paid' ? 'completed' : 'pending'
        return {
          id: b.id,
          date: b.date,
          time: b.time,
          startTime: b.startTime,
          service: b.services?.length
            ? b.services.map(s => s.serviceName || s.serviceId).filter(Boolean).join(', ')
            : (b.serviceId || 'Service'),
          stylist: staff?.name || 'Unassigned',
          amount: b.totalAmount ?? b.amount ?? 0,
          totalAmount: b.totalAmount ?? b.amount ?? 0,
          status: b.status || paymentStatus,
          paymentStatus,
          paymentMethod: b.paymentMethod || '—',
          notes: b.notes,
          createdAt: b.createdAt,
          bookedOn: b.bookedOn,
          customerName: c?.name || 'Walk-in',
          customerPhone: c?.phone || '',
          customerEmail: c?.email,
          services: b.services,
        }
      })
    setHistoryCustomer({ name: row.name, phone: row.phone, bookings: customerBookings })
  }

  // ── Invoice download ──────────────────────────────────────────────────────
  const handleDownload = (row: TableRow) => {
    const b = bookings.find(x => x.id === row.id)
    if (!b) return
    downloadInvoice({
      id: b.id,
      type: 'walkin',
      customerName: b.customer?.name || 'Walk-in',
      customerPhone: b.customer?.phone || '',
      customerEmail: b.customer?.email,
      services: b.services?.map(s => ({
          serviceId:   s.serviceId,
          serviceName: s.serviceName ?? s.serviceId,
          price:       s.price ?? 0,
          quantity:    s.quantity ?? 1,
        })) ?? [],
      totalAmount: b.totalAmount ?? b.amount ?? 0,
      discountAmount: 0,
      taxAmount: Math.round(((b.totalAmount ?? b.amount ?? 0) * 0.18) / 1.18),
      finalAmount: b.totalAmount ?? b.amount ?? 0,
      totalDuration: 0,
      paymentMethod: ((b.paymentMethod as PaymentMethod) || 'cash'),
      paymentStatus: b.paymentStatus === 'paid' ? 'paid' : 'unpaid',
      status: ((b.status as BookingStatus) || 'completed'),
      branchId,
      createdAt: b.createdAt,
    })
  }

  const rows = filtered.map(toRow)

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Billing List</h1>
            <span
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}
            >
              <MapPin size={10} />{activeBranch.short}
            </span>
          </div>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Walk-in billing records
          </p>
        </div>
      </div>

      {/* Metrics */}
      <KpiCards
        show={['total', 'completed', 'revenue']}
        values={{ total: metrics.total, completed: metrics.completed, revenue: metrics.revenue }}
      />

      {/* Table — search, date, status filter and Export share one line */}
      <DataTable
        rows={rows}
        loading={isLoading}
        toolbar={
          <>
            {/* Search */}
            <SearchInput value={search} onChange={setSearch} placeholder="Search customer, phone..." />

            {/* Status filter — shared component */}
            <StatusFilter className="ml-auto" value={filterStatus} onChange={setFilterStatus} options={['all', 'completed']} />
          </>
        }
        onDownload={handleDownload}
        onNameClick={handleNameClick}
        onSendMsg={row => toast(`Send message to ${row.phone}`, { icon: '💬' })}
        onEdit={(orig, updated) =>
          updateBookingMutation.mutate({
            id: orig.id,
            orig,
            updated,
          })
        }
        onDelete={row => deleteMutation.mutate(row.id)}
        statusOptions={['completed']}
        extraFields={[
          { key: 'notes', label: 'Notes' },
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
