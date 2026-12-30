import { Router } from 'express';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { logActivity } from '../services/activityService.js';

function renderErrorPage(title, message, statusCode) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — CampusDrive</title>
  <style>
    body { margin:0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:#0f172a; color:#f8fafc; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
    .card { max-width:460px; width:100%; background:#1e293b; border:1px solid #334155; border-radius:16px; padding:32px; text-align:center; box-shadow:0 20px 40px rgba(0,0,0,0.4); }
    .badge { display:inline-block; background:#7f1d1d; color:#fca5a5; font-weight:700; font-size:13px; padding:6px 12px; border-radius:999px; margin-bottom:16px; }
    h1 { margin:0 0 12px; font-size:22px; }
    p { margin:0; color:#cbd5e1; line-height:1.55; font-size:15px; }
    .foot { margin-top:24px; font-size:12px; color:#64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">HTTP ${statusCode}</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <div class="foot">CampusDrive · Multi-Tenant SaaS File Vault</div>
  </div>
</body>
</html>`;
}

export function createShareRouter(db, storage) {
  const router = Router();

  // GET /s/:token — Public expiring share link download
  router.get('/s/:token', async (req, res, next) => {
    try {
      const token = String(req.params.token || '').trim();
      const wantsHtml = (req.headers.accept || '').includes('text/html');

      const linkRes = await db.query(
        `SELECT sl.id, sl.tenant_id, sl.file_id, sl.version_id, sl.expires_at, sl.download_count,
                f.filename, fv.version_number, fv.mime_type, fv.size_bytes, b.storage_key
         FROM share_links sl
         JOIN files f ON f.id = sl.file_id
         JOIN file_versions fv ON fv.id = sl.version_id
         JOIN blobs b ON b.id = fv.blob_id
         WHERE sl.token = $1`,
        [token]
      );

      if (linkRes.rows.length === 0) {
        const message = 'Share link not found or the file has been deleted.';
        if (wantsHtml) {
          return res.status(404).type('html').send(renderErrorPage('Link Not Found', message, 404));
        }
        return res.status(404).json({ error: message });
      }

      const link = linkRes.rows[0];
      const expiresAt = new Date(link.expires_at);

      if (Date.now() > expiresAt.getTime()) {
        const message =
          `This share link expired at ${expiresAt.toUTCString()}. ` +
          `CampusDrive share links expire after ${SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MINUTES} minutes.`;
        if (wantsHtml) {
          return res.status(410).type('html').send(renderErrorPage('Share Link Expired', message, 410));
        }
        return res.status(410).json({
          error: message,
          expiredAt: expiresAt.toISOString(),
          expiryMinutes: SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MINUTES,
        });
      }

      const buffer = await storage.downloadObject({ key: link.storage_key });

      await db.query(
        'UPDATE share_links SET download_count = download_count + 1 WHERE id = $1',
        [link.id]
      );

      await logActivity(db, {
        tenantId: link.tenant_id,
        userId: null,
        actorName: 'Public share link',
        action: 'download',
        fileId: link.file_id,
        fileName: link.filename,
        details: {
          viaShareLink: true,
          versionNumber: Number(link.version_number),
        },
      });

      res.setHeader('Content-Type', link.mime_type);
      res.setHeader('Content-Length', buffer.length);
      res.setHeader('Content-Disposition', `attachment; filename="${link.filename.replace(/"/g, '')}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Share-Expires-At', expiresAt.toISOString());
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
