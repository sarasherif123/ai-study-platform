const mongoose = require('mongoose');

const lectureChatMessageSchema = new mongoose.Schema({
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
  role: {
    type: String,
    enum: ['user', 'assistant'],
    required: true,
  },
  content: {
    type: String,
    required: true,
  },
  citations: {
    type: [String],
    default: [],
  },
  grounded: {
    type: Boolean,
    default: true,
  },
  groundingScore: {
    type: Number,
    default: 1,
  },
  outOfScope: {
    type: Boolean,
    default: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('LectureChatMessage', lectureChatMessageSchema);
