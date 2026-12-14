import express from 'express'
import cors from 'cors'
import { createToken, hashPassword, readToken, verifyPassword } from './auth.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const categories = new Set(['music', 'concert', 'conference', 'sports', 'theatre', 'talks', 'food', 'other'])

const publicUser = (row) => ({ id: row.id, name: row.name, email: row.email, role: row.role })
const publicEvent = (row) => ({
  id: row.id,
  eventCode: row.event_code,
  name: row.name,
  venue: row.venue,
  category: row.category,
  startsAt: row.starts_at,
  ticketPrice: row.ticket_price,
  seatsAvailable: row.seats_available,
})
const publicBooking = (row) => ({
  id: row.id,
  userId: row.user_id,
  eventId: row.event_id,
  tickets: row.tickets,
  totalPrice: row.total_price,
  bookedAt: row.booked_at,
  status: row.status,
})

function fail(status, message) {
  const error = new Error(message)
  error.status = status
  throw error
}

function positiveWholeNumber(value) {
  return Number.isSafeInteger(value) && value >= 1
}

function normalizeDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function validateEvent(input, { partial = false } = {}) {
  const fields = {}
  if (!partial || input.eventCode !== undefined) {
    if (typeof input.eventCode !== 'string' || !input.eventCode.trim()) fail(400, 'Event code is required.')
    fields.event_code = input.eventCode.trim().toUpperCase()
  }
  if (!partial || input.name !== undefined) {
    if (typeof input.name !== 'string' || !input.name.trim()) fail(400, 'Event name is required.')
    fields.name = input.name.trim()
  }
  if (!partial || input.venue !== undefined) {
    if (typeof input.venue !== 'string' || !input.venue.trim()) fail(400, 'Venue is required.')
    fields.venue = input.venue.trim()
  }
  if (!partial || input.category !== undefined) {
    if (typeof input.category !== 'string' || !categories.has(input.category.trim().toLowerCase())) fail(400, 'Choose a valid event category.')
    fields.category = input.category.trim().toLowerCase()
  }
  if (!partial || input.startsAt !== undefined) {
    fields.starts_at = normalizeDate(input.startsAt)
    if (!fields.starts_at) fail(400, 'A valid event date and time are required.')
  }
  if (!partial || input.ticketPrice !== undefined) {
    if (!Number.isSafeInteger(input.ticketPrice) || input.ticketPrice < 0) fail(400, 'Ticket price must be a whole number of zero or more.')
    fields.ticket_price = input.ticketPrice
  }
  if (!partial || input.seatsAvailable !== undefined) {
    if (!Number.isSafeInteger(input.seatsAvailable) || input.seatsAvailable < 0) fail(400, 'Available seats must be a whole number of zero or more.')
    fields.seats_available = input.seatsAvailable
  }
  return fields
}

