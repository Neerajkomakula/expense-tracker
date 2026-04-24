'use strict';
const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true
  },
  active: {
    type: Boolean,
    default: true
  }
});

// Index as specified in the design
categorySchema.index({ type: 1, active: -1 });

module.exports = mongoose.model('Category', categorySchema);
