const { Op, fn, col, where: sqlWhere } = require('sequelize')
const { sequelize } = require('../config/db')
const Booking = require('../models/Booking')
const Customer = require('../models/Customer')
const Staff = require('../models/Staff')
const User = require('../models/User')
const Payment = require('../models/Payment')
const asyncHandler = require('express-async-handler')
const { z } = require('zod')
const nodemailer = require('nodemailer')

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
  },
})

// ---------------------------------------------------------------------------
// Sub-schema for each service item inside a booking
// Mirrors the JSONB structure stored in Booking.services
// ---------------------------------------------------------------------------
const serviceItemSchema = z.object({
  serviceId: z.string().uuid('Invalid service ID'),
  serviceName: z.string().min(1, 'Service name is required'),
  price: z.number().min(0, 'Price cannot be negative'),
  duration: z.number().int().min(1, 'Duration must be at least 1 minute'),
  quantity: z.number().int().min(1).optional().default(1),
})

// ---------------------------------------------------------------------------
// Booking schema — aligned with Booking model's actual field names.
// Previously had `serviceId` (wrong name, wrong type) — now `services` array.
// Previously had `time` (no matching model field) — now `startTime`/`endTime`.
// ---------------------------------------------------------------------------
const bookingSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  staffId: z.string().uuid('Invalid staff ID').nullable().optional(),
  services: z.array(serviceItemSchema).min(1, 'At least one service is required'),
  // Strict YYYY-MM-DD format — rejects garbage strings like "tomorrow" or "25/09/2026"
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'),
  bookedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Booked On must be in YYYY-MM-DD format').optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  duration: z.number().int().min(1).optional(),
  status: z.enum(['pending', 'confirmed', 'in-progress', 'completed', 'cancelled', 'no-show']).optional(),
  bookingType: z.enum(['Scheduled', 'Walk_In']).optional(),
  attendanceStatus: z.enum(['Booked', 'Checked_In', 'In_Service', 'Completed']).optional(),
  totalAmount: z.number().min(0).optional(),
  paidAmount: z.number().min(0).optional(),
  paymentMode: z.enum(['Pre-Paid', 'Post-Paid']).optional(),   // renamed from paymentModel
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
  paymentMethod: z.enum(['cash', 'card', 'upi', 'wallet']).optional(),
  notes: z.string().optional(),
})

// ---------------------------------------------------------------------------
// Update schema — same as bookingSchema but every field is optional.
// Also accepts ISO date strings and strips them to YYYY-MM-DD automatically
// so the edit modal can send dates from the DB without a validation error.
// ---------------------------------------------------------------------------
const updateBookingSchema = z.object({
  staffId: z.string().uuid('Invalid staff ID').nullable().optional(),
  services: z.array(serviceItemSchema).min(1).optional(),
  // Accept YYYY-MM-DD or full ISO strings — coerce to date portion only
  date: z.string()
    .transform(v => v.length > 10 ? v.slice(0, 10) : v)
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'))
    .optional(),
  bookedOn: z.string()
    .transform(v => v.length > 10 ? v.slice(0, 10) : v)
    .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Booked On must be in YYYY-MM-DD format'))
    .optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  duration: z.number().int().min(1).optional(),
  status: z.enum(['pending', 'confirmed', 'in-progress', 'completed', 'cancelled', 'no-show']).optional(),
  bookingType: z.enum(['Scheduled', 'Walk_In']).optional(),
  attendanceStatus: z.enum(['Booked', 'Checked_In', 'In_Service', 'Completed']).optional(),
  totalAmount: z.number().min(0).optional(),
  paidAmount: z.number().min(0).optional(),
  paymentMode: z.enum(['Pre-Paid', 'Post-Paid']).optional(),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
  paymentMethod: z.enum(['cash', 'card', 'upi', 'wallet']).optional(),
  notes: z.string().optional(),
})

