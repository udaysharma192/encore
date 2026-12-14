import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { createServer } from 'node:http'
import bcrypt from 'bcryptjs'
import { createApp } from '../src/app.js'
import { createDatabase } from '../src/database.js'

const jwtSecret = 'test-only-secret-with-adequate-length'
const fixedNow = new Date('2026-12-12T12:00:00.000Z')
let directory
let database
let server
let baseUrl

before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'encore-api-'))
  database = createDatabase(path.join(directory, 'test.sqlite'))
  const app = createApp({ database, jwtSecret, now: () => fixedNow })
  server = createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve))
  database?.close()
  if (directory) await rm(directory, { recursive: true, force: true })
})

async function request(url, { token, ...options } = {}) {
  const headers = new Headers(options.headers)
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json')
  if (token) headers.set('authorization', `Bearer ${token}`)
  const response = await fetch(`${baseUrl}${url}`, { ...options, headers })
  const body = response.status === 204 ? null : await response.json()
  return { status: response.status, body }
}

async function register(name, email) {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password: 'correct-horse-battery' }),
  })
}

async function createEvent(token, overrides = {}) {
  return request('/api/events', {
    method: 'POST',
    token,
    body: JSON.stringify({
      eventCode: 'ENC-2027-001',
      name: 'Midnight Garden',
      venue: 'The Glasshouse',
      category: 'music',
      startsAt: '2027-01-24T19:30:00.000Z',
      ticketPrice: 2500,
      seatsAvailable: 10,
      ...overrides,
    }),
  })
}

