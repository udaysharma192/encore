import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownUp, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown,
  Compass, Heart, MapPin, Menu, Minus, Plus, Search, SlidersHorizontal,
  Sparkles, Ticket, X,
} from 'lucide-react'
import { apiRequest, clearSession, fromApiBooking, fromApiEvent, getStoredUser, storeSession, toApiEvent } from './api.js'

const initialEvents = [
  {
    id: 1, code: 'ENC-2027-001', name: 'The Midnight Garden', category: 'Music',
    venue: 'The Glasshouse', location: 'Mumbai, Maharashtra', date: '2027-01-24T19:30:00',
    price: 2499, seats: 42, tag: 'Selling fast', tone: 'rose', art: 'garden',
    eyebrow: 'AN INTIMATE LIVE SHOW',
  },
  {
    id: 2, code: 'ENC-2027-002', name: 'Future, Reimagined', category: 'Talks',
    venue: 'Nehru Centre', location: 'Worli, Mumbai', date: '2027-01-28T10:00:00',
    price: 1800, seats: 126, tag: 'New', tone: 'lilac', art: 'future',
    eyebrow: 'IDEAS FOR WHAT COMES NEXT',
  },
  {
    id: 3, code: 'ENC-2027-003', name: 'A Little More Jazz', category: 'Music',
    venue: 'Blue Note Room', location: 'Bandra, Mumbai', date: '2027-02-02T20:00:00',
    price: 3200, seats: 18, tag: 'Almost gone', tone: 'blue', art: 'jazz',
    eyebrow: 'AN EVENING IN BLUE',
  },
  {
    id: 4, code: 'ENC-2027-004', name: 'The Art of Being Human', category: 'Theatre',
    venue: 'Prithvi Theatre', location: 'Juhu, Mumbai', date: '2027-02-08T18:30:00',
    price: 950, seats: 74, tag: 'Staff pick', tone: 'amber', art: 'theatre',
    eyebrow: 'A PLAY ABOUT ALL OF US',
  },
  {
    id: 5, code: 'ENC-2027-005', name: 'Run the City 10K', category: 'Sports',
    venue: 'Bandra Fort', location: 'Bandra, Mumbai', date: '2027-02-15T06:00:00',
    price: 799, seats: 250, tag: 'Good energy', tone: 'lime', art: 'run',
    eyebrow: 'YOUR CITY. YOUR PACE.',
  },
  {
    id: 6, code: 'ENC-2027-006', name: 'Supper Club: Coastal', category: 'Food',
    venue: 'O Pedro', location: 'BKC, Mumbai', date: '2027-02-19T19:00:00',
    price: 4100, seats: 9, tag: 'Only 9 left', tone: 'orange', art: 'supper',
    eyebrow: 'A TABLE WORTH GATHERING FOR',
  },
]

