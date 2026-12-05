const express = require('express');
const fs = require('fs');
const path = require('path');
const Course = require('../models/Course');
const Material = require('../models/Material');
const SavedMaterial = require('../models/SavedMaterial');
const Summary = require('../models/Summary');
const Explanation = require('../models/Explanation');
const { requireAuth } = require('../middleware/auth');
const { upload, persistFile } = require('../middleware/upload');
const { extractTextFromFile } = require('../services/aiClient');

const router = express.Router();

/**
 * GET /api/materials — Search and filter materials (US-02, US-03).
 * Query params: q, year, semester, courseId, type, fileFormat
 */
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { q, year, semester, courseId, type, fileFormat } = req.query;

    const filter = {};
    if (courseId) filter.courseId = courseId;
    if (type) filter.type = type;
    if (fileFormat) filter.fileFormat = String(fileFormat).toUpperCase();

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
        .sort({ uploadedAt: -1 })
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
 */
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const material = await Material.findById(req.params.id)
      .populate('courseId', 'code name year semester')
      .populate('uploadedBy', 'name role')
      .lean();

    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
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
 */
router.post('/', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    const validation = Material.validateFile(req.file);
    if (!validation.valid) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: validation.error });
    }

    const { courseId, title, type } = req.body;
    if (!courseId || !title || !type) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Course, title, and material type are required.' });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: 'Selected course not found.' });
    }

    let extractedText = '';
    try {
      const extraction = await extractTextFromFile(req.file.path, req.file.originalname);
      extractedText = extraction.text || '';
    } catch (aiErr) {
      // Fallback for plain TXT files if Python AI service is temporarily unreachable
      if (validation.format === 'TXT') {
        extractedText = fs.readFileSync(req.file.path, 'utf-8');
      } else {
        console.warn('AI Service extraction unavailable:', aiErr.message);
      }
    }

    const fileUrl = await persistFile(req.file);

    const material = await Material.create({
      courseId: course._id,
      uploadedBy: req.user._id,
      title: String(title).trim(),
      type,
      fileFormat: validation.format,
      fileUrl,
      extractedText,
    });

    const populated = await Material.findById(material._id)
      .populate('courseId', 'code name year semester')
      .populate('uploadedBy', 'name role')
      .lean();

    res.status(201).json({ material: populated });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/materials/:id/save — Toggle saved material on student's dashboard.
 */
router.post('/:id/save', requireAuth, async (req, res, next) => {
  try {
    const material = await Material.findById(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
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
 * DELETE /api/materials/:id — Delete material (TA or original uploader).
 */
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const material = await Material.findById(req.params.id);
    if (!material) {
      return res.status(404).json({ error: 'Material not found.' });
    }

    const isOwner = material.uploadedBy.toString() === req.user._id.toString();
    if (req.user.role !== 'TA' && !isOwner) {
      return res.status(403).json({ error: 'Only a Teaching Assistant or the uploader can delete this material.' });
    }

    if (material.fileUrl.startsWith('/uploads/')) {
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
