const mongoose = require('mongoose');

const answerSchema = new mongoose.Schema({
  attemptId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Attempt',
    required: true,
    index: true,
  },
  questionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Question',
    required: true,
  },
  selectedAnswer: {
    type: String,
    default: '',
  },
  isCorrect: {
    type: Boolean,
    required: true,
  },
  feedback: {
    type: String,
    default: '',
  },
});

module.exports = mongoose.model('Answer', answerSchema);
