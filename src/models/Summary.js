const mongoose = require('mongoose');

const summarySchema = new mongoose.Schema({
  materialId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Material',
    required: true,
    index: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  content: {
    type: String,
    required: true,
  },
  keyPoints: {
    type: [String],
    default: [],
  },
  isSaved: {
    type: Boolean,
    default: false,
  },
  grounded: {
    type: Boolean,
    default: true,
  },
  groundingScore: {
    type: Number,
    default: 1,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Summary', summarySchema);
