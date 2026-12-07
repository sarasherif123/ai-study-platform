const express = require('express');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Course = require('../models/Course');
const Material = require('../models/Material');
const SavedMaterial = require('../models/SavedMaterial');
const Summary = require('../models/Summary');
const Explanation = require('../models/Explanation');
const { requireAuth, requireRole } = require('../middleware/auth');
const { upload, persistFile } = require('../middleware/upload');
const { extractTextFromFile } = require('../services/aiClient');

const router = express.Router();

const ALLOWED_TYPES = ['Lecture', 'Sheet', 'Exam'];

function cleanupLocalFile(file) {
  if (file && file.path && fs.existsSync(file.path)) {
    try {
      fs.unlinkSync(file.path);
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * GET /api/materials — Search and filter materials (US-02, US-03).
 * Students only see approved materials. TAs may filter by status ('approved', 'pending', 'rejected', or 'all').
 */
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { q, year, semester, courseId, type, fileFormat, status } = req.query;

    const filter = {};
    if (courseId) {
      if (!mongoose.Types.ObjectId.isValid(courseId)) {
        return res.status(400).json({ error: 'Invalid courseId filter.' });
      }
      filter.courseId = courseId;
    }
    if (type) filter.type = type;
    if (fileFormat) filter.fileFormat = String(fileFormat).toUpperCase();

    if (req.user.role === 'TA' && status) {
      if (status !== 'all') {
        filter.status = status;
      }
    } else {
      filter.status = 'approved';
    }

    if (year || semester) {
      const courseQuery = {};
      if (year) courseQuery.year = Number(year);
      if (semester) courseQuery.semester = Number(semester);
      const matchingCourses = await Course.find(courseQuery).select('_id').lean();
      const matchingIds = matchingCourses.map((c) => c._id);
      if (courseId) {
        if (!matchingIds.some((id) => id.toString() === String(courseId))) {
          return res.json({ materials: [] });
        }
      } else {
        filter.courseId = { $in: matchingIds };
      }
    }

    if (q && String(q).trim()) {
      const escaped = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ title: regex }, { extractedText: regex }];
    }

    const [materials, savedRecords] = await Promise.all([
      Material.find(filter)
        .populate('courseId', 'code name year semester')
        .populate('uploadedBy', 'name role')
        .populate('reviewedBy', 'name role')
        .sort({ isVerified: -1, uploadedAt: -1 })
        .lean(),
      SavedMaterial.find({ userId: req.user._id }).select('materialId').lean(),
    ]);

    const savedSet = new Set(savedRecords.map((s) => s.materialId.toString()));
    const enriched = materials.map((m) => ({
      ...m,
      isSaved: savedSet.has(m._id.toString()),
    }));

    res.json({ materials: enriched });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/materials/:id — Open a material with extracted text, user summaries, and explanations.
 * Unapproved materials can only be viewed by TAs (to review/test) or the original uploader.
 */
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const material = await Material.findById(req.params.id)
      .populate('courseId', 'code name year semester')
      .populate('uploadedBy', 'name role')
      .populate('reviewedBy', 'name role')
      .lean();

    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    const isOwner = material.uploadedBy?._id?.toString() === req.user._id.toString();
    if (material.status !== 'approved' && req.user.role !== 'TA' && !isOwner) {
      return res.status(403).json({ error: 'This material is pending TA review and is not yet published.' });
    }

    if (req.user.role === 'Student' && material.status === 'approved') {
      await Material.updateOne({ _id: material._id }, { $inc: { viewCount: 1 } });
      material.viewCount = (material.viewCount || 0) + 1;
    }

    const [saved, summaries, explanations] = await Promise.all([
      SavedMaterial.findOne({ userId: req.user._id, materialId: material._id }).lean(),
      Summary.find({ materialId: material._id, userId: req.user._id }).sort({ createdAt: -1 }).lean(),
      Explanation.find({ materialId: material._id, userId: req.user._id }).sort({ createdAt: -1 }).lean(),
    ]);

    res.json({
      material: { ...material, isSaved: Boolean(saved) },
      summaries,
      explanations,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/materials — Upload material & extract text (US-04).
 * TA uploads are published immediately as approved + verified.
 * Student uploads enter 'pending' status awaiting TA review.
 */
router.post('/', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    const validation = Material.validateFile(req.file);
    if (!validation.valid) {
      cleanupLocalFile(req.file);
      return res.status(400).json({ error: validation.error });
    }

    const { courseId, title, type } = req.body;
    if (!courseId || !title || !type) {
      cleanupLocalFile(req.file);
      return res.status(400).json({ error: 'Course, title, and material type are required.' });
    }
    if (!ALLOWED_TYPES.includes(type)) {
      cleanupLocalFile(req.file);
      return res.status(400).json({ error: `Material type must be one of: ${ALLOWED_TYPES.join(', ')}.` });
    }
    if (!mongoose.Types.ObjectId.isValid(courseId)) {
      cleanupLocalFile(req.file);
      return res.status(400).json({ error: 'Invalid course ID.' });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      cleanupLocalFile(req.file);
      return res.status(404).json({ error: 'Selected course not found.' });
    }

    let extractedText = '';
    let extractionWarning = '';
    try {
      const extraction = await extractTextFromFile(req.file.path, req.file.originalname);
      extractedText = extraction.text || '';
      if (!extractedText.trim()) {
        extractionWarning = 'File uploaded, but no readable text was detected (e.g. scanned image PDF).';
      }
    } catch (aiErr) {
      if (validation.format === 'TXT') {
        extractedText = fs.readFileSync(req.file.path, 'utf-8');
      } else {
        console.warn('AI Service extraction unavailable:', aiErr.message);
        extractionWarning = 'File uploaded, but automatic text extraction failed.';
      }
    }

    const fileUrl = await persistFile(req.file);
    const isTA = req.user.role === 'TA';

    const material = await Material.create({
      courseId: course._id,
      uploadedBy: req.user._id,
      title: String(title).trim(),
      type,
      fileFormat: validation.format,
      fileUrl,
      extractedText,
      status: isTA ? 'approved' : 'pending',
      isVerified: isTA,
      reviewedBy: isTA ? req.user._id : null,
      reviewedAt: isTA ? new Date() : null,
    });

    const populated = await Material.findById(material._id)
      .populate('courseId', 'code name year semester')
      .populate('uploadedBy', 'name role')
      .populate('reviewedBy', 'name role')
      .lean();

    res.status(201).json({
      material: populated,
      warning: extractionWarning || undefined,
    });
  } catch (err) {
    cleanupLocalFile(req.file);
    next(err);
  }
});

/**
 * PATCH /api/materials/:id — Edit material metadata (title, courseId, type).
 * TAs can edit any material. Students can only edit their own uploaded materials (resets to pending).
 */
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const material = await Material.findById(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    const isOwner = material.uploadedBy.toString() === req.user._id.toString();
    if (req.user.role !== 'TA' && !isOwner) {
      return res.status(403).json({ error: 'You can only edit your own uploaded materials.' });
    }

    const { title, courseId, type } = req.body;
    if (title !== undefined) {
      const trimmed = String(title).trim();
      if (!trimmed) return res.status(400).json({ error: 'Title cannot be empty.' });
      material.title = trimmed;
    }
    if (type !== undefined) {
      if (!ALLOWED_TYPES.includes(type)) {
        return res.status(400).json({ error: `Material type must be one of: ${ALLOWED_TYPES.join(', ')}.` });
      }
      material.type = type;
    }
    if (courseId !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(courseId)) {
        return res.status(400).json({ error: 'Invalid course ID.' });
      }
      const course = await Course.findById(courseId);
      if (!course) {
        return res.status(404).json({ error: 'Selected course not found.' });
      }
      material.courseId = course._id;
    }

    // If a student edits their material, require TA re-review
    if (req.user.role !== 'TA') {
      material.status = 'pending';
      material.isVerified = false;
      material.reviewedBy = null;
      material.reviewedAt = null;
      material.rejectionReason = '';
    }

    await material.save();
    const populated = await Material.findById(material._id)
      .populate('courseId', 'code name year semester')
      .populate('uploadedBy', 'name role')
      .populate('reviewedBy', 'name role')
      .lean();

    res.json({ material: populated });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/materials/:id/review — Review & approve/reject a student-uploaded material (UC-03, TA only).
 */
router.patch('/:id/review', requireAuth, requireRole('TA'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const material = await Material.findById(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    const { action, isVerified = false, rejectionReason = '' } = req.body;
    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'Action must be "approve" or "reject".' });
    }

    material.status = action === 'approve' ? 'approved' : 'rejected';
    material.isVerified = action === 'approve' ? Boolean(isVerified) : false;
    material.reviewedBy = req.user._id;
    material.reviewedAt = new Date();
    material.rejectionReason = action === 'reject' ? String(rejectionReason).trim() : '';

    await material.save();

    const populated = await Material.findById(material._id)
      .populate('courseId', 'code name year semester')
      .populate('uploadedBy', 'name role')
      .populate('reviewedBy', 'name role')
      .lean();

    res.json({ material: populated });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/materials/:id/verify — Mark or unmark an approved material as Verified (TA only).
 */
router.patch('/:id/verify', requireAuth, requireRole('TA'), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const material = await Material.findById(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    const nextVerified = req.body.isVerified !== undefined ? Boolean(req.body.isVerified) : !material.isVerified;
    if (nextVerified && material.status !== 'approved') {
      material.status = 'approved';
    }
    material.isVerified = nextVerified;
    material.reviewedBy = req.user._id;
    material.reviewedAt = new Date();

    await material.save();

    const populated = await Material.findById(material._id)
      .populate('courseId', 'code name year semester')
      .populate('uploadedBy', 'name role')
      .populate('reviewedBy', 'name role')
      .lean();

    res.json({ material: populated });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/materials/:id/save — Toggle saved material on student's dashboard.
 */
router.post('/:id/save', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }
    if (req.user.role === 'TA') {
      return res.status(403).json({ error: 'Saving materials to a study dashboard is for students only.' });
    }

    const material = await Material.findById(req.params.id);
    if (!material || material.status !== 'approved') {
      return res.status(404).json({ error: 'Approved material not found.' });
    }

    const existing = await SavedMaterial.findOne({ userId: req.user._id, materialId: material._id });
    if (existing) {
      await existing.deleteOne();
      return res.json({ saved: false, materialId: material._id });
    }

    await SavedMaterial.create({ userId: req.user._id, materialId: material._id });
    res.status(201).json({ saved: true, materialId: material._id });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/materials/:id — Delete material (TA: any material; Student: own uploads only).
 */
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid material ID.' });
    }

    const material = await Material.findById(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    const isOwner = material.uploadedBy.toString() === req.user._id.toString();
    if (req.user.role !== 'TA' && !isOwner) {
      return res.status(403).json({ error: 'Only a Teaching Assistant or the uploader can delete this material.' });
    }

    if (material.fileUrl && material.fileUrl.startsWith('/uploads/')) {
      const localPath = path.join(__dirname, '..', '..', material.fileUrl);
      if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
    }

    await Promise.all([
      SavedMaterial.deleteMany({ materialId: material._id }),
      Summary.deleteMany({ materialId: material._id }),
      Explanation.deleteMany({ materialId: material._id }),
      material.deleteOne(),
    ]);

    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