export function createApp({ database, jwtSecret = process.env.JWT_SECRET, now = () => new Date() }) {
  if (!database) throw new Error('A persistent SQLite database connection is required.')
  if (!jwtSecret) throw new Error('JWT_SECRET must be set before the API starts.')

  const app = express()
  app.disable('x-powered-by')
  app.use(cors({ origin: process.env.WEB_ORIGIN?.split(',') || ['http://localhost:5173', 'http://127.0.0.1:5173'] }))
  app.use(express.json({ limit: '32kb' }))

  const requireAuth = (req, res, next) => {
    const authorization = req.get('authorization') || ''
    const [scheme, token] = authorization.split(' ')
    if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Sign in to continue.' })
    try {
      const claims = readToken(token, jwtSecret)
      const user = database.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(Number(claims.sub))
      if (!user) return res.status(401).json({ error: 'Your session is no longer valid. Sign in again.' })
      req.user = user
      return next()
    } catch {
      return res.status(401).json({ error: 'Your session is invalid or has expired. Sign in again.' })
    }
  }

  const requireAdmin = (req, res, next) => {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin access is required for this action.' })
    return next()
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))

  app.post('/api/auth/register', async (req, res, next) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      const password = req.body?.password
      if (name.length < 2 || name.length > 80) fail(400, 'Name must be between 2 and 80 characters.')
      if (!emailPattern.test(email)) fail(400, 'Enter a valid email address.')
      if (typeof password !== 'string' || password.length < 8 || password.length > 128) fail(400, 'Password must be between 8 and 128 characters.')
      const passwordHash = await hashPassword(password)
      const result = database.prepare('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(name, email, passwordHash, 'user', now().toISOString())
      const user = database.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(result.lastInsertRowid)
      res.status(201).json({ user: publicUser(user), token: createToken(user, jwtSecret) })
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'An account with that email already exists.' })
      next(error)
    }
  })

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
      const password = req.body?.password
      const row = database.prepare('SELECT * FROM users WHERE email = ?').get(email)
      if (!row || typeof password !== 'string' || !(await verifyPassword(password, row.password_hash))) fail(401, 'Email or password is incorrect.')
      const user = publicUser(row)
      res.json({ user, token: createToken(user, jwtSecret) })
    } catch (error) { next(error) }
  })

  const readUpcoming = (filters = {}) => {
    const clauses = ['starts_at > ?']
    const params = [now().toISOString()]
    const addLike = (field, value) => { if (value) { clauses.push(`${field} LIKE ?`); params.push(`%${String(value).trim()}%`) } }
    if (filters.q) {
      clauses.push('(name LIKE ? OR venue LIKE ? OR category LIKE ?)')
      const query = `%${String(filters.q).trim()}%`
      params.push(query, query, query)
    }
    addLike('name', filters.name)
    addLike('venue', filters.venue)
    addLike('category', filters.category?.toLowerCase())
    if (filters.from) {
      const from = normalizeDate(filters.from)
      if (!from) fail(400, 'Start of date range is invalid.')
      clauses.push('starts_at >= ?'); params.push(from)
    }
    if (filters.to) {
      const to = normalizeDate(filters.to)
      if (!to) fail(400, 'End of date range is invalid.')
      clauses.push('starts_at <= ?'); params.push(to)
    }
    for (const key of ['minPrice', 'maxPrice']) {
      if (filters[key] !== undefined && filters[key] !== '') {
        const value = Number(filters[key])
        if (!Number.isFinite(value) || value < 0) fail(400, `${key} must be a non-negative number.`)
        clauses.push(`ticket_price ${key === 'minPrice' ? '>=' : '<='} ?`); params.push(value)
      }
    }
    return database.prepare(`SELECT * FROM events WHERE ${clauses.join(' AND ')} ORDER BY starts_at ASC`).all(...params).map(publicEvent)
  }

  app.get('/api/events/search', (req, res, next) => {
    try { res.json({ events: readUpcoming(req.query) }) } catch (error) { next(error) }
  })
  app.get('/api/events', (req, res, next) => {
    try { res.json({ events: readUpcoming(req.query) }) } catch (error) { next(error) }
  })

  app.post('/api/events', requireAuth, requireAdmin, (req, res, next) => {
    try {
      const fields = validateEvent(req.body || {})
      const result = database.prepare(`INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available, created_at)
        VALUES (@event_code, @name, @venue, @category, @starts_at, @ticket_price, @seats_available, @created_at)`)
        .run({ ...fields, created_at: now().toISOString() })
      const event = database.prepare('SELECT * FROM events WHERE id = ?').get(result.lastInsertRowid)
      res.status(201).json({ event: publicEvent(event) })
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'That event code is already in use.' })
      next(error)
    }
  })

  app.put('/api/events/:id', requireAuth, requireAdmin, (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const existing = database.prepare('SELECT * FROM events WHERE id = ?').get(id)
      if (!existing) fail(404, 'Event not found.')
      const fields = validateEvent(req.body || {}, { partial: true })
      if (!Object.keys(fields).length) fail(400, 'Provide at least one event field to update.')
      if (fields.seats_available !== undefined) {
        const confirmed = database.prepare("SELECT COALESCE(SUM(tickets), 0) AS tickets FROM bookings WHERE event_id = ? AND status = 'confirmed'").get(id).tickets
        if (fields.seats_available < confirmed) fail(400, `Available seats cannot be fewer than ${confirmed} confirmed tickets.`)
      }
      const assignments = Object.keys(fields).map((field) => `${field} = @${field}`).join(', ')
      database.prepare(`UPDATE events SET ${assignments} WHERE id = @id`).run({ ...fields, id })
      const event = database.prepare('SELECT * FROM events WHERE id = ?').get(id)
      res.json({ event: publicEvent(event) })
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'That event code is already in use.' })
      next(error)
    }
  })

  app.delete('/api/events/:id', requireAuth, requireAdmin, (req, res, next) => {
    try {
      const id = Number(req.params.id)
      if (!database.prepare('SELECT id FROM events WHERE id = ?').get(id)) fail(404, 'Event not found.')
      const bookingCount = database.prepare('SELECT COUNT(*) AS count FROM bookings WHERE event_id = ?').get(id).count
      if (bookingCount) fail(409, 'This event has booking history and cannot be deleted.')
      database.prepare('DELETE FROM events WHERE id = ?').run(id)
      res.status(204).end()
    } catch (error) { next(error) }
  })

  app.post('/api/events/:id/add-seats', requireAuth, requireAdmin, (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const seats = req.body?.seats
      if (!positiveWholeNumber(seats)) fail(400, 'Seats must be a whole number of at least 1.')
      const result = database.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?').run(seats, id)
      if (!result.changes) fail(404, 'Event not found.')
      const event = database.prepare('SELECT * FROM events WHERE id = ?').get(id)
      res.json({ event: publicEvent(event) })
    } catch (error) { next(error) }
  })

  app.post('/api/events/:id/book', requireAuth, (req, res, next) => {
    try {
      const tickets = req.body?.tickets
      if (!positiveWholeNumber(tickets)) fail(400, 'Tickets must be a whole number of at least 1.')
      const eventId = Number(req.params.id)
      const book = database.transaction(() => {
        const event = database.prepare('SELECT * FROM events WHERE id = ?').get(eventId)
        if (!event) fail(404, 'Event not found.')
        if (new Date(event.starts_at) <= now()) fail(400, 'This event has already started or passed.')
        if (tickets > event.seats_available) fail(400, `Only ${event.seats_available} seats are available.`)
        if (!Number.isSafeInteger(event.ticket_price * tickets)) fail(400, 'The booking total is too large to process.')
        database.prepare('UPDATE events SET seats_available = seats_available - ? WHERE id = ?').run(tickets, eventId)
        const result = database.prepare(`INSERT INTO bookings (user_id, event_id, tickets, total_price, booked_at, status)
          VALUES (?, ?, ?, ?, ?, 'confirmed')`).run(req.user.id, eventId, tickets, event.ticket_price * tickets, now().toISOString())
        return database.prepare('SELECT * FROM bookings WHERE id = ?').get(result.lastInsertRowid)
      })
      const booking = book.immediate()
      res.status(201).json({ booking: publicBooking(booking) })
    } catch (error) { next(error) }
  })

  app.get('/api/bookings/me', requireAuth, (req, res, next) => {
    try {
      const rows = database.prepare(`SELECT b.*, e.event_code, e.name AS event_name, e.venue, e.category, e.starts_at, e.ticket_price, e.seats_available
        FROM bookings b JOIN events e ON e.id = b.event_id WHERE b.user_id = ? ORDER BY b.booked_at DESC`).all(req.user.id)
      res.json({ bookings: rows.map((row) => ({
        ...publicBooking(row),
        event: { id: row.event_id, eventCode: row.event_code, name: row.event_name, venue: row.venue, category: row.category,
          startsAt: row.starts_at, ticketPrice: row.ticket_price, seatsAvailable: row.seats_available },
      })) })
    } catch (error) { next(error) }
  })

  app.post('/api/bookings/:id/cancel', requireAuth, (req, res, next) => {
    try {
      const id = Number(req.params.id)
      const cancel = database.transaction(() => {
        const booking = database.prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?').get(id, req.user.id)
        if (!booking) fail(404, 'Booking not found.')
        if (booking.status === 'cancelled') fail(409, 'This booking has already been cancelled.')
        const event = database.prepare('SELECT starts_at FROM events WHERE id = ?').get(booking.event_id)
        if (new Date(event.starts_at) <= now()) fail(400, 'A booking cannot be cancelled after the event starts.')
        database.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(id)
        database.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?').run(booking.tickets, booking.event_id)
        return database.prepare('SELECT * FROM bookings WHERE id = ?').get(id)
      })
      const booking = cancel.immediate()
      res.json({ booking: publicBooking(booking) })
    } catch (error) { next(error) }
  })

  app.use((req, res) => res.status(404).json({ error: 'Route not found.' }))
  app.use((error, _req, res, _next) => {
    if (res.headersSent) return
    if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'Request body must contain valid JSON.' })
    const status = Number.isInteger(error.status) ? error.status : 500
    if (status >= 500) console.error(error)
    return res.status(status).json({ error: status === 500 ? 'An unexpected server error occurred.' : error.message })
  })

  return app
}