const categories = ['All experiences', 'Music', 'Talks', 'Theatre', 'Sports', 'Food']
const money = (value) => `₹${Number(value).toLocaleString('en-IN')}`
const toLocalInputDate = (value) => {
  const date = new Date(value)
  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function dateParts(value) {
  const date = new Date(value)
  return {
    month: date.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase(),
    day: date.toLocaleDateString('en-IN', { day: '2-digit' }),
    full: date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long' }),
    time: date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
  }
}

function EventPoster({ event, compact = false }) {
  return (
    <div className={`poster poster-${event.art} ${compact ? 'poster-compact' : ''}`}>
      <div className="poster-grain" />
      <span className="poster-kicker">{event.eyebrow}</span>
      <span className="poster-art-label">{event.art === 'garden' ? 'MG' : event.art === 'jazz' ? 'JAZZ' : event.art === 'future' ? '∞' : event.art === 'theatre' ? 'ACT I' : event.art === 'run' ? '10K' : 'TABLE 01'}</span>
      <span className="poster-foot">ENCORE&nbsp; · &nbsp;LIVE EXPERIENCES</span>
    </div>
  )
}

function Header({ active, setActive, user, onAuth, onSignOut, onMenu }) {
  const [profileOpen, setProfileOpen] = useState(false)
  useEffect(() => {
    if (!profileOpen) return
    const closeOnOutsideClick = (event) => {
      if (event.target instanceof Element && !event.target.closest('.account-menu')) setProfileOpen(false)
    }
    const closeOnEscape = (event) => { if (event.key === 'Escape') setProfileOpen(false) }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [profileOpen])
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="#home" onClick={() => setActive('discover')} aria-label="Encore home">
          <span className="brand-mark">e</span><span>encore<span className="brand-period">.</span></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <button className={active === 'discover' ? 'nav-link active' : 'nav-link'} onClick={() => setActive('discover')}>Discover</button>
          <button className={active === 'bookings' ? 'nav-link active' : 'nav-link'} onClick={() => setActive('bookings')}>My bookings</button>
          {user?.role === 'admin' && <button className={active === 'manage' ? 'nav-link active' : 'nav-link'} onClick={() => setActive('manage')}>Manage events</button>}
          {user?.role === 'admin' && <button className={active === 'users' ? 'nav-link active' : 'nav-link'} onClick={() => setActive('users')}>Users</button>}
        </nav>
        <div className="top-actions">
          <button className="city-button" aria-label="Current city"><MapPin size={15} /> Mumbai <ChevronDown size={14} /></button>
          {user ? <div className="account-menu">
            <button className="avatar-button" aria-label="Open account menu" aria-expanded={profileOpen} aria-haspopup="menu" onClick={() => setProfileOpen((open) => !open)}>{user.name.slice(0, 1).toUpperCase()}</button>
            {profileOpen && <div className="profile-popover" role="menu">
              <div className="profile-summary"><strong>{user.name}</strong><span>{user.email}</span><span className={`profile-role ${user.role === 'admin' ? 'profile-role-admin' : ''}`}>{user.role === 'admin' ? 'Admin' : 'Member'}</span></div>
              <button className="profile-signout" role="menuitem" onClick={() => { setProfileOpen(false); onSignOut() }}>Sign out</button>
            </div>}
          </div> : <><button className="signin-button" onClick={onAuth}>Sign in <ArrowUpRight size={15} /></button><button className="mobile-signin" onClick={onAuth}>Sign in</button></>}
          <button className="mobile-menu" onClick={onMenu} aria-label="Open navigation"><Menu size={21} /></button>
        </div>
      </div>
    </header>
  )
}

function EventCard({ event, onBook, saved, toggleSave }) {
  const date = dateParts(event.date)
  const disabled = event.seats < 1 || new Date(event.date) <= new Date()
  return (
    <article className="event-card">
      <div className="card-art-wrap">
        <EventPoster event={event} />
        <span className="event-tag">{event.tag}</span>
        <button className={`save-button ${saved ? 'saved' : ''}`} onClick={() => toggleSave(event.id)} aria-label={saved ? 'Remove from saved' : 'Save event'}><Heart size={17} fill={saved ? 'currentColor' : 'none'} /></button>
        <div className="date-stamp"><span>{date.month}</span><strong>{date.day}</strong></div>
      </div>
      <div className="event-info">
        <div className="event-meta"><span>{event.category}</span><i /> <span>{date.time}</span></div>
        <h3>{event.name}</h3>
        <p className="event-venue"><MapPin size={14} /> {event.venue}<span className="meta-divider">·</span>{event.location.split(',')[0]}</p>
        <div className="event-bottom">
          <div className="price"><strong>{money(event.price)}</strong><span> / person</span></div>
          <button className="book-button" disabled={disabled} onClick={() => onBook(event)}>{disabled ? 'Unavailable' : 'Get tickets'}<ArrowRight size={15} /></button>
        </div>
      </div>
    </article>
  )
}

function BookingModal({ event, close, onConfirm, user, onAuth }) {
  const [count, setCount] = useState(2)
  const [done, setDone] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  if (!event) return null
  const date = dateParts(event.date)
  const confirm = async () => {
    if (!user) { onAuth(); return }
    setSaving(true); setError('')
    try { await onConfirm(event, count); setDone(true) }
    catch (bookingError) { setError(bookingError.message) }
    finally { setSaving(false) }
  }
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section className="booking-modal" role="dialog" aria-modal="true" aria-label="Book tickets">
        <button className="modal-close" onClick={close} aria-label="Close"><X size={19} /></button>
        {done ? <div className="success-state"><span className="success-icon"><Check size={25} /></span><span className="eyebrow">YOU'RE ON THE LIST</span><h2>It's happening.</h2><p>{count} {count === 1 ? 'ticket is' : 'tickets are'} confirmed for <strong>{event.name}</strong>.</p><button className="primary-button" onClick={close}>Lovely, thanks <ArrowRight size={16} /></button></div> : <>
          <EventPoster event={event} compact />
          <div className="modal-body">
            <span className="eyebrow">{event.category} · {date.full}</span>
            <h2>{event.name}</h2>
            <p className="modal-venue"><MapPin size={15} /> {event.venue}, {event.location}</p>
            <div className="ticket-row"><div><strong>General admission</strong><span>Standard entry · all ages</span></div><strong className="modal-price">{money(event.price)}</strong></div>
            <div className="quantity-row"><div><strong>How many?</strong><span>{event.seats} seats left</span></div><div className="stepper"><button disabled={count <= 1} onClick={() => setCount(count - 1)} aria-label="Remove one ticket"><Minus size={15} /></button><strong>{count}</strong><button disabled={count >= Math.min(event.seats, 8)} onClick={() => setCount(count + 1)} aria-label="Add one ticket"><Plus size={15} /></button></div></div>
            <div className="total-row"><span>Total · {count} {count === 1 ? 'ticket' : 'tickets'}</span><strong>{money(event.price * count)}</strong></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button full-button" disabled={saving} onClick={confirm}>{saving ? 'Confirming…' : user ? 'Confirm booking' : 'Sign in to continue'}<ArrowRight size={16} /></button>
            <p className="fine-print"><Check size={13} /> Cancel any time before the event starts</p>
          </div>
        </>}
      </section>
    </div>
  )
}

