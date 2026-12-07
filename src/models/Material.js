const path = require('path');
const mongoose = require('mongoose');

const ALLOWED_FORMATS = ['PDF', 'PPTX', 'DOCX', 'TXT'];
const MATERIAL_STATUSES = ['pending', 'approved', 'rejected'];
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const materialSchema = new mongoose.Schema({
  courseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course',
    required: true,
    index: true,
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
  },
  type: {
    type: String,
    enum: ['Lecture', 'Sheet', 'Exam'],
    required: true,
  },
  fileFormat: {
    type: String,
    enum: ALLOWED_FORMATS,
    required: true,
  },
  fileUrl: {
    type: String,
    required: true,
  },
  extractedText: {
    type: String,
    default: '',
  },
  status: {
    type: String,
    enum: MATERIAL_STATUSES,
    default: 'pending',
    index: true,
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  reviewedAt: {
    type: Date,
    default: null,
  },
  rejectionReason: {
    type: String,
    default: '',
    trim: true,
  },
  viewCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  aiUsageCount: {
    type: Number,
    default: 0,
    min: 0,
  },
  uploadedAt: {
    type: Date,
    default: Date.now,
  },
});

materialSchema.index({ title: 'text', extractedText: 'text' });

/**
 * Validate uploaded file format and size per Material.validateFile() in the Class Diagram.
 */
materialSchema.statics.validateFile = function validateFile(file) {
  if (!file) {
    return { valid: false, error: 'A material file (PDF, PPTX, DOCX, or TXT) is required.' };
  }
  const ext = path.extname(file.originalname || '').replace('.', '').toUpperCase();
  if (!ALLOWED_FORMATS.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported file format "${ext}". Allowed formats: ${ALLOWED_FORMATS.join(', ')}.`,
    };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File exceeds maximum allowed size of ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB.`,
    };
  }
  return { valid: true, format: ext };
};

module.exports = mongoose.model('Material', materialSchema);
module.exports.ALLOWED_FORMATS = ALLOWED_FORMATS;
module.exports.MATERIAL_STATUSES = MATERIAL_STATUSES;
module.exports.MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_BYTES;
