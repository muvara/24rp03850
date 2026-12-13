const multer = require('multer');
const path = require('path');
const fs = require('fs');

const dissDir = path.join(process.cwd(), 'uploads', 'dissertations');
const codeDir = path.join(process.cwd(), 'uploads', 'source_codes');
const profileDir = path.join(process.cwd(), 'uploads', 'profiles');
fs.mkdirSync(dissDir, { recursive: true });
fs.mkdirSync(codeDir, { recursive: true });
fs.mkdirSync(profileDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'dissertation') return cb(null, dissDir);
    if (file.fieldname === 'sourceCodes') return cb(null, codeDir);
    if (file.fieldname === 'profilePicture') return cb(null, profileDir);
    return cb(new Error('Unsupported upload field.'));
  },
  filename: (req, file, cb) => {
    const safeId = (req.params.code || req.user?.id || 'FILE').replace(/[^a-zA-Z0-9_-]/g, '');
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${safeId}-${Date.now()}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (file.fieldname === 'dissertation') {
    if (ext !== '.pdf' || file.mimetype !== 'application/pdf') {
      return cb(new Error('Dissertation must be a valid .pdf file.'));
    }
    return cb(null, true);
  }
  if (file.fieldname === 'sourceCodes') {
    const validZipMime = [
      'application/zip',
      'application/x-zip-compressed',
      'application/octet-stream',
    ].includes(file.mimetype);
    if (ext !== '.zip' || !validZipMime) {
      return cb(new Error('Source codes must be uploaded as a .zip archive.'));
    }
    return cb(null, true);
  }
  if (file.fieldname === 'profilePicture') {
    const validImgExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext);
    const validImgMime = file.mimetype.startsWith('image/');
    if (!validImgExt || !validImgMime) {
      return cb(new Error('Profile picture must be a .jpg, .png, or .webp image.'));
    }
    return cb(null, true);
  }
  return cb(new Error('Unexpected file field.'));
}

const uploadDeliverables = multer({
  storage,
  fileFilter,
  limits: { fileSize: 100 * 1024 * 1024 },
}).fields([
  { name: 'dissertation', maxCount: 1 },
  { name: 'sourceCodes', maxCount: 1 },
]);

const uploadProfilePicture = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
}).single('profilePicture');

module.exports = { uploadDeliverables, uploadProfilePicture };
