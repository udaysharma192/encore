const STATIC_ASSETS = /*__ENCORE_STATIC_ASSETS__*/
const encoder = new TextEncoder()
const categories = new Set(['music', 'concert', 'conference', 'sports', 'theatre', 'talks', 'food', 'other'])
const samples = [
  ['ENC-2027-001', 'The Midnight Garden', 'The Glasshouse', 'music', '2027-01-24T14:00:00.000Z', 2499, 42],
  ['ENC-2027-002', 'Future, Reimagined', 'Nehru Centre', 'talks', '2027-01-28T04:30:00.000Z', 1800, 126],
  ['ENC-2027-003', 'A Little More Jazz', 'Blue Note Room', 'music', '2027-02-02T14:30:00.000Z', 3200, 18],
  ['ENC-2027-004', 'The Art of Being Human', 'Prithvi Theatre', 'theatre', '2027-02-08T13:00:00.000Z', 950, 74],
  ['ENC-2027-005', 'Run the City 10K', 'Bandra Fort', 'sports', '2027-02-15T00:30:00.000Z', 799, 250],
  ['ENC-2027-006', 'Supper Club: Coastal', 'O Pedro', 'food', '2027-02-19T13:30:00.000Z', 4100, 9],
]

const json = (payload, status = 200) => new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
const eventDto = row => ({ id: row.id, eventCode: row.event_code, name: row.name, venue: row.venue, category: row.category, startsAt: row.starts_at, ticketPrice: row.ticket_price, seatsAvailable: row.seats_available })
const bookingDto = row => ({ id: row.id, userId: row.user_id, eventId: row.event_id, tickets: row.tickets, totalPrice: row.total_price, bookedAt: row.booked_at, status: row.status })
const userDto = row => ({ id: row.id, name: row.name, email: row.email, role: row.role })
const safeInteger = value => Number.isSafeInteger(value)
const validEmail = email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
const isoDate = value => { const date = new Date(value); return Number.isNaN(date.valueOf()) ? null : date.toISOString() }
const nowIso = () => new Date().toISOString()

function base64url(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

function decodeBase64url(value) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4))
  return Uint8Array.from(binary, character => character.charCodeAt(0))
}

async function jwtKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

async function createToken(user, secret) {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const payload = base64url(JSON.stringify({ sub: String(user.id), role: user.role, iss: 'encore-api', exp: Math.floor(Date.now() / 1000) + 7200 }))
  const body = `${header}.${payload}`
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await jwtKey(secret), encoder.encode(body)))
  return `${body}.${base64url(signature)}`
}

