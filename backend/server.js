'use strict';
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const expenseRoutes  = require('./routes/expenses');
const categoryRoutes = require('./routes/categories');

const app      = express();
const PORT     = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/expensetracker';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.use('/expenses',   expenseRoutes);
app.use('/categories', categoryRoutes);

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// --- Connection caching for serverless environments (Vercel) ---
let _connected = false;
async function connectDB() {
  if (_connected) return;
  await mongoose.connect(MONGO_URI);
  _connected = true;
  console.log('Connected to MongoDB:', MONGO_URI.replace(/:\/\/.*@/, '://***@'));
}

// In a long-running process (Render / local), connect once then start listening.
// In serverless (Vercel), connectDB() is called per-request via the exported handler.
if (require.main === module) {
  connectDB()
    .then(() => app.listen(PORT, () => console.log(`Expense Tracker → http://localhost:${PORT}`)))
    .catch(err => {
      console.error('MongoDB connection failed:', err.message);
      console.error('Make sure MongoDB is running. Local: net start MongoDB');
      process.exit(1);
    });
} else {
  // Vercel: export handler, connect lazily per request
  app.use(async (_req, _res, next) => { await connectDB(); next(); });
}

module.exports = app;