function AuthModal({ close, onAuthenticate }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setError(''); setSaving(true)
    try { await onAuthenticate({ mode, name, email, password }); close() }
    catch (authError) { setError(authError.message) }
    finally { setSaving(false) }
  }
  return <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}><section className="auth-modal" role="dialog" aria-modal="true" aria-label="Sign in"><button className="modal-close" onClick={close} aria-label="Close"><X size={19} /></button><div className="auth-logo"><span className="brand-mark">e</span></div><span className="eyebrow">YOUR NEXT GREAT NIGHT STARTS HERE</span><h2>{mode === 'login' ? 'Welcome back.' : 'Come on in.'}</h2><p className="auth-intro">{mode === 'login' ? 'Sign in to keep all your plans in one place.' : 'Create an account and make room for more.'}</p><form onSubmit={submit} className="auth-form">{mode === 'register' && <label>Your name<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="What should we call you?" required /></label>}<label>Email address<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required /></label><label>Password<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" minLength="8" required /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-button full-button" type="submit" disabled={saving}>{saving ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={16} /></button></form><p className="auth-switch">{mode === 'login' ? 'New to Encore?' : 'Already have an account?'} <button onClick={() => { setError(''); setMode(mode === 'login' ? 'register' : 'login') }}>{mode === 'login' ? 'Create account' : 'Sign in'}</button></p></section></div>
}

