'use strict';
const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema({
  amount: {
    type: Number,
    required: true,
    min: 0.01
  },
  category: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  description: {
    type: String,
    required: true,
    trim: true
  },
  date: {
    type: Date,
    required: true
  },
  created_at: {
    type: Date,
    default: Date.now
  },
  // Used for idempotency: client sends a UUID per form submission
  idempotency_key: {
    type: String,
    sparse: true,
    unique: true
  }
});

// Indexes specified in the design
expenseSchema.index({ category: 1, date: -1 });
expenseSchema.index({ category: 1, amount: 1, date: 1 });

module.exports = mongoose.model('Expense', expenseSchema);
