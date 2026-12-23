const { Op } = require('sequelize')
const Staff = require('../models/Staff')
const Booking = require('../models/Booking')
const Customer = require('../models/Customer')
const asyncHandler = require('express-async-handler')
const { z } = require('zod')

const staffSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  phone: z.string().min(1, 'Phone is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')).transform(v => v || undefined),
  role: z.enum(['stylist', 'assistant', 'manager']),
  specialization: z.array(z.string()).optional(),
  commissionRate: z.number().min(0).max(100).optional(),
  workingDays: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
})

// Stylists only need names for booking dropdowns — not colleagues' phone, email or commission
const visibleStaffFields = (user) => (user.role === 'stylist' ? ['id', 'name', 'role', 'isActive'] : undefined)

exports.getAll = asyncHandler(async (req, res) => {
  const { page, limit, isActive } = req.query
  const where = {}
  if (isActive !== undefined) where.isActive = isActive === 'true'
  const pageNum = parseInt(page) || 1
  const limitNum = Math.min(parseInt(limit) || 20, 100)
  const offset = (pageNum - 1) * limitNum

  const { count, rows } = await Staff.findAndCountAll({
    attributes: visibleStaffFields(req.user),
    where,
    limit: limitNum,
    offset,
    order: [['createdAt', 'DESC']]
  })
  res.json({ success: true, data: rows, total: count, page: pageNum, limit: limitNum })
})

exports.getOne = asyncHandler(async (req, res) => {
  const member = await Staff.findByPk(req.params.id, { attributes: visibleStaffFields(req.user) })
  if (!member) {
    res.status(404)
    throw new Error('Staff not found')
  }
  res.json({ success: true, data: member })
})

exports.create = asyncHandler(async (req, res) => {
  const validated = staffSchema.parse(req.body)
  const member = await Staff.create(validated)
  res.status(201).json({ success: true, message: 'Staff created', data: member })
})

exports.update = asyncHandler(async (req, res) => {
  const member = await Staff.findByPk(req.params.id)
  if (!member) {
    res.status(404)
    throw new Error('Staff not found')
  }
  const validated = staffSchema.partial().parse(req.body)
  await member.update(validated)
  res.json({ success: true, message: 'Staff updated', data: member })
})

exports.remove = asyncHandler(async (req, res) => {
  const member = await Staff.findByPk(req.params.id)
  if (!member) {
    res.status(404)
    throw new Error('Staff not found')
  }
  await member.update({ isActive: false })
  res.json({ success: true, message: 'Staff deactivated' })
})

exports.getSchedule = asyncHandler(async (req, res) => {
  const member = await Staff.findByPk(req.params.id)
  if (!member) {
    res.status(404)
    throw new Error('Staff not found')
  }

  const { date, startDate, endDate } = req.query
  const where = { staffId: member.id, status: { [Op.ne]: 'cancelled' } }

  if (date) {
    where.date = date
  } else if (startDate && endDate) {
    where.date = { [Op.between]: [startDate, endDate] }
  } else {
    // Default to today and future if no dates provided
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    where.date = { [Op.gte]: today }
  }

  const schedule = await Booking.findAll({
    where,
    order: [['date', 'ASC'], ['startTime', 'ASC']],
    include: [{ model: Customer, as: 'customer', attributes: ['id', 'name', 'phone'] }]
  })

  res.json({ success: true, data: { staff: member, schedule } })
})

