const mongoose = require('mongoose');

const savedMaterialSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  materialId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Material',
    required: true,
  },
  savedAt: {
    type: Date,
    default: Date.now,
  },
});

savedMaterialSchema.index({ userId: 1, materialId: 1 }, { unique: true });

module.exports = mongoose.model('SavedMaterial', savedMaterialSchema);
