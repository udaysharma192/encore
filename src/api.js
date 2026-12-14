const API_BASE = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:5000/api' : '/api')
const TOKEN_KEY = 'encore.accessToken'
const USER_KEY = 'encore.user'

export const getAccessToken = () => localStorage.getItem(TOKEN_KEY)
export const getStoredUser = () => {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null') } catch { return null }
}
export const storeSession = ({ token, user }) => {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}
export const clearSession = () => {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  const headers = new Headers()
  const token = getAccessToken()
  if (token) headers.set('authorization', `Bearer ${token}`)
  if (body !== undefined) headers.set('content-type', 'application/json')
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      signal,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error(`Encore API is unavailable. Start the backend at ${API_BASE.replace(/\/api$/, '')}.`)
  }
  if (response.status === 204) return null
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`)
  return payload
}

export function toApiEvent(event) {
  return {
    eventCode: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category.toLowerCase(),
    startsAt: new Date(event.date).toISOString(),
    ticketPrice: Number(event.price),
    seatsAvailable: Number(event.seats),
  }
}

export function fromApiEvent(event) {
  const artByCategory = { music: 'garden', concert: 'garden', talks: 'future', conference: 'future', theatre: 'theatre', sports: 'run', food: 'supper' }
  return {
    id: event.id,
    code: event.eventCode,
    name: event.name,
    category: event.category.charAt(0).toUpperCase() + event.category.slice(1),
    venue: event.venue,
    location: 'Mumbai, Maharashtra',
    date: event.startsAt,
    price: event.ticketPrice,
    seats: event.seatsAvailable,
    tag: event.seatsAvailable < 12 ? `Only ${event.seatsAvailable} left` : 'Coming up',
    tone: 'lilac',
    art: artByCategory[event.category.toLowerCase()] || 'future',
    eyebrow: 'AN ENCORE LIVE EXPERIENCE',
  }
}

export function fromApiBooking(booking) {
  const event = fromApiEvent(booking.event)
  return {
    id: booking.id,
    event,
    tickets: booking.tickets,
    total: booking.totalPrice,
    status: booking.status,
    bookedAt: booking.bookedAt,
  }
}
