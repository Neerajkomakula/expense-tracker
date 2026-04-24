'use strict';
const express = require('express');
const router = express.Router();
const Category = require('../models/Category');
const Expense = require('../models/Expense');

// GET /categories/empty — categories that currently have 0 expenses (eligible for deletion)
// Computed live from the expenses collection — no reliance on the active flag.
// Must be declared before /:type to avoid route shadowing.
router.get('/empty', async (req, res) => {
  try {
    const all = await Category.find({}).sort({ type: 1 });
    const withCounts = await Promise.all(
      all.map(async (cat) => {
        const count = await Expense.countDocuments({ category: cat.type });
        return { ...cat.toObject(), expenseCount: count };
      })
    );
    res.json({ categories: withCounts.filter(c => c.expenseCount === 0) });
  } catch (err) {
    console.error('GET /categories/empty error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /categories — all categories regardless of expense count
router.get('/', async (req, res) => {
  try {
    const categories = await Category.find({}).sort({ type: 1 });
    res.json({ categories });
  } catch (err) {
    console.error('GET /categories error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// DELETE /categories/:type — permanently remove a category that has 0 expenses
router.delete('/:type', async (req, res) => {
  try {
    const type = req.params.type.trim().toLowerCase();
    const category = await Category.findOne({ type });

    if (!category) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    const count = await Expense.countDocuments({ category: type });
    if (count > 0) {
      return res.status(400).json({ error: 'Cannot delete a category that still has expenses.' });
    }

    await Category.deleteOne({ type });
    res.json({ message: 'Category deleted.' });
  } catch (err) {
    console.error('DELETE /categories/:type error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
