import { generateId } from '../utils/crypto.js';

export async function logActivity(db, {
  tenantId,
  userId = null,
  actorName,
  action,
  fileId = null,
  fileName = null,
  details = {},
}) {
  await db.query(
    `INSERT INTO activity_logs (id, tenant_id, user_id, actor_name, action, file_id, file_name, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      generateId(),
      tenantId,
      userId,
      actorName,
      action,
      fileId,
      fileName,
      JSON.stringify(details),
    ]
  );
}
