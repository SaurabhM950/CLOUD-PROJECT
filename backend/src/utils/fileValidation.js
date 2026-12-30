import path from 'node:path';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';

const CANONICAL_MIME = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function hasMagicBytes(buffer, ext) {
  if (!buffer || buffer.length < 4) return false;

  if (ext === 'pdf') {
    // %PDF-
    return (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    );
  }

  if (ext === 'png') {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (ext === 'jpg' || ext === 'jpeg') {
    // FF D8 FF
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (ext === 'docx') {
    // DOCX is a ZIP container: PK\x03\x04
    return (
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07) &&
      (buffer[3] === 0x04 || buffer[3] === 0x06 || buffer[3] === 0x08)
    );
  }

  return false;
}

export function validateUploadedFile(file) {
  if (!file || !file.buffer || !file.originalname) {
    return { valid: false, error: 'No file provided.' };
  }

  if (file.buffer.length === 0) {
    return { valid: false, error: 'Empty files cannot be uploaded.' };
  }

  const rawExt = path.extname(file.originalname).replace('.', '').toLowerCase();
  if (!SYSTEM_CONFIG.ALLOWED_EXTENSIONS.includes(rawExt)) {
    return {
      valid: false,
      error: `File type ".${rawExt || 'unknown'}" is not allowed. Allowed types: ${SYSTEM_CONFIG.ALLOWED_DISPLAY_TYPES.join(', ')}.`,
    };
  }

  const allowedMimes = SYSTEM_CONFIG.ALLOWED_MIME_TYPES[rawExt] || [];
  if (file.mimetype && !allowedMimes.includes(file.mimetype.toLowerCase())) {
    return {
      valid: false,
      error: `MIME type "${file.mimetype}" does not match allowed file type ${rawExt.toUpperCase()}.`,
    };
  }

  if (!hasMagicBytes(file.buffer, rawExt)) {
    return {
      valid: false,
      error: `File content does not match a valid ${rawExt.toUpperCase()} signature. Spoofed or corrupted files are rejected.`,
    };
  }

  return {
    valid: true,
    extension: rawExt === 'jpeg' ? 'jpg' : rawExt,
    mimeType: CANONICAL_MIME[rawExt],
  };
}