// ---------------------------------------------------------------------------
// Helper: parse "HH:MM" (24h) or "HH:MM AM/PM" (12h) → minutes since midnight
// Returns null if the string is unparseable.
// ---------------------------------------------------------------------------
const parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return null
  // 24h: "09:30", "14:00"
  let m = timeStr.match(/^(\d{1,2}):(\d{2})$/)
  if (m) return parseInt(m[1]) * 60 + parseInt(m[2])
  // 12h: "09:30 AM", "01:00 PM"
  m = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (m) {
    let h = parseInt(m[1])
    const min = parseInt(m[2])
    if (m[3].toUpperCase() === 'AM' && h === 12) h = 0
    if (m[3].toUpperCase() === 'PM' && h !== 12) h += 12
    return h * 60 + min
  }
  return null
}

// ---------------------------------------------------------------------------
// Conflict check — returns true if the proposed slot overlaps an existing
// booking for the same staff member on the same date.
// Excluded booking ID is passed during updates so a booking doesn't conflict
// with itself.
// ---------------------------------------------------------------------------
const hasStaffConflict = async (staffId, date, startTime, duration, excludeId = null, transaction = null) => {
  if (!staffId || !startTime || !duration) return false

  const newStart = parseTimeToMinutes(startTime)
  if (newStart === null) return false
  const newEnd = newStart + duration

  const where = {
    staffId,
    date,
    // Only check active bookings — cancelled/no-show/completed free the slot
    status: { [Op.notIn]: ['cancelled', 'no-show', 'completed'] },
  }
  if (excludeId) where.id = { [Op.ne]: excludeId }

  const existing = await Booking.findAll({
    where,
    attributes: ['startTime', 'endTime', 'duration'],
    raw: true,
    transaction,
  })

  for (const b of existing) {
    const bStart = parseTimeToMinutes(b.startTime)
    if (bStart === null) continue

    // Prefer endTime if stored; otherwise derive from duration
    const bEnd = b.endTime
      ? parseTimeToMinutes(b.endTime)
      : b.duration
        ? bStart + b.duration
        : null
    if (bEnd === null) continue

    // Ranges [newStart, newEnd) and [bStart, bEnd) overlap when:
    // newStart < bEnd  AND  newEnd > bStart
    if (newStart < bEnd && newEnd > bStart) return true
  }

  return false
}

// ---------------------------------------------------------------------------
// Resolve effective duration for the conflict check.
// Prefer explicit `duration` field; otherwise sum durations across services.
// ---------------------------------------------------------------------------
const resolveDuration = (validated) =>
  validated.duration ||
  (Array.isArray(validated.services)
    ? validated.services.reduce((sum, s) => sum + (s.duration || 0), 0)
    : 0)

// Query-string filters for GET /bookings — invalid values return 400, not a DB 500
const listQuerySchema = z.object({
  status: z.enum(['pending', 'confirmed', 'in-progress', 'completed', 'cancelled', 'no-show']).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format').optional(),
})

// A stylist login is linked to a Staff record by matching e-mail addresses
// (case-insensitive). Returns null when no active staff member matches.
const getOwnStaffId = async (userId) => {
  const account = await User.findByPk(userId, { attributes: ['email'] })
  if (!account) return null
  const staff = await Staff.findOne({
    where: {
      isActive: true,
      [Op.and]: sqlWhere(fn('lower', col('email')), account.email.toLowerCase()),
    },
    attributes: ['id'],
  })
  return staff ? staff.id : null
}

// ── Route handlers ────────────────────────────────────────────────────────────