function BookingsView({ bookings, onCancel, onDiscover }) {
  return <main className="content-wrap subpage"><div className="page-heading"><span className="eyebrow">YOUR PLANS, ALL IN ONE PLACE</span><h1>My bookings<span className="brand-period">.</span></h1><p>All the good things you have coming up.</p></div>{bookings.length ? <div className="booking-list">{bookings.map((b) => { const d = dateParts(b.event.date); return <article className="booking-item" key={b.id}><div className="booking-date"><span>{d.month}</span><strong>{d.day}</strong></div><div className="booking-detail"><span className="eyebrow">{b.status === 'cancelled' ? 'CANCELLED' : `BOOKING ${b.id}`}</span><h3>{b.event.name}</h3><p><CalendarDays size={14} />{d.full}, {d.time}<span>·</span><MapPin size={14} />{b.event.venue}</p></div><div className="booking-count"><strong>{b.tickets}</strong><span>{b.tickets === 1 ? 'ticket' : 'tickets'}</span></div><div className="booking-total"><strong>{money(b.total)}</strong><span>{b.status === 'cancelled' ? 'Refund initiated' : 'Confirmed'}</span></div>{b.status !== 'cancelled' && new Date(b.event.date) > new Date() && <button className="cancel-link" onClick={() => onCancel(b.id)}>Cancel</button>}</article>})}</div> : <div className="empty-state"><div className="empty-icon"><Ticket size={28} /></div><h3>No plans yet.</h3><p>Your next favourite memory is waiting to be made.</p><button className="primary-button" onClick={onDiscover}>Explore experiences <ArrowRight size={16} /></button></div>}</main>
}

function ManageView({ events, onAdd, onUpdate, onDelete, onAddSeats }) {
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [seatEvent, setSeatEvent] = useState(null)
  const [seatCount, setSeatCount] = useState('')
  const [form, setForm] = useState({ name: '', code: '', category: 'Music', venue: '', date: '', price: '', seats: '' })
  const emptyForm = () => ({ name: '', code: '', category: 'Music', venue: '', date: '', price: '', seats: '' })
  const fillForm = (event) => ({ name: event.name, code: event.code, category: event.category, venue: event.venue, date: toLocalInputDate(event.date), price: event.price, seats: event.seats })
  const submit = (e) => {
    e.preventDefault()
    if (editingId) onUpdate(editingId, form)
    else onAdd({ ...form, id: Date.now(), price: Number(form.price), seats: Number(form.seats), location: 'Mumbai, Maharashtra', tag: 'Just added', tone: 'lilac', art: 'future', eyebrow: 'A NEW ENCORE EXPERIENCE' })
    setShowForm(false); setEditingId(null); setForm(emptyForm())
  }
  const editEvent = (event) => { setForm(fillForm(event)); setEditingId(event.id); setShowForm(true); setSeatEvent(null) }
  const adjustSeats = (e) => { e.preventDefault(); const amount = Number(seatCount); if (amount > 0) onAddSeats(seatEvent, amount); setSeatEvent(null); setSeatCount('') }
  return <main className="content-wrap subpage"><div className="manage-heading"><div className="page-heading"><span className="eyebrow">THE HOUSE IS YOURS</span><h1>Manage events<span className="brand-period">.</span></h1><p>Keep the calendar feeling alive.</p></div><button className="primary-button" onClick={() => { setEditingId(null); setForm(emptyForm()); setShowForm(!showForm) }}><Plus size={16} /> Add event</button></div>{showForm && <form className="admin-form" onSubmit={submit}><div className="form-heading"><strong>{editingId ? 'Edit experience' : 'New experience'}</strong><button type="button" onClick={() => { setShowForm(false); setEditingId(null) }}><X size={17} /></button></div><div className="form-grid"><label>Event name<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label><label>Event code<input required value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="ENC-2027-007" /></label><label>Category<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{['Music', 'Talks', 'Theatre', 'Sports', 'Food'].map(c => <option key={c}>{c}</option>)}</select></label><label>Venue<input required value={form.venue} onChange={e => setForm({ ...form, venue: e.target.value })} /></label><label>Date & time<input required type="datetime-local" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label><label>Ticket price (₹)<input required type="number" min="0" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></label><label>Seats available<input required type="number" min="1" value={form.seats} onChange={e => setForm({ ...form, seats: e.target.value })} /></label></div><button className="primary-button" type="submit">{editingId ? 'Save changes' : 'Publish event'} <ArrowRight size={16} /></button></form>}{seatEvent && <form className="admin-form seat-form" onSubmit={adjustSeats}><div className="form-heading"><strong>Add seats · {events.find(e => e.id === seatEvent)?.name}</strong><button type="button" onClick={() => setSeatEvent(null)}><X size={17} /></button></div><div className="seat-add-row"><label>Additional seats<input required type="number" min="1" value={seatCount} onChange={e => setSeatCount(e.target.value)} autoFocus /></label><button className="primary-button" type="submit">Add seats <Plus size={15} /></button></div></form>}<div className="admin-table"><div className="admin-table-head"><span>EXPERIENCE</span><span>DATE</span><span>SEATS LEFT</span><span>PRICE</span><span>TOOLS</span></div>{events.map(e => <div className="admin-row" key={e.id}><div><strong>{e.name}</strong><span>{e.code} · {e.category}</span></div><span>{dateParts(e.date).full}</span><span>{e.seats}</span><strong>{money(e.price)}</strong><div className="admin-tools"><button aria-label={`Edit ${e.name}`} title="Edit event" onClick={() => editEvent(e)}><span>Edit</span></button><button aria-label={`Add seats to ${e.name}`} title="Add seats" onClick={() => { setSeatEvent(e.id); setShowForm(false) }}><Plus size={15} /></button><button aria-label={`Delete ${e.name}`} title="Delete event" onClick={() => onDelete(e.id)}><X size={16} /></button></div></div>)}</div></main>
}

