import multer from 'multer';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { formatBytes } from '../utils/format.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: `File is too large for upload processing. Maximum tenant quota is ${SYSTEM_CONFIG.TENANT_QUOTA_MB} MB (${formatBytes(SYSTEM_CONFIG.TENANT_QUOTA_BYTES)}).`,
      });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, err);
  }

  res.status(status).json({
    error: status >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error. Please try again later.'
      : err.message || 'An unexpected error occurred.',
    ...(err.details ? { details: err.details } : {}),
  });
}
