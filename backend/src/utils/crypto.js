import crypto from 'node:crypto';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';

export function generateId() {
  return crypto.randomUUID();
}

export function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(length = SYSTEM_CONFIG.INVITE_CODE_LENGTH) {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export function generateShareToken() {
  return crypto.randomBytes(SYSTEM_CONFIG.SHARE_TOKEN_BYTES).toString('base64url');
}

export function slugifyTenantName(name) {
  const base = String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'tenant';
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base}-${suffix}`;
}
