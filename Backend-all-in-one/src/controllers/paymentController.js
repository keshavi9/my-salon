const { Op } = require('sequelize')
const { sequelize } = require('../config/db')
const Payment = require('../models/Payment')
const Customer = require('../models/Customer')
const Booking = require('../models/Booking')
const asyncHandler = require('express-async-handler')
const { z } = require('zod')

// ---------------------------------------------------------------------------
// method and status are ENUMs in the DB — z.string() would silently accept
// invalid values and let Postgres throw a 500. Enum constraints here return
// a clean 400 with a useful message before we even hit the DB.
// ---------------------------------------------------------------------------
const paymentSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  bookingId: z.string().uuid('Invalid booking ID').optional(),
  amount: z.number().min(0, 'Amount cannot be negative'),
  method: z.enum(['cash', 'card', 'upi', 'wallet', 'other'], {
    errorMap: () => ({ message: "method must be one of: cash, card, upi, wallet, other" }),
  }),
  status: z.enum(['pending', 'paid', 'completed', 'refunded', 'failed'], {
    errorMap: () => ({ message: "status must be one of: pending, paid, completed, refunded, failed" }),
  }).optional(),
})

// A bad customerId / bookingId would otherwise surface as a 500 foreign-key error.
const assertReferencesExist = async (res, { customerId, bookingId }) => {
  if (customerId && !(await Customer.findByPk(customerId, { attributes: ['id'] }))) {
    res.status(404)
    throw new Error('Customer not found')
  }
  if (bookingId && !(await Booking.findByPk(bookingId, { attributes: ['id'] }))) {
    res.status(404)
    throw new Error('Booking not found')
  }
}

exports.getAll = asyncHandler(async (req, res) => {
  const { page, limit } = req.query
  const pageNum = parseInt(page) || 1
  const limitNum = Math.min(parseInt(limit) || 20, 100)
  const offset = (pageNum - 1) * limitNum

  const { count, rows } = await Payment.findAndCountAll({
    limit: limitNum,
    offset,
    include: [
      { model: Customer, attributes: ['id', 'name', 'phone', 'email'] },
      // Exclude heavy JSONB services column — only need booking date for display
      { model: Booking, attributes: ['id', 'date', 'status'] },
    ],
    order: [['createdAt', 'DESC']],
  })
  res.json({ success: true, data: rows, total: count, page: pageNum, limit: limitNum })
})

exports.getOne = asyncHandler(async (req, res) => {
  const payment = await Payment.findByPk(req.params.id, {
    include: [
      { model: Customer, attributes: ['id', 'name', 'phone', 'email'] },
      { model: Booking, attributes: ['id', 'date', 'status', 'services'] },
    ],
  })
  if (!payment) {
    res.status(404)
    throw new Error('Payment not found')
  }
  res.json({ success: true, data: payment })
})

exports.create = asyncHandler(async (req, res) => {
  const validated = paymentSchema.parse(req.body)
  await assertReferencesExist(res, validated)
  const payment = await Payment.create(validated)
  res.status(201).json({ success: true, message: 'Payment recorded', data: payment })
})

exports.update = asyncHandler(async (req, res) => {
  const payment = await Payment.findByPk(req.params.id)
  if (!payment) {
    res.status(404)
    throw new Error('Payment not found')
  }
  // The customer of an existing payment can't be reassigned
  const validated = paymentSchema.omit({ customerId: true }).partial().parse(req.body)
  await assertReferencesExist(res, validated)
  await payment.update(validated)
  res.json({ success: true, message: 'Payment updated', data: payment })
})

exports.remove = asyncHandler(async (req, res) => {
  const payment = await Payment.findByPk(req.params.id)
  if (!payment) {
    res.status(404)
    throw new Error('Payment not found')
  }

  // Delete the payment and re-sync its booking in one transaction so the two
  // can never disagree. paidAmount / paymentStatus are recomputed from the
  // payments that remain, so a booking with several payments stays correct.
  await sequelize.transaction(async (t) => {
    if (payment.bookingId) {
      const booking = await Booking.findByPk(payment.bookingId, { transaction: t })
      if (booking) {
        const remaining = Number(await Payment.sum('amount', {
          where: {
            bookingId: booking.id,
            id: { [Op.ne]: payment.id },
            status: { [Op.in]: ['paid', 'completed'] },
          },
          transaction: t,
        })) || 0
        const total = Number(booking.totalAmount) || 0
        const updates = {
          paidAmount: remaining,
          paymentStatus: remaining <= 0 ? 'unpaid' : remaining < total ? 'partial' : 'paid',
        }
        // Revert to pending so it doesn't look completed without a payment.
        if (booking.status !== 'cancelled') updates.status = 'pending'
        await booking.update(updates, { transaction: t })
      }
    }
    await payment.destroy({ transaction: t })
  })
  res.json({ success: true, message: 'Payment deleted' })
})
