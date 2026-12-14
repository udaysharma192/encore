import 'dotenv/config'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { createDatabase } from './database.js'
import { hashPassword } from './auth.js'

const database = createDatabase(process.env.DB_PATH || './data/encore.sqlite')
const [command, emailArg] = process.argv.slice(2)

try {
  if (command === 'create-admin') {
    const email = (emailArg || '').trim().toLowerCase()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Usage: npm run create-admin -- admin@example.com')
    const prompt = createInterface({ input: stdin, output: stdout })
    const name = (await prompt.question('Admin name: ')).trim()
    const password = await prompt.question('Admin password (8+ characters): ')
    prompt.close()
    if (name.length < 2 || password.length < 8) throw new Error('Name must have at least 2 characters and password at least 8.')
    const passwordHash = await hashPassword(password)
    database.prepare('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, passwordHash, 'admin', new Date().toISOString())
    console.log(`Admin account created for ${email}`)
  } else if (command === 'seed-events') {
    const samples = [
      ['ENC-2027-001', 'The Midnight Garden', 'The Glasshouse', 'music', '2027-01-24T19:30:00+05:30', 2499, 42],
      ['ENC-2027-002', 'Future, Reimagined', 'Nehru Centre', 'talks', '2027-01-28T10:00:00+05:30', 1800, 126],
      ['ENC-2027-003', 'A Little More Jazz', 'Blue Note Room', 'music', '2027-02-02T20:00:00+05:30', 3200, 18],
      ['ENC-2027-004', 'The Art of Being Human', 'Prithvi Theatre', 'theatre', '2027-02-08T18:30:00+05:30', 950, 74],
      ['ENC-2027-005', 'Run the City 10K', 'Bandra Fort', 'sports', '2027-02-15T06:00:00+05:30', 799, 250],
      ['ENC-2027-006', 'Supper Club: Coastal', 'O Pedro', 'food', '2027-02-19T19:00:00+05:30', 4100, 9],
    ]
    const insert = database.prepare(`INSERT OR IGNORE INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    const seed = database.transaction(() => samples.map((event) => insert.run(...event.slice(0, 4), new Date(event[4]).toISOString(), ...event.slice(5), new Date().toISOString()).changes).reduce((sum, count) => sum + count, 0))
    console.log(`Added ${seed()} sample events (existing event codes were skipped).`)
  } else {
    throw new Error('Command required: create-admin <email> | seed-events')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  database.close()
}
