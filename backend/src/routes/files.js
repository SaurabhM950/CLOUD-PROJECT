import { Router } from 'express';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadMiddleware } from '../middleware/upload.js';
import { validateUploadedFile } from '../utils/fileValidation.js';
import { generateId, generateShareToken, sha256Buffer } from '../utils/crypto.js';
import { formatBytes, normalizeFilename, sanitizeFilename } from '../utils/format.js';
import { getTenantUsageStats, recordUsageSnapshot } from '../services/quotaService.js';
import { logActivity } from '../services/activityService.js';
import { summarizePdfBuffer } from '../services/aiService.js';

async function findAndDeleteOrphanBlobs(tx, blobIds) {
  const uniqueIds = [...new Set(blobIds.filter(Boolean))];
  const deletedObjects = [];

  for (const blobId of uniqueIds) {
    const refRes = await tx.query(
      'SELECT COUNT(*)::int AS ref_count FROM file_versions WHERE blob_id = $1',
      [blobId]
    );
    if (Number(refRes.rows[0].ref_count) === 0) {
      const delRes = await tx.query(
        'DELETE FROM blobs WHERE id = $1 RETURNING storage_provider, storage_key',
        [blobId]
      );
      if (delRes.rows.length > 0) {
        deletedObjects.push({
          provider: delRes.rows[0].storage_provider,
          storageKey: delRes.rows[0].storage_key,
        });
      }
    }
  }

  return deletedObjects;
}

function buildShareBaseUrl(req) {
  const configured = process.env.PUBLIC_BACKEND_URL;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  return `${proto}://${req.get('host')}`;
}