function UsersView({ users, total, page, loading, error, query, onQueryChange, onPageChange }) {
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const first = total === 0 ? 0 : page * pageSize + 1
  const last = Math.min((page + 1) * pageSize, total)
  return <main className="content-wrap subpage">
    <div className="page-heading">
      <span className="eyebrow">ACCOUNT DIRECTORY</span>
      <h1>Users<span className="brand-period">.</span></h1>
      <p>People who have created an Encore account.</p>
    </div>
    <label className="users-search"><Search size={17} /><span className="sr-only">Search users by name or email</span><input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Search by name or email" /></label>
    {error && <p className="users-error" role="alert">{error}</p>}
    {loading ? <div className="users-loading" role="status">Loading accounts…</div> : users.length ? <>
      <div className="users-table-wrap">
        <table className="users-table">
          <thead><tr><th scope="col">NAME</th><th scope="col">EMAIL</th><th scope="col">PASSWORD HASH</th><th scope="col">ROLE</th><th scope="col">JOINED</th></tr></thead>
          <tbody>{users.map((account) => <tr key={account.id}>
            <td>{account.name}</td>
            <td>{account.email}</td>
            <td><code className="password-hash">{account.passwordHash}</code></td>
            <td><span className={`user-role ${account.role === 'admin' ? 'user-role-admin' : ''}`}>{account.role === 'admin' ? 'Admin' : 'Member'}</span></td>
            <td>{new Date(account.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="users-pagination">
        <span>Showing {first}–{last} of {total}</span>
        <div><button disabled={page === 0 || loading} onClick={() => onPageChange(page - 1)}>Previous</button><span>Page {page + 1} of {pageCount}</span><button disabled={page + 1 >= pageCount || loading} onClick={() => onPageChange(page + 1)}>Next</button></div>
      </div>
    </> : <div className="users-empty"><h2>{query.trim() ? 'No matching accounts.' : 'No accounts yet.'}</h2><p>{query.trim() ? 'Try another name or email address.' : 'New Encore registrations will appear here.'}</p></div>}
  </main>
}

export default function App() {
  const [events, setEvents] = useState(initialEvents)
  const [active, setActive] = useState('discover')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All experiences')
  const [sort, setSort] = useState('date')
  const [bookingEvent, setBookingEvent] = useState(null)
  const [showAuth, setShowAuth] = useState(false)
  const [user, setUser] = useState(getStoredUser)
  const [bookings, setBookings] = useState([])
  const [users, setUsers] = useState([])
  const [usersTotal, setUsersTotal] = useState(0)
  const [usersPage, setUsersPage] = useState(0)
  const [usersQuery, setUsersQuery] = useState('')
  const [usersLoading, setUsersLoading] = useState(false)
  const [usersError, setUsersError] = useState('')
  const [saved, setSaved] = useState([])
  const [mobileOpen, setMobileOpen] = useState(false)
  const [toast, setToast] = useState('')

  const filtered = useMemo(() => events.filter((event) => {
    const text = `${event.name} ${event.venue} ${event.location} ${event.category}`.toLowerCase()
    return new Date(event.date) > new Date() && text.includes(query.toLowerCase()) && (category === 'All experiences' || event.category === category)
  }).sort((a, b) => sort === 'price' ? a.price - b.price : new Date(a.date) - new Date(b.date)), [events, query, category, sort])

  const notify = (message) => { setToast(message); window.clearTimeout(notify.timer); notify.timer = window.setTimeout(() => setToast(''), 3600) }

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (category !== 'All experiences') params.set('category', category.toLowerCase())
    apiRequest(`/events/search?${params.toString()}`, { signal: controller.signal })
      .then(({ events: nextEvents }) => setEvents(nextEvents.map(fromApiEvent)))
      .catch((error) => { if (error.name !== 'AbortError') notify(error.message) })
    return () => controller.abort()
  }, [query, category])

  useEffect(() => {
    if (!user) { setBookings([]); return }
    let activeRequest = true
    apiRequest('/bookings/me').then(({ bookings: nextBookings }) => {
      if (activeRequest) setBookings(nextBookings.map(fromApiBooking))
    }).catch((error) => {
      if (activeRequest) { clearSession(); setUser(null); notify(error.message) }
    })
    return () => { activeRequest = false }
  }, [user?.id])

  useEffect(() => {
    if (active !== 'users' || user?.role !== 'admin') return
    const controller = new AbortController()
    let current = true
    setUsersLoading(true)
    setUsersError('')
    const offset = usersPage * 25
    const params = new URLSearchParams({ limit: '25', offset: String(offset) })
    if (usersQuery.trim()) params.set('q', usersQuery.trim())
    apiRequest(`/admin/users?${params.toString()}`, { signal: controller.signal }).then(({ users: nextUsers, total }) => {
      if (!current) return
      setUsers(nextUsers)
      setUsersTotal(total)
    }).catch((requestError) => {
      if (current && requestError.name !== 'AbortError') setUsersError(requestError.message)
    }).finally(() => {
      if (current) setUsersLoading(false)
    })
    return () => { current = false; controller.abort() }
  }, [active, user?.role, usersPage, usersQuery])

  const authenticate = async ({ mode, name, email, password }) => {
    const response = await apiRequest(`/auth/${mode === 'register' ? 'register' : 'login'}`, {
      method: 'POST',
      body: mode === 'register' ? { name, email, password } : { email, password },
    })
    storeSession(response)
    setUser(response.user)
    notify(`Welcome ${response.user.name}. Let's make some plans.`)
  }
  const signOut = () => { clearSession(); setUser(null); setActive('discover'); setBookings([]); notify('You have signed out.') }
  const confirmBooking = async (event, tickets) => {
    const response = await apiRequest(`/events/${event.id}/book`, { method: 'POST', body: { tickets } })
    setEvents((current) => current.map((item) => item.id === event.id ? { ...item, seats: item.seats - tickets } : item))
    const booking = { id: response.booking.id, event: { ...event }, tickets: response.booking.tickets, total: response.booking.totalPrice, status: response.booking.status, bookedAt: response.booking.bookedAt }
    setBookings((current) => [booking, ...current])
  }
  const cancelBooking = async (id) => {
    try {
      const { booking } = await apiRequest(`/bookings/${id}/cancel`, { method: 'POST', body: {} })
      setBookings((current) => current.map((item) => item.id === id ? { ...item, status: booking.status } : item))
      setEvents((current) => current.map((item) => item.id === booking.eventId ? { ...item, seats: item.seats + booking.tickets } : item))
      notify('Booking cancelled. Your seats are back in the house.')
    } catch (error) { notify(error.message) }
  }
  const addEvent = async (event) => {
    try {
      const { event: created } = await apiRequest('/events', { method: 'POST', body: toApiEvent(event) })
      setEvents((current) => [...current, fromApiEvent(created)].sort((a, b) => new Date(a.date) - new Date(b.date)))
      notify('Your event is live.')
    } catch (error) { notify(error.message) }
  }
  const updateEvent = async (id, values) => {
    try {
      const body = toApiEvent({ code: values.code, name: values.name, venue: values.venue, category: values.category, date: values.date, price: values.price, seats: values.seats })
      const { event: updated } = await apiRequest(`/events/${id}`, { method: 'PUT', body })
      setEvents((current) => current.map((item) => item.id === id ? fromApiEvent(updated) : item))
      notify('Event details updated.')
    } catch (error) { notify(error.message) }
  }
  const addSeats = async (id, seats) => {
    try {
      const { event: updated } = await apiRequest(`/events/${id}/add-seats`, { method: 'POST', body: { seats } })
      setEvents((current) => current.map((item) => item.id === id ? { ...item, seats: updated.seatsAvailable } : item))
      notify(`${seats} seats added.`)
    } catch (error) { notify(error.message) }
  }
  const deleteEvent = async (id) => {
    try {
      await apiRequest(`/events/${id}`, { method: 'DELETE' })
      setEvents((current) => current.filter((item) => item.id !== id))
      notify('Event deleted.')
    } catch (error) { notify(error.message) }
  }
  const toggleSaved = (id) => setSaved((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])

  return <div className="app-shell">
    <Header active={active} setActive={setActive} user={user} onAuth={() => setShowAuth(true)} onSignOut={signOut} onMenu={() => setMobileOpen(!mobileOpen)} />
    {mobileOpen && <div className="mobile-drawer"><button onClick={() => { setActive('discover'); setMobileOpen(false) }}>Discover</button><button onClick={() => { setActive('bookings'); setMobileOpen(false) }}>My bookings</button>{!user && <button className="mobile-auth-button" onClick={() => { setShowAuth(true); setMobileOpen(false) }}>Sign in</button>}{user?.role === 'admin' && <><button onClick={() => { setActive('manage'); setMobileOpen(false) }}>Manage events</button><button onClick={() => { setUsersPage(0); setActive('users'); setMobileOpen(false) }}>Users</button></>}{user && <div className="mobile-account"><span>{user.name}</span><small>{user.email}</small><button onClick={() => { signOut(); setMobileOpen(false) }}>Sign out</button></div>}</div>}
    {active === 'discover' ? <>
      <main>
        <section className="hero content-wrap">
          <div className="hero-copy"><span className="eyebrow hero-eyebrow"><Sparkles size={13} /> LESS SCROLLING, MORE LIVING</span><h1>Make room for<br />a little <em>more.</em></h1><p>Good nights out. New things to try. People you haven't met yet. Find your next favourite moment.</p><button className="hero-cta" onClick={() => document.getElementById('experiences')?.scrollIntoView({ behavior: 'smooth' })}>Find your thing <ArrowDownUp size={16} /></button><div className="hero-proof"><div className="proof-avatars"><span>R</span><span>A</span><span>M</span><span>S</span></div><span><strong>12k+</strong> people made plans this month</span></div></div>
          <div className="hero-art"><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/><div className="hero-ticket"><span>ENCORE PRESENTS</span><div className="hero-ticket-main">Your next<br /><i>good story.</i></div><span className="hero-ticket-bottom">MUMBAI · JAN—FEB '27</span><div className="ticket-stub"><span>ADMIT<br />ONE</span><span className="stub-mark">e.</span></div></div><div className="float-note note-top"><Sparkles size={14} /> A night to remember</div><div className="float-note note-bottom"><span className="live-dot"/> Happening near you</div></div>
          <div className="hero-scribble">Go make<br />a memory <span>↘</span></div>
        </section>

        <section className="content-wrap experience-section" id="experiences">
          <div className="section-head"><div><span className="eyebrow">THE GOOD STUFF</span><h2>Find your <em>next.</em></h2></div><button className="text-link" onClick={() => { setCategory('All experiences'); setQuery('') }}>See everything <ArrowRight size={16} /></button></div>
          <div className="toolbar"><div className="category-tabs">{categories.map((item) => <button key={item} className={category === item ? 'category-tab selected' : 'category-tab'} onClick={() => setCategory(item)}>{item}</button>)}</div><div className="toolbar-actions"><label className="search-field"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search events, venues..." /><kbd>⌘ K</kbd></label><label className="sort-field"><SlidersHorizontal size={15} /><select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort experiences"><option value="date">Soonest</option><option value="price">Price: low to high</option></select><ChevronDown size={14} /></label></div></div>
          <div className="results-note">{filtered.length} experiences, carefully picked <span>·</span> Mumbai</div>
          {filtered.length ? <div className="event-grid">{filtered.map((event) => <EventCard key={event.id} event={event} onBook={setBookingEvent} saved={saved.includes(event.id)} toggleSave={toggleSaved} />)}</div> : <div className="no-results"><Compass size={26} /><h3>Nothing on that frequency.</h3><p>Try a different search or explore all experiences.</p><button className="text-link" onClick={() => { setQuery(''); setCategory('All experiences') }}>Reset filters <ArrowRight size={15} /></button></div>}
        </section>
        <section className="bottom-banner content-wrap"><div><span className="eyebrow">MAKE IT YOURS</span><h2>Not just an event.<br /><em>A story you'll tell.</em></h2><p>From last-minute yeses to plans made weeks ahead, Encore gets you there.</p></div><div className="banner-orbit"><span>e.</span><i>Good things<br />happen live</i></div></section>
      </main>
    </> : active === 'bookings' ? <BookingsView bookings={bookings} onCancel={cancelBooking} onDiscover={() => setActive('discover')} /> : active === 'users' ? <UsersView users={users} total={usersTotal} page={usersPage} loading={usersLoading} error={usersError} query={usersQuery} onQueryChange={(value) => { setUsersQuery(value); setUsersPage(0) }} onPageChange={setUsersPage} /> : <ManageView events={events} onAdd={addEvent} onUpdate={updateEvent} onAddSeats={addSeats} onDelete={deleteEvent} />}
    <footer className="footer"><div className="content-wrap footer-inner"><a className="brand" href="#home" onClick={() => setActive('discover')}><span className="brand-mark">e</span><span>encore<span className="brand-period">.</span></span></a><span>For the love of being there.</span><span>© 2026 Encore experiences</span></div></footer>
    {bookingEvent && <BookingModal event={bookingEvent} close={() => setBookingEvent(null)} onConfirm={confirmBooking} user={user} onAuth={() => setShowAuth(true)} />}
    {showAuth && <AuthModal close={() => setShowAuth(false)} onAuthenticate={authenticate} />}
    {toast && <div className="toast"><span className="toast-check"><Check size={14} /></span>{toast}</div>}
  </div>
}
