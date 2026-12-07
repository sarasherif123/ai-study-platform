const mongoose = require('mongoose');

const weakTopicSchema = new mongoose.Schema({
  attemptId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Attempt',
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  courseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    default: null,
    index: true,
  },
  materialId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Material',
    default: null,
  },
  topic: {
    type: String,
    required: true,
    trim: true,
  },
  wrongCount: {
    type: Number,
    required: true,
    min: 1,
  },
});

module.exports = mongoose.model('WeakTopic', weakTopicSchema);
