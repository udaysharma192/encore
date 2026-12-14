# Encore — Event Ticket Booking System

Encore is a full-stack event discovery and ticket booking application. The frontend uses React, Vite, Tailwind CSS, and Lucide; the backend is a REST API built with Node.js, Express, SQLite, JWT, and bcrypt.

## Features

- Register and sign in with hashed passwords and JWT sessions.
- Browse, search, and filter upcoming events.
- Book tickets with transactional seat updates and booking price snapshots.
- View personal bookings and cancel before an event starts.
- Admin event create, update, delete, and add-seat operations.
- SQLite database persisted to `backend/data/encore.sqlite`.

## Requirements

- Node.js 20 or newer.
- npm.

## Run locally

### 1. Configure and seed the backend

In PowerShell:

```powershell
cd backend
Copy-Item .env.example .env
```

Generate a secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and replace the `JWT_SECRET` placeholder in `backend/.env`.

Then run:

```powershell
npm install
npm run seed-events
npm run create-admin -- admin@example.test
npm run dev
```

The admin command asks for a display name and password. The API listens on `http://localhost:5000`.

With npm 11, if package install scripts are blocked, approve and rebuild the SQLite driver with `npm install-scripts approve better-sqlite3` and `npm rebuild better-sqlite3`.

### 2. Start the frontend

Open another terminal at the project root:


```powershell
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`.

## Backend tests

```powershell
cd backend
npm test
```

The API suite exercises registration and login, admin authorization, unique event codes, search, booking totals, seat counts, past-event rules, cancellation ownership, and admin seat/event changes.

## API routes

| Method | Route | Access |
| --- | --- | --- |
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/events` | Public |
| GET | `/api/events/search` | Public |
| POST | `/api/events` | Admin |
| PUT | `/api/events/:id` | Admin |
| DELETE | `/api/events/:id` | Admin; events with booking history are retained |
| POST | `/api/events/:id/book` | Signed in |
| POST | `/api/events/:id/add-seats` | Admin |
| GET | `/api/bookings/me` | Signed in |
| POST | `/api/bookings/:id/cancel` | Booking owner, before event start |

Search accepts `q`, `name`, `venue`, `category`, `from`, `to`, `minPrice`, and `maxPrice` query parameters.

## Development notes

Booking and cancellation use SQLite transactions so inventory and booking status change together. Prices are stored on each booking at the time of purchase. Email and event-code uniqueness are enforced by SQLite constraints as well as API validation.

## My AI Usage

ChatGPT through Codex was used to scaffold the frontend, backend API, SQLite schema, and acceptance tests, and to connect the user interface to the API. I used the generated code as a starting point, then ran the backend test suite and production frontend build to catch and correct integration issues. AI sped up repetitive setup and let me focus on the booking rules and flow; I should be ready to explain each route, transaction, and test during review.


## Live site

The deployed Encore website is available at https://encore.encouragingloon.chatgpt.site.
