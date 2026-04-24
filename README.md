# Expense Tracker

**Live demo →** *(added after deployment)*

---

## What is this?

This is a small personal finance tool built to answer one simple question: *where is my money going?*

You can record your daily expenses, group them by category, sort them by date, and see a running total for whatever you're currently looking at. It's meant to be used in the real world — meaning it handles things like slow networks, accidental double-clicks, and page refreshes without creating duplicate records or losing your data.

The goal was to keep the feature set small but build it like something you'd actually maintain and extend over time — not a throwaway prototype.

---

## Tech Stack

| Layer    | Technology |
|----------|-----------|
| Frontend | HTML, CSS, Vanilla JS |
| Backend  | Node.js, Express.js |
| Database | MongoDB (local) · MongoDB Atlas (production) |
| Deploy   | Render · Vercel |

---

## Features

### Adding an Expense

When you click **Add Expense**, a form slides open asking for the usual details — amount, description, and date. But the category part is a bit more thoughtful.

You get a radio choice: *use an existing category* or *create a new one*. If you pick existing, you see a dropdown of all the categories already in your database. If you pick new, you type it in — and if you accidentally include special characters, the app will flag it and ask you to confirm before proceeding.

For the date, the default is the current time, which covers most cases. But if you're recording something from earlier — say, a purchase you forgot to log — you can switch to a custom date and time. Since entering a past date is a deliberate action, the app asks you once more: *"Are you sure you want to proceed with this date and time?"* It sounds small, but those two confirmation layers (special characters + custom date) catch a lot of unintentional inputs.

Under the hood, categories are always stored in lowercase (`food and drink`) but displayed in camelCase in the table (`foodAndDrink`). Descriptions are stored exactly as you type them.

### The Expenses Table

The table shows the 10 most recent expenses by default. Clicking any row opens a modal with the full details — category, amount, date in `DD/MM/YYYY` format, time, and the full description. From there you can also delete the expense with a confirmation step.

Long descriptions are truncated in the table to keep things readable, but you always see the full text when you click into a row.

### Filtering and Sorting

There's a category dropdown above the table that lets you filter to a specific category. It always has an **All Categories** option selected by default and shows every unique category that exists in the database.

The sort button next to it toggles between newest-first and oldest-first, with an arrow icon (↓ / ↑) so you can always tell which way you're sorted at a glance.

### Running Total

Below the controls, you'll see a live total — **Total: ₹X.XX** — that reflects the expenses currently visible after your filters. So if you filter to "transport" for the month, the total tells you exactly what you spent on it.

### Managing Categories

Over time, some categories stop being used. When a category has no expenses left attached to it, it shows up in the **Manage Categories** modal, where you can permanently delete it. Until you do that, it stays available in the Add Expense dropdown — the idea being that an empty category is still usable, so we don't remove it from the form without your explicit say-so.

---

## How We Handled Real-World Edge Cases

### The Idempotency Problem

Imagine this: you fill out the expense form and click Submit. The network is slow. You don't see a response. You click Submit again. Without any protection, you now have two identical records.

We handle this with an **idempotency key** — a UUID that gets generated the moment you open the Add Expense form. Every time you click Submit for that form session, the same UUID is sent along with the request. The server checks whether it's seen that UUID before. If yes, it returns the existing record instead of creating a new one. If no, it creates it and stores the UUID alongside the expense.

The key is tied to the *form session*, not to each individual click. So retrying after a network failure is safe — you'll always get the same outcome regardless of how many times the request goes through.

```
You open the form     →  UUID "a3f9..." is generated
You click Submit      →  "a3f9..." sent → saved → 201 Created
Network drops, retry  →  "a3f9..." sent again → found → 200 (same record, no duplicate)
You close the form    →  UUID discarded
You open the form again →  fresh UUID "b7c2..." generated
```

### The Duplicate Detection Problem

Idempotency protects against *machines retrying*. But what about *humans* making the same mistake twice — for example, entering the same ₹500 grocery expense twice in the same session because they thought the first one didn't go through?

