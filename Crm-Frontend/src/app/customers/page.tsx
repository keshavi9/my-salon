'use client'

import { useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { Plus, MapPin, X } from 'lucide-react'
import SearchInput from '@/components/ui/SearchInput'
import DataTable, { type TableRow } from '@/components/ui/DataTable'
import ClientForm from '@/components/forms/ClientForm'
import CustomerHistoryModal, { type CustomerBooking } from '@/components/ui/CustomerHistoryModal'
import KpiCards from '@/components/ui/KpiCards'
import StatusFilter, { type StatusFilterKey } from '@/components/ui/StatusFilter'
import { useLocationStore, BRANCHES } from '@/store/locationStore'
import api from '@/lib/api'
import toast from 'react-hot-toast'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Customer {
  id: string
  name: string
  phone: string
  email: string
  gender?: string
  totalVisits?: number
  totalSpent?: number
  loyaltyPoints?: number
  notes?: string
  membershipTier?: string
  createdAt: string
  updatedAt: string
}

interface BookingRecord {
  id: string
  customer?: { id: string; name: string; phone: string; email?: string }
  Customer?: { id: string; name: string; phone: string; email?: string }
  staff?: { id: string; name: string }
  Staff?: { id: string; name: string }
  services?: Array<{ serviceId: string; serviceName?: string; price?: number }>
  serviceId?: string
  date: string
  time?: string
  startTime?: string
  status: string
  paymentStatus?: string
  totalAmount?: number
  amount?: number
  paymentMethod?: string
  notes?: string
  bookedOn?: string
}

// ─── Status options (shared across all 3 pages) ───────────────────────────────

const STATUS_OPTIONS = ['pending', 'completed', 'confirmed', 'in-progress', 'cancelled', 'no-show']

const CLIENTS_HEADERS = ['Name', 'Contact', 'Service', 'Stylist', 'Date & Time', 'Amount', 'Status', 'Payment', 'Client From', 'Actions']

// ─── Component ────────────────────────────────────────────────────────────────

export default function ClientsPage() {
  const { branchId } = useLocationStore()
  const activeBranch = BRANCHES.find(b => b.id === branchId) ?? BRANCHES[0]
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [filterStatus, setFilterStatus] = useState<StatusFilterKey>('all')
  const [showModal, setShowModal] = useState(false)
  const [historyModal, setHistoryModal] = useState<{ name: string; phone: string; bookings: CustomerBooking[] } | null>(null)

  const handleNameClick = async (row: TableRow) => {
    try {
      const res = await api.get(`/customers/${row.id}/history`)
      const { customer, bookings: rawBookings } = res.data.data
      const mapped: CustomerBooking[] = rawBookings.map((b: any) => ({
        id: b.id,
        date: b.date,
        startTime: b.startTime,
        service: Array.isArray(b.services) && b.services.length > 0
          ? b.services.map((s: any) => s.serviceName || s.serviceId).filter(Boolean).join(', ')
          : '—',
        stylist: b.staff?.name || '—',
        amount: Number(b.totalAmount ?? 0),
        status: b.status,
        paymentStatus: b.paymentStatus,
        paymentMethod: b.paymentMethod,
        notes: b.notes,
        createdAt: b.createdAt,
        bookedOn: b.bookedOn,
        customerName: customer.name,
        customerPhone: customer.phone,
        customerEmail: customer.email,
        services: b.services,
        totalAmount: Number(b.totalAmount ?? 0),
      }))
      setHistoryModal({ name: customer.name, phone: customer.phone, bookings: mapped })
    } catch {
      toast.error('Failed to load appointment history')
    }
  }

  // ── Fetch customers ──────────────────────────────────────────────────────
  const { data: customers = [], isLoading } = useQuery<Customer[]>({
    queryKey: ['customers'],
    queryFn: async () => {
      // Backend caps each page at 100 rows, so fetch every page
      const all: Customer[] = []
      for (let page = 1; ; page++) {
        const res = await api.get('/customers', { params: { page, limit: 100 } })
        const rows: Customer[] = res.data.data ?? []
        all.push(...rows)
        if (rows.length === 0 || all.length >= (res.data.total ?? 0)) break
      }
      return all
    },
  })

  // ── Fetch all bookings to enrich client rows ──────────────────────────────
  const { data: bookings = [] } = useQuery<BookingRecord[]>({
    queryKey: ['bookings'],
    queryFn: async () => {
      // Backend caps each page at 100 rows, so fetch every page
      const all: BookingRecord[] = []
      for (let page = 1; ; page++) {
        const res = await api.get('/bookings', { params: { page, limit: 100 } })
        const rows: BookingRecord[] = res.data.data ?? []
        all.push(...rows)
        if (rows.length === 0 || all.length >= (res.data.total ?? 0)) break
      }
      return all
    },
  })

  // ── Add customer ─────────────────────────────────────────────────────────
  const addMutation = useMutation({
    mutationFn: (data: any) =>
      api.post('/customers', {
        name: data.name,
        phone: data.phone,
        email: data.email || undefined,
        gender: data.gender?.toLowerCase() || undefined,
        notes: data.notes,
      }),
    onSuccess: () => {
      toast.success('Customer added successfully')
      setShowModal(false)
      queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to add customer')
    },
  })

  // ── Edit customer + update latest booking ─────────────────────────────────
  const editMutation = useMutation({
    mutationFn: async (updated: TableRow) => {
      // 1. Update basic customer profile fields
      await api.put(`/customers/${updated.id}`, {
        name: updated.name,
        phone: updated.phone,
        email: updated.email || undefined,
      })

      // 2. Build booking update payload
      const rawStatus = String(updated.status ?? '').toLowerCase()
      const validBookingStatuses = ['pending', 'confirmed', 'in-progress', 'completed', 'cancelled', 'no-show']
      const bookingStatus = validBookingStatuses.includes(rawStatus) ? rawStatus : undefined

      const apiPaymentStatus =
        rawStatus === 'completed' ? 'paid'
        : rawStatus === 'pending' ? 'unpaid'
        : rawStatus === 'cancelled' || rawStatus === 'no-show' ? 'unpaid'
        : undefined

      const allowedMethods: Record<string, string> = { cash: 'cash', card: 'card', upi: 'upi', wallet: 'wallet' }
      const updatedMethod = String(updated.paymentMethod ?? '').toLowerCase()

      const bookingPayload: Record<string, unknown> = {}
      if (bookingStatus) bookingPayload.status = bookingStatus
      if (apiPaymentStatus) bookingPayload.paymentStatus = apiPaymentStatus
      if (allowedMethods[updatedMethod]) bookingPayload.paymentMethod = allowedMethods[updatedMethod]
      if (updated.notes !== undefined) bookingPayload.notes = String(updated.notes)

      const normaliseDate = (d: string | undefined) =>
        d ? (d.includes('T') ? d.slice(0, 10) : d) : ''
      const updatedDate = normaliseDate(String(updated.date ?? ''))
      if (updatedDate) bookingPayload.date = updatedDate
      if (updated.time) bookingPayload.startTime = String(updated.time)
      if (updated.amount !== undefined && Number(updated.amount) >= 0) {
        bookingPayload.totalAmount = Number(updated.amount)
      }

      // 3. Find and update the latest booking for this customer
      if (Object.keys(bookingPayload).length > 0) {
        const latestBooking = bookings
          .filter(b => {
            const cust = b.customer ?? b.Customer
            return cust?.id === updated.id || cust?.phone === updated.phone
          })
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]

        if (latestBooking?.id) {
          try {
            await api.put(`/bookings/${latestBooking.id}`, bookingPayload)
          } catch {
            // Non-critical — customer profile was already updated
          }
        }
      }
    },
    onSuccess: () => {
      toast.success('Customer updated successfully')
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      queryClient.invalidateQueries({ queryKey: ['bookings'] })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to update customer')
    },
  })

  // ── Delete customer ───────────────────────────────────────────────────────
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/customers/${id}`),
    onSuccess: () => {
      toast.success('Customer deleted successfully')
      queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Failed to delete customer')
    },
  })

  // ── Filter ────────────────────────────────────────────────────────────────
  const filtered = search
    ? customers.filter(
        c =>
          c.name.toLowerCase().includes(search.toLowerCase()) ||
          c.phone.includes(search)
      )
    : customers

  // ── Build rows: merge customer + latest booking data ─────────────────────
  const allRows: TableRow[] = useMemo(() => filtered.map(c => {
    // Find latest booking for this customer
    const customerBookings = bookings
      .filter(b => {
        const cust = b.customer ?? b.Customer
        return cust?.id === c.id || cust?.phone === c.phone
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

    const latest = customerBookings[0]
    const staffData = latest?.staff ?? latest?.Staff

    // Service: from booking services array or serviceId
    const serviceName =
      latest?.services && latest.services.length > 0
        ? latest.services.map(s => s.serviceName || s.serviceId).filter(Boolean).join(', ')
        : latest?.serviceId || '—'

    // Booking status (use real booking status, fall back to payment-based)
    const bookingStatus = latest
      ? latest.status || (latest.paymentStatus === 'paid' ? 'completed' : 'pending')
      : 'active'

    // Amount from latest booking, fall back to customer's totalSpent
    const amount = latest
      ? (latest.totalAmount ?? latest.amount ?? 0)
      : (c.totalSpent ?? 0)

    // Client From: Booking form saves a "Booked On" date, Billing (walk-in) does not
    const fromBooking = customerBookings.some(b => !!b.bookedOn)
    const fromBilling = customerBookings.some(b => !b.bookedOn)
    const clientFrom =
      fromBooking && fromBilling ? 'Billing & Booking'
      : fromBooking ? 'Booking'
      : fromBilling ? 'Billing'
      : '—'

    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email || '',
      service: serviceName,
      stylist: staffData?.name || '—',
      date: latest?.date || c.createdAt,
      time: latest?.startTime || latest?.time,
      amount,
      status: bookingStatus,
      paymentMethod: latest?.paymentMethod || '—',
      clientFrom,
      // Extra detail fields shown in View / Edit modals
      gender: c.gender || '',
      loyaltyPoints: c.loyaltyPoints || 0,
      totalVisits: c.totalVisits || 0,
      notes: latest?.notes || c.notes || '',
    }
  }), [filtered, bookings])

  // ── Status filter ─────────────────────────────────────────────────────────
  const rows = useMemo(() => {
    if (filterStatus === 'all') return allRows
    if (filterStatus === 'completed') return allRows.filter(r => r.status === 'completed')
    if (filterStatus === 'pending') return allRows.filter(r =>
      r.status !== 'completed' && r.status !== 'active' && r.status !== 'cancelled'
    )
    if (filterStatus === 'cancelled') return allRows.filter(r => r.status === 'cancelled')
    return allRows
  }, [allRows, filterStatus])

  // ── Metrics ───────────────────────────────────────────────────────────────
  const metrics = useMemo(() => ({
    total:     allRows.length,
    completed: allRows.filter(r => r.status === 'completed').length,
    pending:   allRows.filter(r => r.status !== 'completed' && r.status !== 'active' && r.status !== 'cancelled').length,
    cancelled: allRows.filter(r => r.status === 'cancelled').length,
    revenue:   allRows
      .filter(r => r.status === 'completed')
      .reduce((s, r) => s + (r.amount as number), 0),
  }), [allRows])

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Clients</h1>
            <span
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}
            >
              <MapPin size={10} />{activeBranch.short}
            </span>
          </div>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
            {filtered.length} clients · {activeBranch.address}
          </p>
        </div>

        {/* Add client */}
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-semibold shrink-0"
          style={{ background: 'linear-gradient(135deg,var(--accent),#9333EA)' }}
        >
          <Plus size={15} /> Add Client
        </button>
      </div>

      {/* Stats Cards */}
      <KpiCards values={metrics} />

      {/* Table — search, status filter and Export share one line */}
      <DataTable
        rows={rows}
        loading={isLoading}
        toolbar={
          <>
            {/* Search */}
            <SearchInput value={search} onChange={setSearch} placeholder="Search by name or phone..." />

            {/* Status filter — shared component */}
            <StatusFilter className="ml-auto" value={filterStatus} onChange={setFilterStatus} />
          </>
        }
        headers={CLIENTS_HEADERS}
        onSendMsg={row => toast(`Send message to ${row.phone}`, { icon: '💬' })}
        onEdit={(_orig, updated) => editMutation.mutate(updated)}
        onDelete={row => deleteMutation.mutate(row.id)}
        onNameClick={handleNameClick}
        statusOptions={STATUS_OPTIONS}
        extraFields={[
          { key: 'gender',        label: 'Gender' },
          { key: 'loyaltyPoints', label: 'Loyalty Points' },
          { key: 'totalVisits',   label: 'Total Visits' },
          { key: 'notes',         label: 'Notes' },
        ]}
        emptyMessage="No clients found"
      />

      {/* Customer History Modal */}
      {historyModal && (
        <CustomerHistoryModal
          customerName={historyModal.name}
          customerPhone={historyModal.phone}
          bookings={historyModal.bookings}
          onClose={() => setHistoryModal(null)}
        />
      )}

      {/* Add Client Modal */}
      {showModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background-secondary/50 backdrop-blur-sm">
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-2xl"
            style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
          >
            <div className="h-1 bg-gradient-to-r from-[var(--accent)] via-[#9333EA] to-[var(--accent-dark)]" />
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Add New Client</h2>
                  <span
                    className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}
                  >
                    <MapPin size={9} />{activeBranch.short}
                  </span>
                </div>
                <button
                  onClick={() => setShowModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg transition hover:bg-hover"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X size={18} />
                </button>
              </div>
              <ClientForm onClose={() => setShowModal(false)} onSave={data => addMutation.mutate(data)} />
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
