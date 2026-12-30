import jwt from 'jsonwebtoken';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      const err = new Error('JWT_SECRET is not configured.');
      err.status = 503;
      throw err;
    }
    return 'campusdrive-dev-only-secret-change-in-production';
  }
  return secret;
}

export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      tenantId: user.tenant_id,
      role: user.role,
      email: user.email,
      name: user.name,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

/**
 * Stateless JWT authentication middleware.
 * Accepts Authorization: Bearer <token> or ?token=<token> (for browser iframe/img previews).
 */
export function requireAuth(db) {
  return async (req, res, next) => {
    try {
      let token = null;
      const header = req.headers.authorization;
      if (header && header.startsWith('Bearer ')) {
        token = header.slice(7).trim();
      } else if (req.query.token && typeof req.query.token === 'string') {
        token = req.query.token.trim();
      }

      if (!token) {
        return res.status(401).json({ error: 'Authentication required. Please sign in.' });
      }

      let payload;
      try {
        payload = jwt.verify(token, getJwtSecret());
      } catch {
        return res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
      }

      // Verify user still exists and belongs to the claimed tenant (prevents stale cross-tenant tokens)
      const userRes = await db.query(
        `SELECT u.id, u.tenant_id, u.name, u.email, u.role, t.name AS tenant_name, t.slug AS tenant_slug
         FROM users u
         JOIN tenants t ON t.id = u.tenant_id
         WHERE u.id = $1 AND u.tenant_id = $2`,
        [payload.sub, payload.tenantId]
      );

      if (userRes.rows.length === 0) {
        return res.status(401).json({ error: 'Account no longer exists. Please sign in again.' });
      }

      const row = userRes.rows[0];
      req.user = {
        id: row.id,
        tenantId: row.tenant_id,
        tenantName: row.tenant_name,
        tenantSlug: row.tenant_slug,
        name: row.name,
        email: row.email,
        role: row.role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: requires ${roles.join(' or ')} role.`,
      });
    }
    next();
  };
}