For that we have a separate duplicate check. Before saving, the server looks for any existing expense with the same category, same amount, and the same **calendar date** — and if it finds one that was created within the last 30 minutes, it returns a warning instead of saving.

The frontend then shows a popup: *"A similar expense was added less than 30 minutes ago. Do you still want to add this?"* You can dismiss it or choose **Add Anyway** — in which case the request goes through with a `force: true` flag that tells the server to skip the duplicate check.

**Why check date-only and not the exact time?**

Because the expense date is something the user chooses, not a system timestamp. Two expenses recorded as "food and drink, ₹500, April 25" within 30 minutes of each other are almost certainly the same entry submitted twice by accident. But if we compared the exact time, "9:00am" and "1:00pm" on the same day would never match — even though they're the same date, same category, same amount.

Checking date-only gives us the right behaviour: catch accidental duplicates, but still let through genuinely different transactions on the same day if the user confirms them.

### Both Protections Work Together

These two systems solve different problems and are designed to complement each other:

```
Submit button clicked
       │
       ▼
  Idempotency check  ──── same UUID in DB? ──►  Return existing record (safe retry)
       │ No
       ▼
  force flag set?
       │ Yes ──────────────────────────────────► Skip to save
       │ No
       ▼
  Duplicate check  ──── same cat+amount+date within 30min?
       │ No                      │ Yes
       ▼                         ▼
  Save → 201              409 → popup → user decides
```

---

## Design Patterns

We kept the code small, but two patterns are worth calling out because they make the frontend easier to reason about as it grows.

**Factory Pattern — `ExpenseFactory.create()`**

Before any expense data leaves the browser, it passes through `ExpenseFactory.create()`. This single function handles all the normalisation: lowercasing the category, rounding the amount to two decimal places, trimming whitespace from the description, and attaching the idempotency key. This way the rest of the form-submission code never has to think about formatting — it just calls the factory and sends the result.

**Strategy Pattern — `SortStrategy`**

Instead of scattering `if (sort === 'date_desc')` checks through the code, the sort options are defined once as a keyed object:

```js
const SortStrategy = {
  date_desc: { apiParam: 'date_desc', label: 'Newest First', icon: '↓' },
  date_asc:  { apiParam: 'date_asc',  label: 'Oldest First', icon: '↑'  }
};
```

Toggling the sort is just flipping the state key. The button label, icon, and API parameter all update in one go from the same object.

---

## Category Lifecycle

We store categories in a separate `categories` collection rather than just reading unique values off the expenses. Here's why that matters and how it works:

- When you add an expense with a new category name, the category record is created automatically.
- The category stays in the Add Expense dropdown even after all its expenses are deleted. This is intentional — you may want to keep using that category.
- When a category reaches zero expenses, it appears in **Manage Categories** as a candidate for cleanup. Deleting it there removes it from the database permanently.
- The category collection has a `{ type: 1, active: -1 }` index. The expenses collection has `{ category: 1, date: -1 }` and `{ category: 1, amount: 1, date: 1 }` indexes. The second expense index is the one used for duplicate checking.

---

## Data Models

### Expense

```
_id              ObjectId
amount           Number  (stored as 2 decimal float, e.g. 499.99)
category         String  (always lowercase, e.g. "food and drink")
description      String  (stored exactly as typed)
date             Date    (the date the expense happened)
created_at       Date    (when the record was created — auto-set)
idempotency_key  String  (unique sparse index — one per form session)
```

Indexes:
```
{ category: 1, date: -1 }           ← used for filtered + sorted list queries
{ category: 1, amount: 1, date: 1 } ← used for duplicate detection
```

### Category

```
_id     ObjectId
type    String   (unique, always lowercase)
active  Boolean  (reserved for future use)
```

Index: `{ type: 1, active: -1 }`

---

## API Reference

### Expenses

| Method | Endpoint | What it does |
|--------|----------|--------------|
| `POST` | `/expenses` | Create a new expense |
| `GET` | `/expenses` | List expenses with optional filter, sort, pagination |
| `DELETE` | `/expenses/:id` | Delete a specific expense |

