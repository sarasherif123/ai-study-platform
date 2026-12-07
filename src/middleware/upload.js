const fs = require('fs');
const path = require('path');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { ALLOWED_FORMATS, MAX_FILE_SIZE_BYTES } = require('../models/Material');

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}_${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').replace('.', '').toUpperCase();
    if (!ALLOWED_FORMATS.includes(ext)) {
      return cb(new Error(`Unsupported file format. Allowed: ${ALLOWED_FORMATS.join(', ')}`));
    }
    cb(null, true);
  },
});

/**
 * Upload file to Cloudinary if credentials are configured, otherwise keep local /uploads URL.
 */
async function persistFile(file) {
  const hasCloudinary =
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET;

  if (!hasCloudinary) {
    return `/uploads/${file.filename}`;
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });

  const result = await cloudinary.uploader.upload(file.path, {
    folder: 'ai-study-platform/materials',
    resource_type: 'raw',
  });
  if (file.path && fs.existsSync(file.path)) {
    fs.unlinkSync(file.path);
  }
  return result.secure_url;
}

module.exports = { upload, persistFile, uploadsDir };
