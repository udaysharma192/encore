import 'dotenv/config'
import { createApp } from './app.js'
import { createDatabase } from './database.js'

const port = Number(process.env.PORT || 5000)
const database = createDatabase(process.env.DB_PATH || './data/encore.sqlite')
const app = createApp({ database, jwtSecret: process.env.JWT_SECRET })
const server = app.listen(port, () => console.log(`Encore API listening on http://localhost:${port}`))

function shutdown() {
  server.close(() => {
    database.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
