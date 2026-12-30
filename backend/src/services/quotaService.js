import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { generateId } from '../utils/crypto.js';

/**
 * Computes exact tenant storage usage.
 *
 * With deduplication enabled:
 *   - usedBytes    = SUM of unique blob sizes referenced by this tenant's stored versions
 *   - logicalBytes = SUM of all stored version sizes (before deduplication)
 *   - savedBytes   = logicalBytes - usedBytes
 *
 * Note: Every kept version (up to MAX_VERSIONS_KEPT = 3) counts toward quota.
 * Identical content (matching SHA-256) within the tenant is counted once.
 */
export async function getTenantUsageStats(db, tenantId) {
  const tenantRes = await db.query(
    'SELECT id, name, quota_bytes FROM tenants WHERE id = $1',
    [tenantId]
  );
  if (tenantRes.rows.length === 0) {
    const err = new Error('Tenant not found.');
    err.status = 404;
    throw err;
  }

  const quotaBytes = Number(tenantRes.rows[0].quota_bytes || SYSTEM_CONFIG.TENANT_QUOTA_BYTES);

  const uniqueRes = await db.query(
    `SELECT COALESCE(SUM(b.size_bytes), 0)::bigint AS used_bytes,
            COUNT(b.id)::int AS unique_blob_count
     FROM blobs b
     WHERE b.id IN (
       SELECT DISTINCT fv.blob_id
       FROM file_versions fv
       WHERE fv.tenant_id = $1
     )`,
    [tenantId]
  );

  const logicalRes = await db.query(
    `SELECT COALESCE(SUM(size_bytes), 0)::bigint AS logical_bytes,
            COUNT(*)::int AS version_count
     FROM file_versions
     WHERE tenant_id = $1`,
    [tenantId]
  );

  const fileCountRes = await db.query(
    'SELECT COUNT(*)::int AS file_count FROM files WHERE tenant_id = $1',
    [tenantId]
  );

  const usedBytes = Number(uniqueRes.rows[0].used_bytes);
  const uniqueBlobCount = Number(uniqueRes.rows[0].unique_blob_count);
  const logicalBytes = Number(logicalRes.rows[0].logical_bytes);
  const versionCount = Number(logicalRes.rows[0].version_count);
  const fileCount = Number(fileCountRes.rows[0].file_count);
  const remainingBytes = Math.max(0, quotaBytes - usedBytes);
  const savedBytes = Math.max(0, logicalBytes - usedBytes);
  const usedPercent = quotaBytes > 0 ? Math.min(100, Number(((usedBytes / quotaBytes) * 100).toFixed(2))) : 0;

  return {
    tenantId,
    quotaBytes,
    usedBytes,
    remainingBytes,
    logicalBytes,
    savedBytes,
    usedPercent,
    fileCount,
    versionCount,
    uniqueBlobCount,
  };
}

export async function recordUsageSnapshot(db, tenantId) {
  const stats = await getTenantUsageStats(db, tenantId);
  await db.query(
    `INSERT INTO usage_snapshots (id, tenant_id, used_bytes, logical_bytes, file_count)
     VALUES ($1, $2, $3, $4, $5)`,
    [generateId(), tenantId, stats.usedBytes, stats.logicalBytes, stats.fileCount]
  );
  return stats;
}

export async function getUsageHistory(db, tenantId, limit = 40) {
  const res = await db.query(
    `SELECT used_bytes, logical_bytes, file_count, recorded_at
     FROM (
       SELECT used_bytes, logical_bytes, file_count, recorded_at
       FROM usage_snapshots
       WHERE tenant_id = $1
       ORDER BY recorded_at DESC
       LIMIT $2
     ) sub
     ORDER BY recorded_at ASC`,
    [tenantId, limit]
  );

  return res.rows.map((row) => ({
    usedBytes: Number(row.used_bytes),
    logicalBytes: Number(row.logical_bytes),
    fileCount: Number(row.file_count),
    recordedAt: row.recorded_at,
  }));
}
