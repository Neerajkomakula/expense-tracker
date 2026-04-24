# Expense Tracker

A full-stack personal finance tool to record, filter, and review your expenses.

**Live demo →** *(link added after deployment)*

---

## Features

- **Add Expense** — form with existing/new category selection, amount, description, and date (current or custom with confirmation)
- **Expense Table** — 10 per page, click any row to see full details or delete
- **Filter by Category** — dropdown of all unique categories; default shows all
- **Sort by Date** — toggle newest/oldest with a single click
- **Running Total** — live ₹ total for the current filtered view
- **Duplicate Detection** — warns before saving the same category + amount + date within 30 minutes
- **Idempotency** — safe against double-clicks, network retries, and page-refresh resubmits
- **Manage Categories** — delete categories that have no expenses attached

---

## Tech Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Frontend | HTML · CSS · Vanilla JS           |
| Backend  | Node.js · Express.js              |
| Database | MongoDB (local) / MongoDB Atlas (production) |
| ODM      | Mongoose                          |
| Deploy   | Render · Vercel                   |

---

## Local Setup

### Prerequisites
- Node.js 18+ — [nodejs.org](https://nodejs.org)
- MongoDB Community — [mongodb.com/try/download/community](https://www.mongodb.com/try/download/community)

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USERNAME/expense-tracker.git
cd expense-tracker

# 2. Install dependencies
cd backend
npm install

# 3. Create .env (already present locally, but not committed to git)
#    backend/.env
PORT=3000
MONGO_URI=mongodb://localhost:27017/expensetracker

# 4. Start MongoDB (Windows)
net start MongoDB

# 5. Start the server
node server.js
```

Then open **http://localhost:3000** in your browser.

> **Windows shortcut:** double-click `start.bat` in the project root — it handles steps 4 and 5 automatically.

---

## Deployment

### Option A — Render (recommended)

Render runs the app as a persistent Node.js process, which works best with MongoDB Atlas.

1. **MongoDB Atlas** — create a free cluster at [cloud.mongodb.com](https://cloud.mongodb.com)
   - Add a database user
   - Whitelist `0.0.0.0/0` under Network Access
   - Copy the connection string: `mongodb+srv://user:pass@cluster.mongodb.net/expensetracker`

2. **Render** — go to [render.com](https://render.com) → New → Web Service
   - Connect your GitHub repo
   - Render auto-detects `render.yaml` in the repo root
   - Set the `MONGO_URI` environment variable to your Atlas connection string
   - Deploy

### Option B — Vercel

1. Install the Vercel CLI: `npm i -g vercel`
2. Set the MongoDB Atlas URI as a Vercel environment variable:
   `vercel env add MONGO_URI`
3. Deploy: `vercel --prod`

The `vercel.json` in the root routes all traffic through `backend/server.js`.

---

## API Reference

### Expenses

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/expenses` | Create a new expense |
| `GET` | `/expenses` | List expenses (filter, sort, paginate) |
| `DELETE` | `/expenses/:id` | Delete an expense by ID |

**POST /expenses — Request body**
```json
{
  "amount": 500,
  "category": "food and drink",
  "description": "Lunch at restaurant",
  "date": "2026-04-25T13:00:00Z",
  "idempotency_key": "uuid-v4-string",
  "force": false
}
```

**GET /expenses — Query parameters**
| Param | Values | Default |
|-------|--------|---------|
| `page` | integer | `1` |
| `limit` | integer | `10` |
| `sort` | `date_desc` / `date_asc` | `date_desc` |
| `category` | category name / `all` | `all` |

**Response (GET /expenses)**
```json
{
  "expenses": [...],
  "total": 20,
  "totalAmount": 8637,
  "page": 1,
  "totalPages": 2
}
```

### Categories

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/categories` | All categories |
| `GET` | `/categories/empty` | Categories with 0 expenses |
| `DELETE` | `/categories/:type` | Delete a category with 0 expenses |

---

## Data Models

### Expense
```
_id             ObjectId
amount          Number (rounded to 2 decimal places)
category        String (stored lowercase)
description     String (stored as-is)
date            Date
created_at      Date (auto)
idempotency_key String (unique, sparse)
```

**Indexes**
```
{ category: 1, date: -1 }
{ category: 1, amount: 1, date: 1 }
{ idempotency_key: 1 }  (unique sparse)
```

### Category
```
_id    ObjectId
type   String (unique, lowercase)
active Boolean
```

**Index:** `{ type: 1, active: -1 }`

---

## System Design Notes

### Idempotency (handling retries & double-submits)
A UUID is generated when the "Add Expense" form opens. Every submit attempt for that form session sends the same UUID as `idempotency_key`. The server stores it with the record and returns the existing record on any subsequent request with the same key — so network retries and double-clicks are safe.

### Duplicate Detection
Before saving, the server checks: *same category + same amount + same calendar date (not time), created within the last 30 minutes.* If found, it returns HTTP 409. The frontend shows a confirmation popup; the user can override with "Add Anyway" which resends with `force: true`.

**Why date-only (not datetime)?** A user recording "₹500 food on Apr 25" at 2pm and again at 2:01pm is likely a mistake. But "₹500 food at 9am" and "₹500 food at 1pm" on the same day are genuinely two different meals — yet both have the same date. Checking exact time would miss the human-error case.

### Design Patterns

**Factory (`ExpenseFactory.create`)** — normalises raw form data (lowercase category, rounded amount, trimmed description) into a clean API payload before it leaves the frontend.

**Strategy (`SortStrategy`)** — the sort configuration (API param, icon, label) is stored as a keyed object so toggling sort is a single state change, not scattered conditionals.

### Category Lifecycle
- Created automatically when a new expense is saved
- Remains in the dropdown even when all its expenses are deleted (intentional — category stays usable)
- Visible in "Manage Categories" only when it has 0 expenses (eligible for explicit deletion)
- Permanently removed from the database only via "Manage Categories → Delete"
