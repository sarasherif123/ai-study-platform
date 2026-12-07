const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  assessmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Assessment',
    required: true,
    index: true,
  },
  text: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    enum: ['MCQ', 'TF', 'Short'],
    required: true,
  },
  options: {
    type: [String],
    default: [],
  },
  correctAnswer: {
    type: String,
    required: true,
  },
  explanation: {
    type: String,
    default: '',
  },
  topic: {
    type: String,
    default: 'General',
    trim: true,
  },
});

module.exports = mongoose.model('Question', questionSchema);