**POST /expenses — request body**
```json
{
  "amount": 500,
  "category": "food and drink",
  "description": "Lunch at Punjabi dhaba",
  "date": "2026-04-25T13:00:00Z",
  "idempotency_key": "a3f9b2c1-...",
  "force": false
}
```
- `idempotency_key` — optional but strongly recommended. Pass the same UUID on retries.
- `force` — set to `true` to bypass the duplicate check after the user confirms.

**GET /expenses — query parameters**
```
page      integer     default: 1
limit     integer     default: 10
sort      date_desc / date_asc    default: date_desc
category  category name / all     default: all
```

**GET /expenses — response**
```json
{
  "expenses": [ ... ],
  "total": 20,
  "totalAmount": 8637.50,
  "page": 1,
  "totalPages": 2
}
```

### Categories

| Method | Endpoint | What it does |
|--------|----------|--------------|
| `GET` | `/categories` | All categories in the database |
| `GET` | `/categories/empty` | Categories that currently have 0 expenses |
| `DELETE` | `/categories/:type` | Permanently delete a category with 0 expenses |

---

## Local Setup

**Prerequisites:** Node.js 18+ and MongoDB Community installed.

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/expense-tracker.git
cd expense-tracker

# Install backend dependencies
cd backend
npm install

# Create your local .env file inside the backend/ folder
# (this file is in .gitignore and won't be committed)
echo PORT=3000 > .env
echo MONGO_URI=mongodb://localhost:27017/expensetracker >> .env

# Start MongoDB (Windows)
net start MongoDB

# Start the server
node server.js
```

Open **http://localhost:3000** in your browser.

> **Windows shortcut:** double-click `start.bat` in the project root — it starts MongoDB and the server in one go.

---

## Deploying to Production

The app needs two things in production: somewhere to run Node.js, and a cloud MongoDB database. Here's the simplest path.

### Step 1 — MongoDB Atlas (free)

1. Sign up at [cloud.mongodb.com](https://cloud.mongodb.com)
2. Create a free **M0** cluster
3. Under **Database Access**, create a user with a password
4. Under **Network Access**, allow connections from anywhere (`0.0.0.0/0`)
5. Click **Connect → Connect your application** and copy the connection string — it looks like:
   ```
   mongodb+srv://youruser:yourpassword@cluster0.xxxxx.mongodb.net/expensetracker
   ```

### Step 2A — Deploy on Render (recommended)

Render runs the server as a persistent Node.js process — no cold starts, no serverless surprises.

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → **New → Web Service**
3. Connect your GitHub repository
4. Render will detect `render.yaml` automatically and fill in the build and start commands
5. Add one environment variable: `MONGO_URI` = your Atlas connection string
6. Click **Deploy** — your live URL will appear once it's up

### Step 2B — Deploy on Vercel (alternative)

```bash
npm install -g vercel
vercel env add MONGO_URI        # paste your Atlas connection string
vercel --prod
```

The `vercel.json` in the root handles routing all requests through `backend/server.js`. Note that Vercel uses serverless functions, so the server wakes up on each request — the connection caching in `server.js` handles this automatically.

---

## Project Structure

```
expense-tracker/
├── backend/
│   ├── models/
│   │   ├── Expense.js       ← Mongoose schema for expenses
│   │   └── Category.js      ← Mongoose schema for categories
│   ├── routes/
│   │   ├── expenses.js      ← POST, GET, DELETE /expenses
│   │   └── categories.js    ← GET, DELETE /categories
│   ├── server.js            ← Express app, MongoDB connection, static serving
│   ├── package.json
│   └── .env                 ← not committed (PORT + MONGO_URI)
├── frontend/
│   ├── index.html           ← single page, all UI
│   ├── style.css            ← styles
│   └── app.js               ← all frontend logic
├── render.yaml              ← Render deployment config
├── vercel.json              ← Vercel deployment config
├── start.bat                ← Windows one-click startup script
└── README.md
```
