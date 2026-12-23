'use client'

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X, Download, Calendar, Clock, User, Scissors, CreditCard, Hash } from 'lucide-react'
import { formatCurrency } from '@/utils/helpers'
import { downloadInvoice } from '@/utils/invoiceDownload'
import type { PaymentMethod, BookingStatus } from '@/store/bookingStore'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CustomerBooking {
  id: string
  date: string
  time?: string
  startTime?: string
  service: string
  stylist: string
  amount: number
  status: string
  paymentStatus: string
  paymentMethod?: string
  notes?: string
  createdAt: string
  /** Day the client made the advance booking (YYYY-MM-DD); falls back to createdAt */
  bookedOn?: string
  // raw booking fields for invoice
  customerName: string
  customerPhone: string
  customerEmail?: string
  services?: Array<{ serviceId: string; serviceName?: string; price?: number; quantity?: number }>
  totalAmount?: number
}

interface CustomerHistoryModalProps {
  customerName: string
  customerPhone: string
  bookings: CustomerBooking[]
  onClose: () => void
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadge(status: string) {
  const s = status.toLowerCase()
  if (['completed', 'paid'].includes(s)) return 'bg-success-bg text-success-text border border-success-border'
  if (['pending', 'unpaid'].includes(s)) return 'bg-warning-bg text-warning-text border border-warning-border'
  if (['cancelled', 'failed', 'no-show'].includes(s)) return 'bg-danger-bg text-danger border border-danger-border'
  if (['confirmed', 'booked'].includes(s)) return 'bg-info-bg text-info-text border border-info-border'
  return 'bg-hover text-text-secondary border border-border'
}

function fmt(dateStr: string) {
  if (!dateStr) return '—'
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return dateStr
  }
}

function fmtDateTime(dateStr: string) {
  if (!dateStr) return '—'
  try {
    return new Date(dateStr).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true,
    })
  } catch {
    return dateStr
  }
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function CustomerHistoryModal({ customerName, customerPhone, bookings, onClose }: CustomerHistoryModalProps) {
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', esc)
    }
  }, [onClose])

  // Email is taken from the customer's bookings so every list that opens this modal shows it
  const customerEmail = bookings.find(b => b.customerEmail)?.customerEmail

  // Sort: latest booking first
  const sorted = [...bookings].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  function handleInvoice(b: CustomerBooking) {
    downloadInvoice({
      id: b.id,
      type: 'walkin',
      customerName: b.customerName,
      customerPhone: b.customerPhone,
      customerEmail: b.customerEmail,
      services: b.services?.map(s => ({
        id: s.serviceId,
        name: s.serviceName || s.serviceId,
        price: s.price ?? 0,
        quantity: s.quantity ?? 1,
        duration: 0,
      })) ?? [],
      totalAmount: b.totalAmount ?? b.amount,
      discountAmount: 0,
      taxAmount: Math.round(((b.totalAmount ?? b.amount) * 0.18) / 1.18),
      finalAmount: b.totalAmount ?? b.amount,
      totalDuration: 0,
      paymentMethod: (b.paymentMethod as PaymentMethod) || 'cash',
      paymentStatus: b.paymentStatus === 'completed' ? 'paid' : 'unpaid',
      status: (b.status as BookingStatus) || 'completed',
      branchId: '',
      createdAt: b.createdAt,
    })
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ zIndex: 99999 }}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div
        className="relative w-full max-w-3xl rounded-2xl shadow-2xl max-h-[90vh] flex flex-col"
        style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}
      >
        {/* Top accent bar */}
        <div className="h-1 rounded-t-2xl bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Appointment History
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {customerName} · {customerPhone}{customerEmail ? ` · ${customerEmail}` : ''} · {bookings.length} appointment{bookings.length !== 1 ? 's' : ''}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg transition-colors hover:bg-hover"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable list */}
        <div className="overflow-y-auto flex-1 p-6 space-y-4">
          {sorted.length === 0 ? (
            <p className="text-center py-10 text-sm" style={{ color: 'var(--text-secondary)' }}>No appointments found.</p>
          ) : sorted.map((b, idx) => (
            <div
              key={b.id}
              className="rounded-xl p-4"
              style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
            >
              {/* Row header: appointment # + latest badge + invoice button */}
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full"
                    style={{ background: 'var(--accent-light)', color: 'var(--accent)' }}>
                    <Hash size={10} />
                    Appointment {sorted.length - idx}
                  </span>
                  {idx === 0 && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-success-bg text-success-text border border-success-border">
                      Latest
                    </span>
                  )}
                </div>
                <button
                  onClick={() => handleInvoice(b)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors hover:bg-hover"
                  style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
                >
                  <Download size={12} />
                  Invoice
                </button>
              </div>

              {/* Details grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">

                {/* Booked on (createdAt) */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Booked On
                  </p>
                  <div className="flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    <Clock size={11} style={{ color: 'var(--accent)' }} />
                    {b.bookedOn ? fmt(b.bookedOn) : fmtDateTime(b.createdAt)}
                  </div>
                </div>

                {/* Appointment date */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Appointment Date
                  </p>
                  <div className="flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    <Calendar size={11} style={{ color: 'var(--accent)' }} />
                    {fmt(b.date)}{b.startTime || b.time ? ` · ${b.startTime || b.time}` : ''}
                  </div>
                </div>

                {/* Service */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Service
                  </p>
                  <div className="flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    <Scissors size={11} style={{ color: 'var(--accent)' }} />
                    <span className="truncate">{b.service}</span>
                  </div>
                </div>

                {/* Stylist */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Stylist
                  </p>
                  <div className="flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    <User size={11} style={{ color: 'var(--accent)' }} />
                    {b.stylist}
                  </div>
                </div>

                {/* Amount */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Amount
                  </p>
                  <p className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    {formatCurrency(b.totalAmount ?? b.amount)}
                  </p>
                </div>

                {/* Payment method */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Payment Type
                  </p>
                  <div className="flex items-center gap-1 text-xs font-medium capitalize" style={{ color: 'var(--text-primary)' }}>
                    <CreditCard size={11} style={{ color: 'var(--accent)' }} />
                    {b.paymentMethod || '—'}
                  </div>
                </div>

                {/* Booking status */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Status
                  </p>
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${statusBadge(b.status)}`}>
                    {b.status.replace(/_/g, ' ')}
                  </span>
                </div>

                {/* Payment status */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Payment Status
                  </p>
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${statusBadge(b.paymentStatus)}`}>
                    {b.paymentStatus}
                  </span>
                </div>

                {/* Notes */}
                {b.notes && (
                  <div className="col-span-2 sm:col-span-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wider mb-0.5" style={{ color: 'var(--text-secondary)' }}>Notes</p>
                    <p className="text-xs" style={{ color: 'var(--text-primary)' }}>{b.notes}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