test('authentication, event admin, ticket booking and cancellation rules', async () => {
  const userResponse = await register('Asha Rao', 'asha@example.test')
  assert.equal(userResponse.status, 201)
  assert.equal(userResponse.body.user.name, 'Asha Rao')
  assert.ok(userResponse.body.token)
  assert.equal('passwordHash' in userResponse.body.user, false)
  const userToken = userResponse.body.token

  const duplicate = await register('Asha Again', 'asha@example.test')
  assert.equal(duplicate.status, 409)
  assert.match(duplicate.body.error, /email/i)

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'asha@example.test', password: 'correct-horse-battery' }),
  })
  assert.equal(login.status, 200)
  assert.ok(login.body.token)
  const badLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'asha@example.test', password: 'wrong-password' }),
  })
  assert.equal(badLogin.status, 401)

  const unauthenticatedCreate = await createEvent(undefined)
  assert.equal(unauthenticatedCreate.status, 401)

  const adminHash = await bcrypt.hash('admin-password', 4)
  database.prepare('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
    .run('Admin User', 'admin@example.test', adminHash, 'admin', fixedNow.toISOString())
  const adminLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@example.test', password: 'admin-password' }),
  })
  assert.equal(adminLogin.status, 200)
  const adminToken = adminLogin.body.token

  const created = await createEvent(adminToken)
  assert.equal(created.status, 201)
  const eventId = created.body.event.id
  assert.equal(created.body.event.seatsAvailable, 10)
  assert.equal((await createEvent(userToken, { eventCode: 'ENC-USER-001' })).status, 403)
  const duplicateCode = await createEvent(adminToken, { name: 'Different event' })
  assert.equal(duplicateCode.status, 409)
  assert.match(duplicateCode.body.error, /event code/i)

  const upcoming = await request('/api/events')
  assert.equal(upcoming.status, 200)
  assert.equal(upcoming.body.events.length, 1)
  assert.equal((await request('/api/events/search?category=music&maxPrice=2600')).body.events.length, 1)
  assert.equal((await request('/api/events/search?category=sports')).body.events.length, 0)
  assert.equal((await request('/api/events/search?q=midnight&from=2027-01-01&to=2027-01-26&minPrice=2400&maxPrice=2600')).body.events.length, 1)
  assert.equal((await request('/api/events/search?minPrice=not-a-price')).status, 400)
  assert.equal((await request(`/api/events/${eventId}/add-seats`, { method: 'POST', token: userToken, body: JSON.stringify({ seats: 5 }) })).status, 403)

  const noSeatChange = async (tickets) => {
    const result = await request(`/api/events/${eventId}/book`, { method: 'POST', token: userToken, body: JSON.stringify({ tickets }) })
    assert.equal(result.status, 400)
    assert.equal((await request('/api/events')).body.events[0].seatsAvailable, 10)
  }
  await noSeatChange(0)
  await noSeatChange(1.5)
  await noSeatChange(11)
  await noSeatChange(Number.MAX_SAFE_INTEGER + 1)

  const booking = await request(`/api/events/${eventId}/book`, { method: 'POST', token: userToken, body: JSON.stringify({ tickets: 2 }) })
  assert.equal(booking.status, 201)
  assert.equal(booking.body.booking.totalPrice, 5000)
  assert.equal(booking.body.booking.status, 'confirmed')
  assert.equal((await request('/api/events')).body.events[0].seatsAvailable, 8)

  const mine = await request('/api/bookings/me', { token: userToken })
  assert.equal(mine.status, 200)
  assert.equal(mine.body.bookings.length, 1)
  const bookingId = booking.body.booking.id
  const anotherUser = (await register('Dev Shah', 'dev@example.test')).body.token
  assert.equal((await request(`/api/bookings/${bookingId}/cancel`, { method: 'POST', token: anotherUser })).status, 404)

  const cancelled = await request(`/api/bookings/${bookingId}/cancel`, { method: 'POST', token: userToken })
  assert.equal(cancelled.status, 200)
  assert.equal(cancelled.body.booking.status, 'cancelled')
  assert.equal((await request('/api/events')).body.events[0].seatsAvailable, 10)
  assert.equal((await request(`/api/bookings/${bookingId}/cancel`, { method: 'POST', token: userToken })).status, 409)

  const pastEvent = await createEvent(adminToken, {
    eventCode: 'ENC-2026-PAST', name: 'Past event', startsAt: '2026-12-12T11:59:00.000Z', seatsAvailable: 4,
  })
  assert.equal(pastEvent.status, 201)
  assert.equal((await request('/api/events')).body.events.length, 1)
  const pastBooking = await request(`/api/events/${pastEvent.body.event.id}/book`, { method: 'POST', token: userToken, body: JSON.stringify({ tickets: 1 }) })
  assert.equal(pastBooking.status, 400)
  assert.match(pastBooking.body.error, /started|past/i)

  const addedSeats = await request(`/api/events/${eventId}/add-seats`, { method: 'POST', token: adminToken, body: JSON.stringify({ seats: 5 }) })
  assert.equal(addedSeats.status, 200)
  assert.equal(addedSeats.body.event.seatsAvailable, 15)
  const updated = await request(`/api/events/${eventId}`, { method: 'PUT', token: adminToken, body: JSON.stringify({ name: 'Midnight Garden Live' }) })
  assert.equal(updated.status, 200)
  assert.equal(updated.body.event.name, 'Midnight Garden Live')
  const duplicateUpdate = await request(`/api/events/${eventId}`, { method: 'PUT', token: adminToken, body: JSON.stringify({ eventCode: 'ENC-2026-PAST' }) })
  assert.equal(duplicateUpdate.status, 409)
  const deleteWithHistory = await request(`/api/events/${eventId}`, { method: 'DELETE', token: adminToken })
  assert.equal(deleteWithHistory.status, 409)

  const secondBooking = await request(`/api/events/${eventId}/book`, { method: 'POST', token: userToken, body: JSON.stringify({ tickets: 1 }) })
  assert.equal(secondBooking.status, 201)
  database.prepare('UPDATE events SET starts_at = ? WHERE id = ?').run('2026-12-12T11:59:00.000Z', eventId)
  const lateCancellation = await request(`/api/bookings/${secondBooking.body.booking.id}/cancel`, { method: 'POST', token: userToken })
  assert.equal(lateCancellation.status, 400)
  assert.equal((await request('/api/events')).body.events.length, 0)

  assert.equal((await request(`/api/events/${pastEvent.body.event.id}`, { method: 'DELETE', token: adminToken })).status, 204)
})
