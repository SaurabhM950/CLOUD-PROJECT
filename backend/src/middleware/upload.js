import multer from 'multer';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';

/**
 * Memory-only Multer storage.
 * Files are NEVER written to the server's local disk; they are held briefly in
 * RAM and streamed directly to cloud object storage (Supabase Storage / Cloudinary).
 */
export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    // Allow slightly over quota so the quota service can return exact rejection numbers
    fileSize: SYSTEM_CONFIG.TENANT_QUOTA_BYTES + 10 * 1024 * 1024,
    files: 1,
  },
});
