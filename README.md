# Q-Flow — Smart Queue Management System

A full-stack hospital queue management platform built for the **U-MAX** mobile application. Q-Flow eliminates waiting room chaos by intelligently assigning tokens, prioritizing vulnerable users, and letting admins call patients in real-time — all backed by a Redis + PostgreSQL dual-layer architecture.

---

## Features

### 🎟️ Token Generation — Two-Step Flow

Token creation is split into two separate API calls to eliminate ghost tokens (tokens that exist in the DB but were never actually confirmed by the user).

**Step 1 — `POST /api/services/assign-token`**

1. **Auth check** — JWT is verified; unauthenticated requests are rejected immediately.
2. **Duplicate guard** — The system queries for any existing token with `status: WAITING` for the same user + department. If one exists, the request is denied with an informative message.
3. **Priority assessment** — The user is flagged as priority if `isSpecial === true` **or** `userAge >= 70`. This flag drives the entire counter selection phase.
4. **Shortest-queue selection**:
   - If the user is priority → only `isSpecial` counters are considered (falls back to all counters if none exist).
   - Otherwise → all non-special counters are candidates.
   - Queue lengths are fetched atomically from Redis (`LLEN queue:<counterId>`). If Redis is unavailable, it falls back to a live PostgreSQL `COUNT` query.
   - The counter with the minimum queue length is selected. Ties are broken randomly to distribute load evenly over time.
5. **Token number generation** — A global atomic counter in Redis (`INCR global:token:counter`) generates the next token number. Falls back to `MAX(tokenNumber) + 1` from Postgres if Redis is down.
6. **Estimated wait** — Calculated as `queueLength × 5 minutes` for the assigned counter.
7. **Temporary hold** — The entire assignment package (token number, counter, department, priority flag, estimated wait) is stored in Redis with a **5-minute TTL** under `assignment:<userId>:<tokenNumber>`. If the user closes the app without confirming, the slot is automatically released when the TTL expires — no manual cleanup needed.
8. **Response** — The app receives all assignment details and shows a confirmation screen to the user.

**Step 2 — `POST /api/services/confirm-token`**

Once the user taps "Confirm":

1. The token data (`tokenNumber`, `counterId`, `departmentId`, `isPriority`) is sent to the confirmation endpoint.
2. **Redis enqueue** — The token is pushed to `queue:<counterId>` via a Redis `LPUSH` inside a `MULTI/EXEC` transaction. This makes it visible to the admin dashboard immediately.
3. **Postgres commit** — A permanent `Token` record is created with `status: WAITING`. The token number is checked for uniqueness; if a collision is found (edge case), it increments until a free slot is found.
4. If the Redis TTL already expired (user took too long), a `410 Gone` is returned and the user is asked to start over.

---

### 🚦 Priority Queue Logic

Two-tier queue per counter, enforced at both the assignment and processing stages:

| Condition | Priority? | Counter assigned |
|---|---|---|
| `isSpecial: true` in request | ✅ Yes | Special counters first, then regular |
| `userAge >= 70` | ✅ Yes | Special counters first, then regular |
| Neither | ❌ No | Regular counters only |

On the admin side, if a staff member tries to click "Process Next" on a **regular** counter while a **priority** counter in the same department still has waiting tokens, the UI blocks the action and shows an error: *"Cannot process regular counter while priority counter has waiting tokens."* Priority is always served first, department-wide.

---

### 🖥️ Admin Dashboard

A responsive web dashboard at `/admin`. Protected by a session cookie (`admin-session=active`) set on login.

**Per-counter cards show:**
- Counter name and type (Priority counters get a distinct purple gradient; regular counters are plain)
- Doctor name (hardcoded per counter in the current seed data)
- Live queue length badge
- A scrollable list of all waiting tokens with their token number and a `Priority` badge if applicable
- Individual token removal (sets status → `CANCELLED` in DB, removes from Redis list)

**Global controls:**
- **Refresh** — re-fetches all queue stats from Redis
- **Process Next** — priority-first pop, then FIFO. Updates token status → `ASSIGNED` in Postgres
- **Clear All** — wipes all Redis queues (with a confirmation dialog)
- **Logout** — clears the session cookie

The layout is fully responsive: desktop gets a sidebar-style header, mobile gets a collapsible menu and a pinned bottom action bar.

---

### 🔄 Resilience & Fallbacks

The system is designed to keep working even when Redis is unavailable:

| Operation | Redis path | Fallback |
|---|---|---|
| Queue length | `LLEN queue:<id>` | `COUNT(*) WHERE status='WAITING'` in Postgres |
| Token number | `INCR global:token:counter` | `MAX(tokenNumber)+1` from Postgres |
| Queue enqueue | `LPUSH queue:<id>` | Token still committed to Postgres; re-sync possible |
| Temp assignment | `SETEX assignment:…` (5 min TTL) | Confirmation may fail with a retryable error |

---

### 🔐 Auth

- **Users** — JWT-based. Token set as `HttpOnly` cookie on login. `getUserFromRequest()` validates on every protected API call.
- **Admins** — Separate session cookie (`admin-session=active`). Admin routes check both user JWT and admin session, allowing either to access queue management endpoints.
- Passwords hashed with `bcryptjs`.

---

### 📱 Mobile (Android via Capacitor)

The Next.js web app is wrapped as an Android APK using Capacitor. The `android/` directory contains the full native project. Safe-area CSS insets are applied site-wide to handle notches and navigation bars correctly on Android devices.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend / SSR | Next.js 16 (App Router) + React 19 |
| Mobile Wrapper | Capacitor (Android) |
| Database | PostgreSQL via Prisma ORM |
| Cache / Queue | Redis (queue lists + temp token TTL) |
| Auth | JWT + bcrypt |
| Styling | Tailwind CSS v4 + Framer Motion |
| Language | TypeScript |

---

## Project Structure

```
app/
├── page.tsx              # User home — service selection & token request flow
├── admin/                # Admin dashboard — live counter & queue management
├── login/ register/      # User auth pages
├── profile/              # User profile
├── services/             # Department service pages
└── api/
    ├── auth/             # Login / register endpoints
    ├── services/
    │   ├── assign-token/ # Phase 1 & 2: validate + intelligent counter assignment
    │   ├── confirm-token/# Phase 3: commit token to DB and Redis queue
    │   ├── departments/  # Fetch available departments
    │   └── queue/        # Admin: call next (priority-first pop)
    ├── profile/          # User profile endpoint
    └── signin/           # Admin auth

components/               # Shared UI components (Auth, Register, CompleteApplication…)
prisma/schema.prisma      # DB models: User, Admin, Department, Counter, Doctor, Token
scripts/                  # Seed scripts for departments, counters, users
```

---

## Database Models

`User` → `Token` → `Counter` → `Department` → `Doctor`

- **Token** carries `status` (`WAITING` → `PROCESSING`), `isPriority`, and links to the assigned counter and doctor.
- **Counter** has an `isSpecial` flag for priority-designated desks.

---

## Getting Started

```bash
# Install dependencies
npm install

# Set up environment variables
cp .env.example .env   # fill in DATABASE_URL, REDIS_URL, JWT_SECRET

# Run DB migrations & generate Prisma client
npx prisma migrate dev

# Seed initial data
npm run seed

# Start dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the user app.  
Admin panel is at [http://localhost:3000/admin](http://localhost:3000/admin).

---

## Deployment

See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for Vercel + managed Redis/PostgreSQL setup notes.