async function readToken(token, secret) {
  const parts = token.split('.')
  if (parts.length !== 3) throw new Error('invalid token')
  const claims = JSON.parse(new TextDecoder().decode(decodeBase64url(parts[1])))
  const valid = await crypto.subtle.verify('HMAC', await jwtKey(secret), decodeBase64url(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`))
  if (!valid || claims.iss !== 'encore-api' || claims.exp <= Math.floor(Date.now() / 1000)) throw new Error('invalid token')
  return claims
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const hash = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, material, 256))
  return `pbkdf2-sha256$100000$${base64url(salt)}$${base64url(hash)}`
}

async function verifyPassword(password, stored) {
  const [algorithm, rounds, encodedSalt, expected] = stored.split('$')
  if (algorithm !== 'pbkdf2-sha256' || !Number.isInteger(Number(rounds)) || Number(rounds) < 50000 || Number(rounds) > 300000) return false
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const actual = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: decodeBase64url(encodedSalt), iterations: Number(rounds), hash: 'SHA-256' }, material, 256))
  const wanted = decodeBase64url(expected)
  return actual.length === wanted.length && actual.every((byte, index) => byte === wanted[index])
}

async function authenticated(request, env) {
  const header = request.headers.get('authorization') || ''
  const [scheme, token] = header.split(' ')
  if (scheme !== 'Bearer' || !token) fail(401, 'Sign in to continue.')
  try {
    const claims = await readToken(token, env.JWT_SECRET)
    const row = await env.DB.prepare('SELECT id, name, email, role FROM users WHERE id = ?').bind(Number(claims.sub)).first()
    if (!row) fail(401, 'Your session is no longer valid. Sign in again.')
    return row
  } catch (error) {
    if (error.status) throw error
    fail(401, 'Your session is invalid or has expired. Sign in again.')
  }
}

async function requireAdmin(request, env) {
  const user = await authenticated(request, env)
  if (user.role !== 'admin') fail(403, 'Admin access is required for this action.')
  return user
}

function validateEvent(input, partial = false) {
  const fields = {}
  const requiredString = (key, column, label, transform = value => value.trim()) => {
    if (!partial || input[key] !== undefined) {
      if (typeof input[key] !== 'string' || !input[key].trim()) fail(400, `${label} is required.`)
      fields[column] = transform(input[key])
    }
  }
  requiredString('eventCode', 'event_code', 'Event code', value => value.trim().toUpperCase())
  requiredString('name', 'name', 'Event name')
  requiredString('venue', 'venue', 'Venue')
  if (!partial || input.category !== undefined) {
    if (typeof input.category !== 'string' || !categories.has(input.category.trim().toLowerCase())) fail(400, 'Choose a valid event category.')
    fields.category = input.category.trim().toLowerCase()
  }
  if (!partial || input.startsAt !== undefined) {
    fields.starts_at = isoDate(input.startsAt)
    if (!fields.starts_at) fail(400, 'A valid event date and time are required.')
  }
  if (!partial || input.ticketPrice !== undefined) {
    if (!safeInteger(input.ticketPrice) || input.ticketPrice < 0) fail(400, 'Ticket price must be a whole number of zero or more.')
    fields.ticket_price = input.ticketPrice
  }
  if (!partial || input.seatsAvailable !== undefined) {
    if (!safeInteger(input.seatsAvailable) || input.seatsAvailable < 0) fail(400, 'Available seats must be a whole number of zero or more.')
    fields.seats_available = input.seatsAvailable
  }
  return fields
}

async function upcomingEvents(db, filters) {
  const clauses = ['starts_at > ?']
  const params = [nowIso()]
  if (filters.q) {
    clauses.push('(name LIKE ? OR venue LIKE ? OR category LIKE ?)')
    const query = `%${filters.q.trim()}%`
    params.push(query, query, query)
  }
  for (const key of ['name', 'venue', 'category']) {
    if (filters[key]) {
      clauses.push(`${key} LIKE ?`)
      params.push(`%${filters[key].trim().toLowerCase()}%`)
    }
  }
  for (const key of ['from', 'to']) {
    if (filters[key]) {
      const date = isoDate(filters[key])
      if (!date) fail(400, `The ${key} date is invalid.`)
      clauses.push(`starts_at ${key === 'from' ? '>=' : '<='} ?`)
      params.push(date)
    }
  }
  for (const key of ['minPrice', 'maxPrice']) {
    if (filters[key] !== undefined && filters[key] !== '') {
      const price = Number(filters[key])
      if (!Number.isFinite(price) || price < 0) fail(400, `${key} must be a non-negative number.`)
      clauses.push(`ticket_price ${key === 'minPrice' ? '>=' : '<='} ?`)
      params.push(price)
    }
  }
  const result = await db.prepare(`SELECT * FROM events WHERE ${clauses.join(' AND ')} ORDER BY starts_at ASC`).bind(...params).all()
  return (result.results || []).map(eventDto)
}

function isUniqueError(error) { return /UNIQUE constraint failed/i.test(String(error?.message)) }

async function seedEvents(request, env) {
  if (!env.SEED_TOKEN) fail(404, 'Route not found.')
  if (request.headers.get('authorization') !== `Bearer ${env.SEED_TOKEN}`) fail(401, 'Seed token is incorrect.')
  const statements = samples.map(event => env.DB.prepare(`INSERT OR IGNORE INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(...event, nowIso()))
  const results = await env.DB.batch(statements)
  return json({ inserted: results.reduce((count, result) => count + (result.meta?.changes || 0), 0) })
}

async function api(request, env) {
  if (!env.DB) fail(500, 'Database binding is not configured.')
  const url = new URL(request.url)
  const method = request.method
  const path = url.pathname
  if (path === '/api/health' && method === 'GET') return json({ status: 'ok' })
  if (path === '/api/admin/seed' && method === 'POST') return seedEvents(request, env)

  if (path === '/api/auth/register' && method === 'POST') {
    const body = await request.json()
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = body.password
    if (name.length < 2 || name.length > 80) fail(400, 'Name must be between 2 and 80 characters.')
    if (!validEmail(email)) fail(400, 'Enter a valid email address.')
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) fail(400, 'Password must be between 8 and 128 characters.')
    const admins = await env.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").first()
    const role = env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase() && admins.count === 0 ? 'admin' : 'user'
    try {
      const result = await env.DB.prepare('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(name, email, await hashPassword(password), role, nowIso()).run()
      const user = userDto({ id: result.meta.last_row_id, name, email, role })
      return json({ user, token: await createToken(user, env.JWT_SECRET) }, 201)
    } catch (error) { if (isUniqueError(error)) fail(409, 'An account with that email already exists.'); throw error }
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const body = await request.json()
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first()
    if (!row || typeof body.password !== 'string' || !(await verifyPassword(body.password, row.password_hash))) fail(401, 'Email or password is incorrect.')
    const user = userDto(row)
    return json({ user, token: await createToken(user, env.JWT_SECRET) })
  }

  if (path === '/api/events' && method === 'GET') return json({ events: await upcomingEvents(env.DB, Object.fromEntries(url.searchParams)) })
  if (path === '/api/events/search' && method === 'GET') return json({ events: await upcomingEvents(env.DB, Object.fromEntries(url.searchParams)) })

  if (path === '/api/admin/users' && method === 'GET') {
    await requireAdmin(request, env)
    const limit = Number(url.searchParams.get('limit') || 25)
    const offset = Number(url.searchParams.get('offset') || 0)
    const query = (url.searchParams.get('q') || '').trim()
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) fail(400, 'Page size must be between 1 and 100.')
    if (!Number.isSafeInteger(offset) || offset < 0) fail(400, 'Page offset must be zero or greater.')
    if (query.length > 100) fail(400, 'Search must be 100 characters or fewer.')
    const pattern = `%${query}%`
    const where = query ? ' WHERE name LIKE ? OR email LIKE ?' : ''
    const [page, count] = await Promise.all([
      env.DB.prepare(`SELECT id, name, email, password_hash, role, created_at FROM users${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).bind(...(query ? [pattern, pattern, limit, offset] : [limit, offset])).all(),
      env.DB.prepare(`SELECT COUNT(*) AS total FROM users${where}`).bind(...(query ? [pattern, pattern] : [])).first(),
    ])
    return json({
      users: (page.results || []).map(row => ({ id: row.id, name: row.name, email: row.email, passwordHash: row.password_hash, role: row.role, createdAt: row.created_at })),
      total: count.total,
      limit,
      offset,
    })
  }

  if (path === '/api/events' && method === 'POST') {
    await requireAdmin(request, env)
    const fields = validateEvent(await request.json())
    try {
      const result = await env.DB.prepare(`INSERT INTO events (event_code,name,venue,category,starts_at,ticket_price,seats_available,created_at)
        VALUES (?,?,?,?,?,?,?,?)`).bind(fields.event_code, fields.name, fields.venue, fields.category, fields.starts_at, fields.ticket_price, fields.seats_available, nowIso()).run()
      const event = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(result.meta.last_row_id).first()
      return json({ event: eventDto(event) }, 201)
    } catch (error) { if (isUniqueError(error)) fail(409, 'That event code is already in use.'); throw error }
  }

  const addSeatsMatch = path.match(/^\/api\/events\/(\d+)\/add-seats$/)
  if (addSeatsMatch && method === 'POST') {
    await requireAdmin(request, env)
    const { seats } = await request.json()
    if (!safeInteger(seats) || seats < 1) fail(400, 'Seats must be a whole number of at least 1.')
    const updated = await env.DB.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?').bind(seats, Number(addSeatsMatch[1])).run()
    if (!updated.meta.changes) fail(404, 'Event not found.')
    const event = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(Number(addSeatsMatch[1])).first()
    return json({ event: eventDto(event) })
  }

  const bookMatch = path.match(/^\/api\/events\/(\d+)\/book$/)
  if (bookMatch && method === 'POST') {
    const user = await authenticated(request, env)
    const { tickets } = await request.json()
    if (!safeInteger(tickets) || tickets < 1) fail(400, 'Tickets must be a whole number of at least 1.')
    const eventId = Number(bookMatch[1])
    const event = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(eventId).first()
    if (!event) fail(404, 'Event not found.')
    if (new Date(event.starts_at) <= new Date()) fail(400, 'This event has already started or passed.')
    if (tickets > event.seats_available) fail(400, `Only ${event.seats_available} seats are available.`)
    if (!safeInteger(event.ticket_price * tickets)) fail(400, 'The booking total is too large to process.')
    try {
      const result = await env.DB.prepare(`INSERT INTO bookings (user_id,event_id,tickets,total_price,booked_at,status)
        VALUES (?,?,?,?,?,'confirmed')`).bind(user.id, eventId, tickets, event.ticket_price * tickets, nowIso()).run()
      const booking = await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(result.meta.last_row_id).first()
      return json({ booking: bookingDto(booking) }, 201)
    } catch (error) {
      const message = String(error.message)
      if (/EVENT_NOT_FOUND/.test(message)) fail(404, 'Event not found.')
      if (/EVENT_STARTED/.test(message)) fail(400, 'This event has already started or passed.')
      if (/INSUFFICIENT_SEATS/.test(message)) fail(400, 'There are not enough seats remaining.')
      throw error
    }
  }

  if (path === '/api/bookings/me' && method === 'GET') {
    const user = await authenticated(request, env)
    const result = await env.DB.prepare(`SELECT b.*,e.event_code,e.name AS event_name,e.venue,e.category,e.starts_at,e.ticket_price,e.seats_available
      FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.user_id=? ORDER BY b.booked_at DESC`).bind(user.id).all()
    return json({ bookings: (result.results || []).map(row => ({
      ...bookingDto(row),
      event: { id: row.event_id, eventCode: row.event_code, name: row.event_name, venue: row.venue, category: row.category, startsAt: row.starts_at, ticketPrice: row.ticket_price, seatsAvailable: row.seats_available },
    })) })
  }

  const cancelMatch = path.match(/^\/api\/bookings\/(\d+)\/cancel$/)
  if (cancelMatch && method === 'POST') {
    const user = await authenticated(request, env)
    const bookingId = Number(cancelMatch[1])
    const booking = await env.DB.prepare('SELECT * FROM bookings WHERE id=? AND user_id=?').bind(bookingId, user.id).first()
    if (!booking) fail(404, 'Booking not found.')
    if (booking.status === 'cancelled') fail(409, 'This booking has already been cancelled.')
    try {
      const updated = await env.DB.prepare("UPDATE bookings SET status='cancelled', cancelled_at=? WHERE id=? AND status='confirmed'").bind(nowIso(), bookingId).run()
      if (!updated.meta.changes) fail(409, 'This booking has already been cancelled.')
    } catch (error) { if (/EVENT_STARTED/.test(String(error.message))) fail(400, 'A booking cannot be cancelled after the event starts.'); throw error }
    const cancelled = await env.DB.prepare('SELECT * FROM bookings WHERE id=?').bind(bookingId).first()
    return json({ booking: bookingDto(cancelled) })
  }

  const updateMatch = path.match(/^\/api\/events\/(\d+)$/)
  if (updateMatch && method === 'PUT') {
    await requireAdmin(request, env)
    const id = Number(updateMatch[1])
    const existing = await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(id).first()
    if (!existing) fail(404, 'Event not found.')
    const fields = validateEvent(await request.json(), true)
    if (!Object.keys(fields).length) fail(400, 'Provide at least one event field to update.')
    if (fields.seats_available !== undefined) {
      const confirmed = await env.DB.prepare("SELECT COALESCE(SUM(tickets),0) AS tickets FROM bookings WHERE event_id=? AND status='confirmed'").bind(id).first()
      if (fields.seats_available < confirmed.tickets) fail(400, `Available seats cannot be fewer than ${confirmed.tickets} confirmed tickets.`)
    }
    const columns = Object.keys(fields)
    try {
      await env.DB.prepare(`UPDATE events SET ${columns.map(column => `${column}=?`).join(',')} WHERE id=?`).bind(...columns.map(column => fields[column]), id).run()
      return json({ event: eventDto(await env.DB.prepare('SELECT * FROM events WHERE id=?').bind(id).first()) })
    } catch (error) { if (isUniqueError(error)) fail(409, 'That event code is already in use.'); throw error }
  }

  if (updateMatch && method === 'DELETE') {
    await requireAdmin(request, env)
    const id = Number(updateMatch[1])
    if (!await env.DB.prepare('SELECT id FROM events WHERE id=?').bind(id).first()) fail(404, 'Event not found.')
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM bookings WHERE event_id=?').bind(id).first()
    if (count.count) fail(409, 'This event has booking history and cannot be deleted.')
    await env.DB.prepare('DELETE FROM events WHERE id=?').bind(id).run()
    return new Response(null, { status: 204 })
  }
  fail(404, 'Route not found.')
}

function asset(pathname) {
  const item = STATIC_ASSETS[pathname]
  if (!item) return null
  const decoded = atob(item.body)
  const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0))
  return new Response(bytes, { headers: { 'content-type': item.type, 'cache-control': pathname === '/' ? 'no-cache' : 'public, max-age=31536000, immutable' } })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      try {
        if (!env.JWT_SECRET) fail(500, 'JWT_SECRET is not configured.')
        return await api(request, env)
      } catch (error) {
        if (error instanceof SyntaxError) return json({ error: 'Request body must contain valid JSON.' }, 400)
        const status = Number.isInteger(error.status) ? error.status : 500
        return json({ error: status === 500 ? 'An unexpected server error occurred.' : error.message }, status)
      }
    }
    return asset(url.pathname) || asset('/')
  },
}
