export function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(2)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeFilename(rawName) {
  const base = String(rawName || 'file')
    .replace(/[/\\]/g, '_')
    .replace(/[\r\n\t\0]/g, '')
    .replace(/[^\w.\-() ]+/g, '_')
    .trim();
  if (!base || base === '.' || base === '..') {
    return 'unnamed-file';
  }
  return base.slice(0, 180);
}

export function normalizeFilename(filename) {
  return sanitizeFilename(filename).toLowerCase();
}