exports.getAll = asyncHandler(async (req, res) => {
  const { page, limit } = req.query
  const { status, date } = listQuerySchema.parse({
    status: req.query.status || undefined,
    date: req.query.date || undefined,
  })
  const where = {}
  if (status) where.status = status
  if (date) where.date = date

  const pageNum = parseInt(page) || 1
  const limitNum = Math.min(parseInt(limit) || 20, 100)
  const offset = (pageNum - 1) * limitNum

  // Stylists only see their own bookings (none if their login isn't linked to a staff member)
  if (req.user.role === 'stylist') {
    const ownStaffId = await getOwnStaffId(req.user.id)
    if (!ownStaffId) {
      return res.json({ success: true, data: [], total: 0, page: pageNum, limit: limitNum })
    }
    where.staffId = ownStaffId
  }

  const { count, rows } = await Booking.findAndCountAll({
    where,
    limit: limitNum,
    offset,
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'phone', 'email'] },
      { model: Staff, as: 'staff', attributes: ['id', 'name'] },
    ],
    order: [['date', 'DESC'], ['startTime', 'ASC']],
  })
  res.json({ success: true, data: rows, total: count, page: pageNum, limit: limitNum })
})

exports.getOne = asyncHandler(async (req, res) => {
  const booking = await Booking.findByPk(req.params.id, {
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'phone', 'email'] },
      { model: Staff, as: 'staff', attributes: ['id', 'name'] },
    ],
  })
  if (!booking) {
    res.status(404)
    throw new Error('Booking not found')
  }
  // A stylist asking for someone else's booking gets the same 404 as a missing one
  if (req.user.role === 'stylist' && booking.staffId !== (await getOwnStaffId(req.user.id))) {
    res.status(404)
    throw new Error('Booking not found')
  }
  res.json({ success: true, data: booking })
})

exports.create = asyncHandler(async (req, res) => {
  const validated = bookingSchema.parse(req.body)

  if (validated.bookedOn && validated.bookedOn > validated.date) {
    res.status(400)
    throw new Error('Booked On cannot be after the appointment date')
  }

  const booking = await sequelize.transaction(async (t) => {
    // ── Double-booking guard ──────────────────────────────────────────────────
    if (validated.staffId && validated.startTime) {
      const duration = resolveDuration(validated)
      if (duration > 0) {
        // Lock the staff row so two simultaneous requests can't both pass the check
        await Staff.findByPk(validated.staffId, { transaction: t, lock: t.LOCK.UPDATE })
        const conflict = await hasStaffConflict(
          validated.staffId,
          validated.date,
          validated.startTime,
          duration,
          null,
          t
        )
        if (conflict) {
          res.status(409)
          throw new Error(
            `Staff member is already booked during this time slot on ${validated.date}. ` +
            `Please choose a different time or staff member.`
          )
        }
      }
    }

    return Booking.create(validated, { transaction: t })
  })
  res.status(201).json({ success: true, message: 'Booking created', data: booking })
})

