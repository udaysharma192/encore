CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TEXT NOT NULL
);

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  venue TEXT NOT NULL,
  category TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ticket_price INTEGER NOT NULL CHECK (ticket_price >= 0),
  seats_available INTEGER NOT NULL CHECK (seats_available >= 0),
  created_at TEXT NOT NULL
);
CREATE INDEX events_starts_at_idx ON events(starts_at);

CREATE TABLE bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  tickets INTEGER NOT NULL CHECK (tickets >= 1),
  total_price INTEGER NOT NULL CHECK (total_price >= 0),
  booked_at TEXT NOT NULL,
  cancelled_at TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled'))
);
CREATE INDEX bookings_user_id_idx ON bookings(user_id, booked_at DESC);
CREATE INDEX bookings_event_id_idx ON bookings(event_id);

CREATE TRIGGER booking_validate_before_insert
BEFORE INSERT ON bookings
BEGIN
  SELECT RAISE(ABORT, 'EVENT_NOT_FOUND') WHERE (SELECT id FROM events WHERE id = NEW.event_id) IS NULL;
  SELECT RAISE(ABORT, 'EVENT_STARTED') WHERE (SELECT starts_at FROM events WHERE id = NEW.event_id) <= NEW.booked_at;
  SELECT RAISE(ABORT, 'INSUFFICIENT_SEATS') WHERE (SELECT seats_available FROM events WHERE id = NEW.event_id) < NEW.tickets;
  SELECT RAISE(ABORT, 'BOOKING_TOTAL_MISMATCH') WHERE NEW.total_price != NEW.tickets * (SELECT ticket_price FROM events WHERE id = NEW.event_id);
END;

CREATE TRIGGER booking_reserve_seats_after_insert
AFTER INSERT ON bookings
BEGIN
  UPDATE events SET seats_available = seats_available - NEW.tickets WHERE id = NEW.event_id;
END;

CREATE TRIGGER booking_validate_cancellation
BEFORE UPDATE OF status ON bookings
WHEN OLD.status = 'confirmed' AND NEW.status = 'cancelled'
BEGIN
  SELECT RAISE(ABORT, 'EVENT_STARTED') WHERE (SELECT starts_at FROM events WHERE id = OLD.event_id) <= NEW.cancelled_at;
END;

CREATE TRIGGER booking_release_seats_after_cancellation
AFTER UPDATE OF status ON bookings
WHEN OLD.status = 'confirmed' AND NEW.status = 'cancelled'
BEGIN
  UPDATE events SET seats_available = seats_available + OLD.tickets WHERE id = OLD.event_id;
END;