export function createFilesRouter(db, storage) {
  const router = Router();
  router.use(requireAuth(db));

  // GET /api/files — List all files in the authenticated user's tenant
  router.get('/', async (req, res, next) => {
    try {
      const search = String(req.query.search || '').trim().toLowerCase();
      const typeFilter = String(req.query.type || '').trim().toLowerCase();

      const params = [req.user.tenantId];
      let whereSql = 'WHERE f.tenant_id = $1';

      if (search) {
        params.push(`%${search}%`);
        whereSql += ` AND f.normalized_name LIKE $${params.length}`;
      }
      if (typeFilter && typeFilter !== 'all') {
        params.push(typeFilter === 'jpeg' ? 'jpg' : typeFilter);
        whereSql += ` AND f.extension = $${params.length}`;
      }

      const result = await db.query(
        `SELECT f.id, f.filename, f.extension, f.mime_type, f.current_version_id,
                f.ai_summary, f.ai_tags, f.ai_source, f.created_by, f.created_at, f.updated_at,
                cv.version_number AS current_version_number,
                cv.size_bytes AS size_bytes,
                cv.sha256_hash AS sha256_hash,
                cv.is_deduplicated AS is_deduplicated,
                u.name AS owner_name,
                (SELECT COUNT(*)::int FROM file_versions fv WHERE fv.file_id = f.id) AS version_count
         FROM files f
         LEFT JOIN file_versions cv ON cv.id = f.current_version_id
         LEFT JOIN users u ON u.id = f.created_by
         ${whereSql}
         ORDER BY f.updated_at DESC`,
        params
      );

      res.json({
        files: result.rows.map((row) => ({
          id: row.id,
          filename: row.filename,
          extension: row.extension,
          mimeType: row.mime_type,
          sizeBytes: Number(row.size_bytes || 0),
          currentVersionId: row.current_version_id,
          currentVersionNumber: Number(row.current_version_number || 1),
          versionCount: Number(row.version_count || 0),
          sha256Hash: row.sha256_hash,
          isDeduplicated: Boolean(row.is_deduplicated),
          isPreviewable: SYSTEM_CONFIG.PREVIEWABLE_EXTENSIONS.includes(row.extension),
          uploadedBy: row.owner_name || 'Unknown',
          createdBy: row.created_by,
          canDelete: req.user.role === 'owner' || row.created_by === req.user.id,
          aiSummary: row.ai_summary,
          aiTags: Array.isArray(row.ai_tags) ? row.ai_tags : [],
          aiSource: row.ai_source,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/files — Upload a file (handles validation, dedup, quota check, versioning)
  router.post('/', uploadMiddleware.single('file'), async (req, res, next) => {
    let newlyUploadedKey = null;
    try {
      const validation = validateUploadedFile(req.file);
      if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
      }

      const buffer = req.file.buffer;
      const sizeBytes = buffer.length;
      const safeName = sanitizeFilename(req.file.originalname);
      const normalized = normalizeFilename(safeName);
      const { extension, mimeType } = validation;
      const sha256Hash = sha256Buffer(buffer);
      const tenantId = req.user.tenantId;
      const note = req.body.note ? String(req.body.note).trim().slice(0, 140) : null;

      // Check if this content hash already exists in global object storage (physical dedup)
      // and whether THIS tenant already references it (tenant quota dedup)
      const existingBlobRes = await db.query(
        'SELECT id, size_bytes, storage_provider, storage_key FROM blobs WHERE sha256_hash = $1',
        [sha256Hash]
      );
      const existingBlob = existingBlobRes.rows[0] || null;

      let tenantAlreadyReferencesHash = false;
      if (existingBlob && SYSTEM_CONFIG.DEDUPLICATION_ENABLED) {
        const tenantRefRes = await db.query(
          'SELECT id FROM file_versions WHERE tenant_id = $1 AND blob_id = $2 LIMIT 1',
          [tenantId, existingBlob.id]
        );
        tenantAlreadyReferencesHash = tenantRefRes.rows.length > 0;
      }

      // Compute exact quota usage BEFORE storing
      const currentUsage = await getTenantUsageStats(db, tenantId);
      const marginalBytes = tenantAlreadyReferencesHash ? 0 : sizeBytes;

      if (currentUsage.usedBytes + marginalBytes > currentUsage.quotaBytes) {
        const remaining = currentUsage.remainingBytes;
        return res.status(413).json({
          error:
            `Upload rejected: quota exceeded. ` +
            `File size: ${formatBytes(sizeBytes)} (${sizeBytes.toLocaleString()} bytes). ` +
            `Current usage: ${formatBytes(currentUsage.usedBytes)} (${currentUsage.usedBytes.toLocaleString()} bytes). ` +
            `Remaining space: ${formatBytes(remaining)} (${remaining.toLocaleString()} bytes). ` +
            `Tenant quota: ${formatBytes(currentUsage.quotaBytes)} (${currentUsage.quotaBytes.toLocaleString()} bytes).`,
          quota: {
            quotaBytes: currentUsage.quotaBytes,
            usedBytes: currentUsage.usedBytes,
            remainingBytes: remaining,
            incomingBytes: sizeBytes,
            projectedBytes: currentUsage.usedBytes + marginalBytes,
            exceededByBytes: currentUsage.usedBytes + marginalBytes - currentUsage.quotaBytes,
          },
        });
      }

      // Upload physical blob to cloud object storage ONLY if not already stored
      let blobId = existingBlob?.id || null;
      let uploadedMeta = null;

      if (!existingBlob) {
        const storageKey = `blobs/${sha256Hash}.${extension}`;
        uploadedMeta = await storage.uploadObject({
          key: storageKey,
          buffer,
          mimeType,
        });
        newlyUploadedKey = uploadedMeta.storageKey;
      }

      // Optional AI summary + auto-tags for PDFs (non-blocking if external API is slow/unconfigured)
      let aiResult = null;
      if (SYSTEM_CONFIG.AI_AUTO_SUMMARY_ENABLED && extension === 'pdf') {
        try {
          aiResult = await summarizePdfBuffer(buffer, safeName);
        } catch (aiErr) {
          console.warn('Skipping PDF AI summary:', aiErr.message);
        }
      }

      const txResult = await db.withTransaction(async (tx) => {
        if (!blobId) {
          const newBlobId = generateId();
          const insertBlob = await tx.query(
            `INSERT INTO blobs (id, sha256_hash, size_bytes, mime_type, storage_provider, storage_key)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (sha256_hash) DO UPDATE SET sha256_hash = EXCLUDED.sha256_hash
             RETURNING id`,
            [newBlobId, sha256Hash, sizeBytes, mimeType, uploadedMeta.provider, uploadedMeta.storageKey]
          );
          blobId = insertBlob.rows[0].id;
          // Blob is now tracked in DB; don't clean it up in catch block if later steps succeeded
          if (blobId === newBlobId) {
            newlyUploadedKey = null;
          }
        }

        // Check if file with same name already exists in this tenant -> create new version
        const existingFileRes = await tx.query(
          'SELECT id, filename FROM files WHERE tenant_id = $1 AND normalized_name = $2',
          [tenantId, normalized]
        );

        let fileId;
        let isNewVersion = false;
        let nextVersionNumber = 1;

        if (existingFileRes.rows.length > 0) {
          fileId = existingFileRes.rows[0].id;
          isNewVersion = true;
          const maxVerRes = await tx.query(
            'SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM file_versions WHERE file_id = $1',
            [fileId]
          );
          nextVersionNumber = Number(maxVerRes.rows[0].max_ver) + 1;
        } else {
          fileId = generateId();
          await tx.query(
            `INSERT INTO files (id, tenant_id, filename, normalized_name, extension, mime_type, created_by, ai_summary, ai_tags, ai_source)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [
              fileId,
              tenantId,
              safeName,
              normalized,
              extension,
              mimeType,
              req.user.id,
              aiResult?.summary || null,
              JSON.stringify(aiResult?.tags || []),
              aiResult?.source || null,
            ]
          );
        }

        const versionId = generateId();
        await tx.query(
          `INSERT INTO file_versions (id, file_id, tenant_id, blob_id, version_number, size_bytes, mime_type, sha256_hash, is_deduplicated, uploaded_by, note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            versionId,
            fileId,
            tenantId,
            blobId,
            nextVersionNumber,
            sizeBytes,
            mimeType,
            sha256Hash,
            tenantAlreadyReferencesHash,
            req.user.id,
            note,
          ]
        );

        await tx.query(
          `UPDATE files
           SET current_version_id = $1,
               filename = $2,
               mime_type = $3,
               ai_summary = COALESCE($4, ai_summary),
               ai_tags = CASE WHEN $5::boolean THEN $6::jsonb ELSE ai_tags END,
               ai_source = COALESCE($7, ai_source),
               updated_at = NOW()
           WHERE id = $8 AND tenant_id = $9`,
          [
            versionId,
            safeName,
            mimeType,
            aiResult?.summary || null,
            Boolean(aiResult && aiResult.tags?.length),
            JSON.stringify(aiResult?.tags || []),
            aiResult?.source || null,
            fileId,
            tenantId,
          ]
        );

        // Enforce MAX_VERSIONS_KEPT (3): automatically delete older versions
        const overflowRes = await tx.query(
          `SELECT id, blob_id, version_number
           FROM file_versions
           WHERE file_id = $1
           ORDER BY version_number DESC
           OFFSET $2`,
          [fileId, SYSTEM_CONFIG.MAX_VERSIONS_KEPT]
        );

        const evictedBlobIds = [];
        const evictedVersions = [];
        for (const oldVer of overflowRes.rows) {
          await tx.query('DELETE FROM file_versions WHERE id = $1', [oldVer.id]);
          evictedBlobIds.push(oldVer.blob_id);
          evictedVersions.push(Number(oldVer.version_number));
        }

        const blobsToDelete = evictedBlobIds.length > 0
          ? await findAndDeleteOrphanBlobs(tx, evictedBlobIds)
          : [];

        await logActivity(tx, {
          tenantId,
          userId: req.user.id,
          actorName: req.user.name,
          action: 'upload',
          fileId,
          fileName: safeName,
          details: {
            versionNumber: nextVersionNumber,
            isNewVersion,
            sizeBytes,
            deduplicated: tenantAlreadyReferencesHash,
            evictedVersions,
          },
        });

        const updatedUsage = await recordUsageSnapshot(tx, tenantId);

        return {
          fileId,
          versionId,
          versionNumber: nextVersionNumber,
          isNewVersion,
          deduplicated: tenantAlreadyReferencesHash,
          evictedVersions,
          blobsToDelete,
          usage: updatedUsage,
        };
      });

      // Clean up evicted unreferenced objects in cloud object storage AFTER commit
      for (const obj of txResult.blobsToDelete) {
        await storage.deleteObject({ key: obj.storageKey }).catch((e) => {
          console.warn('Orphan blob cleanup warning:', e.message);
        });
      }

      res.status(201).json({
        file: {
          id: txResult.fileId,
          filename: safeName,
          extension,
          mimeType,
          sizeBytes,
          currentVersionId: txResult.versionId,
          currentVersionNumber: txResult.versionNumber,
          isNewVersion: txResult.isNewVersion,
          isDeduplicated: txResult.deduplicated,
          evictedVersions: txResult.evictedVersions,
          sha256Hash,
          isPreviewable: SYSTEM_CONFIG.PREVIEWABLE_EXTENSIONS.includes(extension),
          aiSummary: aiResult?.summary || null,
          aiTags: aiResult?.tags || [],
          aiSource: aiResult?.source || null,
        },
        usage: txResult.usage,
      });
    } catch (err) {
      if (newlyUploadedKey) {
        await storage.deleteObject({ key: newlyUploadedKey }).catch(() => {});
      }
      next(err);
    }
  });

  // GET /api/files/:id — Single file metadata + versions (strict tenant isolation)
  router.get('/:id', async (req, res, next) => {
    try {
      const fileRes = await db.query(
        `SELECT f.id, f.filename, f.extension, f.mime_type, f.current_version_id,
                f.ai_summary, f.ai_tags, f.ai_source, f.created_by, f.created_at, f.updated_at,
                u.name AS owner_name
         FROM files f
         LEFT JOIN users u ON u.id = f.created_by
         WHERE f.id = $1 AND f.tenant_id = $2`,
        [req.params.id, req.user.tenantId]
      );

      if (fileRes.rows.length === 0) {
        return res.status(404).json({ error: 'File not found in your workspace.' });
      }

      const file = fileRes.rows[0];
      const versionsRes = await db.query(
        `SELECT fv.id, fv.version_number, fv.size_bytes, fv.mime_type, fv.sha256_hash,
                fv.is_deduplicated, fv.note, fv.created_at, u.name AS uploaded_by_name
         FROM file_versions fv
         LEFT JOIN users u ON u.id = fv.uploaded_by
         WHERE fv.file_id = $1 AND fv.tenant_id = $2
         ORDER BY fv.version_number DESC`,
        [file.id, req.user.tenantId]
      );

      res.json({
        file: {
          id: file.id,
          filename: file.filename,
          extension: file.extension,
          mimeType: file.mime_type,
          currentVersionId: file.current_version_id,
          isPreviewable: SYSTEM_CONFIG.PREVIEWABLE_EXTENSIONS.includes(file.extension),
          uploadedBy: file.owner_name || 'Unknown',
          canDelete: req.user.role === 'owner' || file.created_by === req.user.id,
          aiSummary: file.ai_summary,
          aiTags: Array.isArray(file.ai_tags) ? file.ai_tags : [],
          aiSource: file.ai_source,
          createdAt: file.created_at,
          updatedAt: file.updated_at,
        },
        versions: versionsRes.rows.map((v) => ({
          id: v.id,
          versionNumber: Number(v.version_number),
          sizeBytes: Number(v.size_bytes),
          mimeType: v.mime_type,
          sha256Hash: v.sha256_hash,
          isDeduplicated: Boolean(v.is_deduplicated),
          note: v.note,
          uploadedBy: v.uploaded_by_name || 'Unknown',
          createdAt: v.created_at,
          isCurrent: v.id === file.current_version_id,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/files/:id/versions
  router.get('/:id/versions', async (req, res, next) => {
    try {
      const fileRes = await db.query(
        'SELECT id, filename, current_version_id FROM files WHERE id = $1 AND tenant_id = $2',
        [req.params.id, req.user.tenantId]
      );
      if (fileRes.rows.length === 0) {
        return res.status(404).json({ error: 'File not found in your workspace.' });
      }
      const file = fileRes.rows[0];

      const versionsRes = await db.query(
        `SELECT fv.id, fv.version_number, fv.size_bytes, fv.mime_type, fv.sha256_hash,
                fv.is_deduplicated, fv.note, fv.created_at, u.name AS uploaded_by_name
         FROM file_versions fv
         LEFT JOIN users u ON u.id = fv.uploaded_by
         WHERE fv.file_id = $1 AND fv.tenant_id = $2
         ORDER BY fv.version_number DESC`,
        [file.id, req.user.tenantId]
      );

      res.json({
        fileId: file.id,
        filename: file.filename,
        maxVersionsKept: SYSTEM_CONFIG.MAX_VERSIONS_KEPT,
        versions: versionsRes.rows.map((v) => ({
          id: v.id,
          versionNumber: Number(v.version_number),
          sizeBytes: Number(v.size_bytes),
          mimeType: v.mime_type,
          sha256Hash: v.sha256_hash,
          isDeduplicated: Boolean(v.is_deduplicated),
          note: v.note,
          uploadedBy: v.uploaded_by_name || 'Unknown',
          createdAt: v.created_at,
          isCurrent: v.id === file.current_version_id,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/files/:id/versions/:versionId/restore
  router.post('/:id/versions/:versionId/restore', async (req, res, next) => {
    try {
      const result = await db.withTransaction(async (tx) => {
        const fileRes = await tx.query(
          'SELECT id, filename, current_version_id FROM files WHERE id = $1 AND tenant_id = $2',
          [req.params.id, req.user.tenantId]
        );
        if (fileRes.rows.length === 0) {
          const err = new Error('File not found in your workspace.');
          err.status = 404;
          throw err;
        }
        const file = fileRes.rows[0];

        const verRes = await tx.query(
          `SELECT id, blob_id, version_number, size_bytes, mime_type, sha256_hash
           FROM file_versions
           WHERE id = $1 AND file_id = $2 AND tenant_id = $3`,
          [req.params.versionId, file.id, req.user.tenantId]
        );
        if (verRes.rows.length === 0) {
          const err = new Error('Version not found for this file.');
          err.status = 404;
          throw err;
        }
        const target = verRes.rows[0];

        if (target.id === file.current_version_id) {
          return {
            alreadyCurrent: true,
            fileId: file.id,
            filename: file.filename,
            versionNumber: Number(target.version_number),
            blobsToDelete: [],
          };
        }

        const maxVerRes = await tx.query(
          'SELECT COALESCE(MAX(version_number), 0)::int AS max_ver FROM file_versions WHERE file_id = $1',
          [file.id]
        );
        const newVersionNumber = Number(maxVerRes.rows[0].max_ver) + 1;
        const newVersionId = generateId();

        // Restoring reuses the existing deduplicated blob_id (0 extra bytes!)
        await tx.query(
          `INSERT INTO file_versions (id, file_id, tenant_id, blob_id, version_number, size_bytes, mime_type, sha256_hash, is_deduplicated, uploaded_by, note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9, $10)`,
          [
            newVersionId,
            file.id,
            req.user.tenantId,
            target.blob_id,
            newVersionNumber,
            target.size_bytes,
            target.mime_type,
            target.sha256_hash,
            req.user.id,
            `Restored from v${target.version_number}`,
          ]
        );

        await tx.query(
          'UPDATE files SET current_version_id = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3',
          [newVersionId, file.id, req.user.tenantId]
        );

        // Enforce MAX_VERSIONS_KEPT (3)
        const overflowRes = await tx.query(
          `SELECT id, blob_id, version_number
           FROM file_versions
           WHERE file_id = $1
           ORDER BY version_number DESC
           OFFSET $2`,
          [file.id, SYSTEM_CONFIG.MAX_VERSIONS_KEPT]
        );

        const evictedBlobIds = [];
        const evictedVersions = [];
        for (const oldVer of overflowRes.rows) {
          await tx.query('DELETE FROM file_versions WHERE id = $1', [oldVer.id]);
          evictedBlobIds.push(oldVer.blob_id);
          evictedVersions.push(Number(oldVer.version_number));
        }

        const blobsToDelete = evictedBlobIds.length > 0
          ? await findAndDeleteOrphanBlobs(tx, evictedBlobIds)
          : [];

        await logActivity(tx, {
          tenantId: req.user.tenantId,
          userId: req.user.id,
          actorName: req.user.name,
          action: 'restore',
          fileId: file.id,
          fileName: file.filename,
          details: {
            restoredFromVersion: Number(target.version_number),
            newVersionNumber,
            evictedVersions,
          },
        });

        await recordUsageSnapshot(tx, req.user.tenantId);

        return {
          alreadyCurrent: false,
          fileId: file.id,
          filename: file.filename,
          restoredFromVersion: Number(target.version_number),
          currentVersionId: newVersionId,
          currentVersionNumber: newVersionNumber,
          evictedVersions,
          blobsToDelete,
        };
      });

      for (const obj of result.blobsToDelete) {
        await storage.deleteObject({ key: obj.storageKey }).catch(() => {});
      }

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/files/:id/download — Stream file from cloud object storage (supports ?versionId= and ?preview=1)
  router.get('/:id/download', async (req, res, next) => {
    try {
      const requestedVersionId = req.query.versionId ? String(req.query.versionId) : null;
      const isPreview = req.query.preview === '1' || req.query.preview === 'true';

      const fileRes = await db.query(
        'SELECT id, filename, extension, current_version_id FROM files WHERE id = $1 AND tenant_id = $2',
        [req.params.id, req.user.tenantId]
      );
      if (fileRes.rows.length === 0) {
        return res.status(404).json({ error: 'File not found in your workspace.' });
      }
      const file = fileRes.rows[0];
      const versionId = requestedVersionId || file.current_version_id;

      const verRes = await db.query(
        `SELECT fv.id, fv.version_number, fv.size_bytes, fv.mime_type, b.storage_key
         FROM file_versions fv
         JOIN blobs b ON b.id = fv.blob_id
         WHERE fv.id = $1 AND fv.file_id = $2 AND fv.tenant_id = $3`,
        [versionId, file.id, req.user.tenantId]
      );
      if (verRes.rows.length === 0) {
        return res.status(404).json({ error: 'Requested file version was not found.' });
      }
      const version = verRes.rows[0];

      const buffer = await storage.downloadObject({ key: version.storage_key });

      if (!isPreview) {
        await logActivity(db, {
          tenantId: req.user.tenantId,
          userId: req.user.id,
          actorName: req.user.name,
          action: 'download',
          fileId: file.id,
          fileName: file.filename,
          details: { versionNumber: Number(version.version_number) },
        });
      }

      const disposition = isPreview ? 'inline' : 'attachment';
      res.setHeader('Content-Type', version.mime_type);
      res.setHeader('Content-Length', buffer.length);
      res.setHeader('Content-Disposition', `${disposition}; filename="${file.filename.replace(/"/g, '')}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/files/:id/share — Generate an expiring public share link (10 minutes)
  router.post('/:id/share', async (req, res, next) => {
    try {
      const fileRes = await db.query(
        'SELECT id, filename, current_version_id FROM files WHERE id = $1 AND tenant_id = $2',
        [req.params.id, req.user.tenantId]
      );
      if (fileRes.rows.length === 0) {
        return res.status(404).json({ error: 'File not found in your workspace.' });
      }
      const file = fileRes.rows[0];
      const versionId = req.body?.versionId || file.current_version_id;

      const verCheck = await db.query(
        'SELECT id, version_number FROM file_versions WHERE id = $1 AND file_id = $2 AND tenant_id = $3',
        [versionId, file.id, req.user.tenantId]
      );
      if (verCheck.rows.length === 0) {
        return res.status(404).json({ error: 'File version not found.' });
      }

      const token = generateShareToken();
      const expiresAt = new Date(Date.now() + SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MS);
      const linkId = generateId();

      await db.withTransaction(async (tx) => {
        await tx.query(
          `INSERT INTO share_links (id, tenant_id, file_id, version_id, token, created_by, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [linkId, req.user.tenantId, file.id, versionId, token, req.user.id, expiresAt.toISOString()]
        );

        await logActivity(tx, {
          tenantId: req.user.tenantId,
          userId: req.user.id,
          actorName: req.user.name,
          action: 'share',
          fileId: file.id,
          fileName: file.filename,
          details: {
            versionNumber: Number(verCheck.rows[0].version_number),
            expiresAt: expiresAt.toISOString(),
            expiryMinutes: SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MINUTES,
          },
        });
      });

      const shareUrl = `${buildShareBaseUrl(req)}/s/${token}`;
      res.status(201).json({
        id: linkId,
        token,
        shareUrl,
        expiresAt: expiresAt.toISOString(),
        expiresInMinutes: SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MINUTES,
        expiresInSeconds: Math.round(SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MS / 1000),
        filename: file.filename,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/files/:id/ai-summary — Regenerate AI summary & tags for a PDF
  router.post('/:id/ai-summary', async (req, res, next) => {
    try {
      const fileRes = await db.query(
        `SELECT f.id, f.filename, f.extension, b.storage_key
         FROM files f
         JOIN file_versions fv ON fv.id = f.current_version_id
         JOIN blobs b ON b.id = fv.blob_id
         WHERE f.id = $1 AND f.tenant_id = $2`,
        [req.params.id, req.user.tenantId]
      );
      if (fileRes.rows.length === 0) {
        return res.status(404).json({ error: 'File not found in your workspace.' });
      }
      const file = fileRes.rows[0];
      if (file.extension !== 'pdf') {
        return res.status(400).json({ error: 'AI summary and tagging are available for PDF files only.' });
      }

      const buffer = await storage.downloadObject({ key: file.storage_key });
      const aiResult = await summarizePdfBuffer(buffer, file.filename);

      await db.query(
        `UPDATE files
         SET ai_summary = $1, ai_tags = $2::jsonb, ai_source = $3, updated_at = NOW()
         WHERE id = $4 AND tenant_id = $5`,
        [aiResult.summary, JSON.stringify(aiResult.tags), aiResult.source, file.id, req.user.tenantId]
      );

      res.json({
        fileId: file.id,
        aiSummary: aiResult.summary,
        aiTags: aiResult.tags,
        aiSource: aiResult.source,
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/files/:id — Delete file & all its versions, freeing space immediately
  router.delete('/:id', async (req, res, next) => {
    try {
      const txResult = await db.withTransaction(async (tx) => {
        const fileRes = await tx.query(
          'SELECT id, filename, created_by FROM files WHERE id = $1 AND tenant_id = $2',
          [req.params.id, req.user.tenantId]
        );
        if (fileRes.rows.length === 0) {
          const err = new Error('File not found in your workspace.');
          err.status = 404;
          throw err;
        }
        const file = fileRes.rows[0];

        if (req.user.role !== 'owner' && file.created_by !== req.user.id) {
          const err = new Error('Only the workspace owner or the member who uploaded this file can delete it.');
          err.status = 403;
          throw err;
        }

        const versionsRes = await tx.query(
          'SELECT blob_id FROM file_versions WHERE file_id = $1 AND tenant_id = $2',
          [file.id, req.user.tenantId]
        );
        const blobIds = versionsRes.rows.map((r) => r.blob_id);

        await tx.query('DELETE FROM share_links WHERE file_id = $1 AND tenant_id = $2', [file.id, req.user.tenantId]);
        await tx.query('DELETE FROM file_versions WHERE file_id = $1 AND tenant_id = $2', [file.id, req.user.tenantId]);
        await tx.query('DELETE FROM files WHERE id = $1 AND tenant_id = $2', [file.id, req.user.tenantId]);

        const blobsToDelete = await findAndDeleteOrphanBlobs(tx, blobIds);

        await logActivity(tx, {
          tenantId: req.user.tenantId,
          userId: req.user.id,
          actorName: req.user.name,
          action: 'delete',
          fileId: file.id,
          fileName: file.filename,
          details: { versionsRemoved: versionsRes.rows.length },
        });

        const updatedUsage = await recordUsageSnapshot(tx, req.user.tenantId);

        return {
          filename: file.filename,
          versionsRemoved: versionsRes.rows.length,
          blobsToDelete,
          usage: updatedUsage,
        };
      });

      for (const obj of txResult.blobsToDelete) {
        await storage.deleteObject({ key: obj.storageKey }).catch(() => {});
      }

      res.json({
        deleted: true,
        filename: txResult.filename,
        versionsRemoved: txResult.versionsRemoved,
        usage: txResult.usage,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
