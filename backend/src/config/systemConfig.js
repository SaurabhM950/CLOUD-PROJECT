/**
 * CampusDrive — Centralized System Parameters
 * Cloud Hackathon 2026 · Problem 3 · Fundamental Cloud Computing (25VA302)
 *
 * All mandatory problem parameters live in this single file so they are easy
 * to locate, audit, and update (e.g., during the live viva change).
 */

export const SYSTEM_CONFIG = Object.freeze({
  // Mandatory Hackathon Identity
  PROBLEM_NUMBER: Number(process.env.PROBLEM_NUMBER || 3),
  PROJECT_NAME: 'CampusDrive',

  // Storage Quota per Tenant: 15 MB
  TENANT_QUOTA_MB: 15,
  TENANT_QUOTA_BYTES: 15 * 1024 * 1024, // 15,728,640 bytes

  // Share Link Expiry: 10 minutes
  SHARE_LINK_EXPIRY_MINUTES: 10,
  SHARE_LINK_EXPIRY_MS: 10 * 60 * 1000, // 600,000 ms

  // File Versioning: keep only the latest 3 versions; older versions are deleted automatically
  MAX_VERSIONS_KEPT: 3,

  // Allowed File Types: PDF, PNG, JPG, and DOCX only
  ALLOWED_EXTENSIONS: Object.freeze(['pdf', 'png', 'jpg', 'jpeg', 'docx']),
  ALLOWED_DISPLAY_TYPES: Object.freeze(['PDF', 'PNG', 'JPG', 'DOCX']),
  ALLOWED_MIME_TYPES: Object.freeze({
    pdf: ['application/pdf'],
    png: ['image/png'],
    jpg: ['image/jpeg', 'image/jpg'],
    jpeg: ['image/jpeg', 'image/jpg'],
    docx: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/octet-stream', // some browsers send octet-stream for .docx; validated via magic bytes
    ],
  }),

  // Invite & share token sizing
  INVITE_CODE_LENGTH: 8,
  SHARE_TOKEN_BYTES: 24,

  // Bonus feature toggles
  DEDUPLICATION_ENABLED: true,
  AI_AUTO_SUMMARY_ENABLED: true,
  MAX_PDF_TEXT_CHARS_FOR_AI: 4000,
  AI_REQUEST_TIMEOUT_MS: 12000,

  // Previewable extensions in browser
  PREVIEWABLE_EXTENSIONS: Object.freeze(['pdf', 'png', 'jpg', 'jpeg']),
});

export function getPublicSystemConfig() {
  return {
    projectName: SYSTEM_CONFIG.PROJECT_NAME,
    quotaMB: SYSTEM_CONFIG.TENANT_QUOTA_MB,
    quotaBytes: SYSTEM_CONFIG.TENANT_QUOTA_BYTES,
    shareLinkExpiryMinutes: SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MINUTES,
    maxVersionsKept: SYSTEM_CONFIG.MAX_VERSIONS_KEPT,
    allowedTypes: SYSTEM_CONFIG.ALLOWED_DISPLAY_TYPES,
    deduplicationEnabled: SYSTEM_CONFIG.DEDUPLICATION_ENABLED,
  };
}