exports.update = asyncHandler(async (req, res) => {
  const booking = await Booking.findByPk(req.params.id)
  if (!booking) {
    res.status(404)
    throw new Error('Booking not found')
  }

  // ── Separate customer-level fields from booking-level fields ─────────────
  // customerName/Phone/Email are frontend-only extras; strip them before Zod.
  const { customerName, customerPhone, customerEmail, ...bookingBody } = req.body

  // Use the dedicated update schema (all fields optional, date auto-normalised)
  const validated = updateBookingSchema.parse(bookingBody)

  // Booking, customer and payment writes succeed or fail together
  await sequelize.transaction(async (t) => {
    // ── Double-booking guard on reschedule ────────────────────────────────────
    const staffId    = validated.staffId   ?? booking.staffId
    const date       = validated.date      ?? (booking.date instanceof Date
                         ? booking.date.toISOString().slice(0, 10)
                         : booking.date)
    const startTime  = validated.startTime ?? booking.startTime
    const duration   = resolveDuration(validated) || booking.duration

    if (staffId && startTime && duration > 0) {
      // Lock the staff row so two simultaneous requests can't both pass the check
      await Staff.findByPk(staffId, { transaction: t, lock: t.LOCK.UPDATE })
      const conflict = await hasStaffConflict(staffId, date, startTime, duration, booking.id, t)
      if (conflict) {
        res.status(409)
        throw new Error(
          `Staff member is already booked during this time slot on ${date}. ` +
          `Please choose a different time or staff member.`
        )
      }
    }

    // ── Update booking record ─────────────────────────────────────────────────
    await booking.update(validated, { transaction: t })

    // ── Update linked customer (name / phone / email) if supplied ─────────────
    if (booking.customerId && (customerName || customerPhone || customerEmail)) {
      const customer = await Customer.findByPk(booking.customerId, { transaction: t })
      if (customer) {
        const customerUpdate = {}
        if (customerName)  customerUpdate.name  = customerName
        if (customerPhone) customerUpdate.phone = customerPhone
        if (customerEmail) customerUpdate.email = customerEmail
        await customer.update(customerUpdate, { transaction: t })
      }
    }

    // ── Sync linked Payment rows (amount / paymentMethod / paymentStatus) ──────
    // A booking can have multiple payment rows; update the most-recent one.
    const paymentUpdate = {}
    if (validated.totalAmount  !== undefined) paymentUpdate.amount = validated.totalAmount
    if (validated.paymentMethod !== undefined) paymentUpdate.method = validated.paymentMethod
    if (validated.paymentStatus !== undefined) {
      // Map booking paymentStatus → payment status
      const statusMap = { paid: 'paid', partial: 'paid', unpaid: 'pending' }
      paymentUpdate.status = statusMap[validated.paymentStatus] ?? 'pending'
    }

    if (Object.keys(paymentUpdate).length > 0) {
      const latestPayment = await Payment.findOne({
        where: { bookingId: booking.id },
        order: [['createdAt', 'DESC']],
        transaction: t,
      })
      if (latestPayment) {
        await latestPayment.update(paymentUpdate, { transaction: t })
      }
    }
  })

  // Return the updated booking with associations
  const updated = await Booking.findByPk(booking.id, {
    include: [
      { model: Customer, as: 'customer', attributes: ['id', 'name', 'phone', 'email'] },
      { model: Staff,    as: 'staff',    attributes: ['id', 'name'] },
    ],
  })

  res.json({ success: true, message: 'Booking updated', data: updated })
})

exports.remove = asyncHandler(async (req, res) => {
  const booking = await Booking.findByPk(req.params.id)
  if (!booking) {
    res.status(404)
    throw new Error('Booking not found')
  }
  await booking.destroy()
  res.json({ success: true, message: 'Booking deleted' })
})

exports.sendReminder = asyncHandler(async (req, res) => {
  const booking = await Booking.findByPk(req.params.id, {
    include: [{ model: Customer, as: 'customer', attributes: ['name', 'email'] }]
  })

  if (!booking) {
    res.status(404)
    throw new Error('Booking not found')
  }

  const customer = booking.customer
  if (!customer || !customer.email) {
    res.status(400)
    throw new Error('Customer does not have an email address on file')
  }

  // Format the date nicely
  const bookingDate = new Date(booking.date).toLocaleDateString(undefined, {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  })

  if (process.env.EMAIL_USER && process.env.EMAIL_PASSWORD) {
    try {
      await transporter.sendMail({
        to: customer.email,
        subject: 'Upcoming Appointment Reminder',
        html: `
          <h3>Hello ${customer.name},</h3>
          <p>This is a quick reminder about your upcoming appointment.</p>
          <p><strong>Date:</strong> ${bookingDate}<br/>
          <strong>Time:</strong> ${booking.startTime || 'TBD'}</p>
          <p>If you need to reschedule, please contact us as soon as possible.</p>
          <p>We look forward to seeing you!</p>
        `,
      })
    } catch (error) {
      console.error('Email send failed:', error.message)
      res.status(500)
      throw new Error('Failed to send reminder email')
    }
  } else {
    console.log(`[DEV ONLY] Reminder email simulated for ${customer.email} (Booking: ${booking.date} at ${booking.startTime})`)
  }

  res.json({ success: true, message: 'Reminder email sent successfully' })
})
