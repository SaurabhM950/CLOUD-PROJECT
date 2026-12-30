import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { SYSTEM_CONFIG } from '../config/systemConfig.js';
import { generateId, generateInviteCode, slugifyTenantName } from '../utils/crypto.js';
import { signAuthToken, requireAuth } from '../middleware/auth.js';
import { logActivity } from '../services/activityService.js';
import { recordUsageSnapshot } from '../services/quotaService.js';

export function createAuthRouter(db) {
  const router = Router();

  // Create a new tenant (club/department) and become its owner
  router.post('/signup', async (req, res, next) => {
    try {
      const tenantName = String(req.body.tenantName || '').trim();
      const name = String(req.body.name || '').trim();
      const email = String(req.body.email || '').trim().toLowerCase();
      const password = String(req.body.password || '');

      if (tenantName.length < 2 || tenantName.length > 80) {
        return res.status(400).json({ error: 'Organization / club name must be between 2 and 80 characters.' });
      }
      if (name.length < 2 || name.length > 80) {
        return res.status(400).json({ error: 'Your full name must be between 2 and 80 characters.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      }

      const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const tenantId = generateId();
      const userId = generateId();
      const slug = slugifyTenantName(tenantName);
      const inviteCode = generateInviteCode();

      const result = await db.withTransaction(async (tx) => {
        const tenantRes = await tx.query(
          `INSERT INTO tenants (id, name, slug, invite_code, quota_bytes)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, name, slug, invite_code, quota_bytes, created_at`,
          [tenantId, tenantName, slug, inviteCode, SYSTEM_CONFIG.TENANT_QUOTA_BYTES]
        );

        const userRes = await tx.query(
          `INSERT INTO users (id, tenant_id, name, email, password_hash, role)
           VALUES ($1, $2, $3, $4, $5, 'owner')
           RETURNING id, tenant_id, name, email, role, created_at`,
          [userId, tenantId, name, email, passwordHash]
        );

        await logActivity(tx, {
          tenantId,
          userId,
          actorName: name,
          action: 'signup',
          details: { tenantName, role: 'owner' },
        });

        await recordUsageSnapshot(tx, tenantId);

        return { tenant: tenantRes.rows[0], user: userRes.rows[0] };
      });

      const token = signAuthToken(result.user);
      res.status(201).json({
        token,
        user: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          role: result.user.role,
          tenantId: result.user.tenant_id,
        },
        tenant: {
          id: result.tenant.id,
          name: result.tenant.name,
          slug: result.tenant.slug,
          inviteCode: result.tenant.invite_code,
          quotaBytes: Number(result.tenant.quota_bytes),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Join an existing tenant using an invite code (role = member)
  router.post('/join', async (req, res, next) => {
    try {
      const inviteCode = String(req.body.inviteCode || '').trim().toUpperCase();
      const name = String(req.body.name || '').trim();
      const email = String(req.body.email || '').trim().toLowerCase();
      const password = String(req.body.password || '');

      if (!inviteCode) {
        return res.status(400).json({ error: 'Invite code is required.' });
      }
      if (name.length < 2 || name.length > 80) {
        return res.status(400).json({ error: 'Your full name must be between 2 and 80 characters.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Please provide a valid email address.' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      }

      const tenantRes = await db.query(
        'SELECT id, name, slug, quota_bytes FROM tenants WHERE UPPER(invite_code) = $1',
        [inviteCode]
      );
      if (tenantRes.rows.length === 0) {
        return res.status(404).json({ error: 'Invalid invite code. Check the code with your workspace owner.' });
      }
      const tenant = tenantRes.rows[0];

      const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const userId = generateId();

      const user = await db.withTransaction(async (tx) => {
        const userRes = await tx.query(
          `INSERT INTO users (id, tenant_id, name, email, password_hash, role)
           VALUES ($1, $2, $3, $4, $5, 'member')
           RETURNING id, tenant_id, name, email, role, created_at`,
          [userId, tenant.id, name, email, passwordHash]
        );

        await logActivity(tx, {
          tenantId: tenant.id,
          userId,
          actorName: name,
          action: 'join',
          details: { role: 'member' },
        });

        return userRes.rows[0];
      });

      const token = signAuthToken(user);
      res.status(201).json({
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          tenantId: user.tenant_id,
        },
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          quotaBytes: Number(tenant.quota_bytes),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Sign in to an existing account
  router.post('/login', async (req, res, next) => {
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      const password = String(req.body.password || '');

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const userRes = await db.query(
        `SELECT u.id, u.tenant_id, u.name, u.email, u.password_hash, u.role,
                t.name AS tenant_name, t.slug AS tenant_slug, t.invite_code, t.quota_bytes
         FROM users u
         JOIN tenants t ON t.id = u.tenant_id
         WHERE u.email = $1`,
        [email]
      );

      if (userRes.rows.length === 0) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const row = userRes.rows[0];
      const matches = await bcrypt.compare(password, row.password_hash);
      if (!matches) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const token = signAuthToken(row);
      res.json({
        token,
        user: {
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          tenantId: row.tenant_id,
        },
        tenant: {
          id: row.tenant_id,
          name: row.tenant_name,
          slug: row.tenant_slug,
          ...(row.role === 'owner' ? { inviteCode: row.invite_code } : {}),
          quotaBytes: Number(row.quota_bytes),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Current authenticated session profile
  router.get('/me', requireAuth(db), async (req, res, next) => {
    try {
      const tenantRes = await db.query(
        'SELECT id, name, slug, invite_code, quota_bytes, created_at FROM tenants WHERE id = $1',
        [req.user.tenantId]
      );
      if (tenantRes.rows.length === 0) {
        return res.status(404).json({ error: 'Tenant not found.' });
      }
      const tenant = tenantRes.rows[0];
      res.json({
        user: {
          id: req.user.id,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role,
          tenantId: req.user.tenantId,
        },
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          ...(req.user.role === 'owner' ? { inviteCode: tenant.invite_code } : {}),
          quotaBytes: Number(tenant.quota_bytes),
          createdAt: tenant.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
