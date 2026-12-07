const mongoose = require('mongoose');

const explanationSchema = new mongoose.Schema({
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
  selectedText: {
    type: String,
    required: true,
  },
  content: {
    type: String,
    required: true,
  },
  example: {
    type: String,
    default: '',
  },
  simplificationLevel: {
    type: Number,
    default: 1,
    min: 1,
    max: 3,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('Explanation', explanationSchema);
