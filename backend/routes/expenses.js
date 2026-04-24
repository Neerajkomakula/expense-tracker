'use strict';
const express = require('express');
const router = express.Router();
const Expense = require('../models/Expense');
const Category = require('../models/Category');

function roundMoney(n) {
  return Math.round((parseFloat(n) + Number.EPSILON) * 100) / 100;
}

// POST /expenses — create a new expense
router.post('/', async (req, res) => {
  try {
    const { amount, category, description, date, idempotency_key, force } = req.body;

    if (!amount || !category || !description || !date) {
      return res.status(400).json({ error: 'amount, category, description, and date are required.' });
    }

    const parsedAmount = roundMoney(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: 'amount must be a positive number.' });
    }
    if (parsedAmount > 10_000_000) {
      return res.status(400).json({ error: 'amount cannot exceed ₹1,00,00,000.' });
    }

    const normalizedCategory = category.trim().toLowerCase();

    // --- Idempotency check ---
    // If client sends the same UUID again (retry/double-submit), return the stored result.
    if (idempotency_key) {
      const existing = await Expense.findOne({ idempotency_key });
      if (existing) {
        return res.status(200).json({ expense: existing, idempotent: true });
      }
    }

    // --- Duplicate detection (same category + amount + same calendar date, created within 30 min) ---
    // We compare on the UTC date of the expense (not the submission time).
    if (!force) {
      const inputDate = new Date(date);
      const startOfDay = new Date(Date.UTC(
        inputDate.getUTCFullYear(), inputDate.getUTCMonth(), inputDate.getUTCDate()
      ));
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000);

      const duplicate = await Expense.findOne({
        category: normalizedCategory,
        amount: parsedAmount,
        date: { $gte: startOfDay, $lt: endOfDay },
        created_at: { $gte: thirtyMinsAgo }
      });

      if (duplicate) {
        return res.status(409).json({
          error: 'Potential duplicate detected.',
          existing: duplicate,
          message: 'An expense with the same category, amount, and date was recorded within the last 30 minutes.'
        });
      }
    }

    const expense = new Expense({
      amount: parsedAmount,
      category: normalizedCategory,
      description: description.trim(),
      date: new Date(date),
      idempotency_key: idempotency_key || undefined
    });

    await expense.save();

    // Ensure category record exists and is active
    await Category.findOneAndUpdate(
      { type: normalizedCategory },
      { $set: { type: normalizedCategory, active: true } },
      { upsert: true }
    );

    res.status(201).json({ expense });
  } catch (err) {
    console.error('POST /expenses error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /expenses — list with optional filter, sort, pagination
router.get('/', async (req, res) => {
  try {
    const { category, sort, page = 1, limit = 10 } = req.query;

    const query = {};
    if (category && category !== 'all') {
      query.category = category.toLowerCase();
    }

    const sortOrder = sort === 'date_asc' ? { date: 1 } : { date: -1 };
    const skip = (Math.max(1, parseInt(page)) - 1) * parseInt(limit);

    const [expenses, total] = await Promise.all([
      Expense.find(query).sort(sortOrder).skip(skip).limit(parseInt(limit)),
      Expense.countDocuments(query)
    ]);

    const totalAmountResult = await Expense.aggregate([
      { $match: query },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    const totalAmount = totalAmountResult.length > 0
      ? Math.round((totalAmountResult[0].total + Number.EPSILON) * 100) / 100
      : 0;

    res.json({
      expenses,
      total,
      totalAmount,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit))
    });
  } catch (err) {
    console.error('GET /expenses error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /expenses/:id — fetch a single expense by ID
router.get('/:id', async (req, res) => {
  try {
    const expense = await Expense.findById(req.params.id);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }
    res.json({ expense });
  } catch (err) {
    console.error('GET /expenses/:id error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// DELETE /expenses/:id
router.delete('/:id', async (req, res) => {
  try {
    const expense = await Expense.findByIdAndDelete(req.params.id);
    if (!expense) {
      return res.status(404).json({ error: 'Expense not found.' });
    }

    // Category stays visible in the dropdown even when 0 expenses remain.
    // Explicit removal via DELETE /categories/:type is the only way to drop a category.

    res.json({ message: 'Expense deleted.', category: expense.category });
  } catch (err) {
    console.error('DELETE /expenses/:id error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
