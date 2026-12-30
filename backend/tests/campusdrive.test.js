import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { SYSTEM_CONFIG } from '../src/config/systemConfig.js';
import { validateUploadedFile } from '../src/utils/fileValidation.js';

/**
 * In-memory Postgres-like fake DB strictly for automated tests (never used in production).
 */
function createTestDb() {
  const state = {
    tenants: [],
    users: [],
    blobs: [],
    files: [],
    file_versions: [],
    share_links: [],
    activity_logs: [],
    usage_snapshots: [],
  };

  async function query(rawSql, params = []) {
    const sql = rawSql.replace(/\s+/g, ' ').trim();

    // USERS
    if (/^SELECT id FROM users WHERE email = \$1$/i.test(sql)) {
      return { rows: state.users.filter((u) => u.email === params[0]).map((u) => ({ id: u.id })) };
    }
    if (/^INSERT INTO users/i.test(sql)) {
      const role = sql.includes("'owner'") ? 'owner' : 'member';
      const row = {
        id: params[0],
        tenant_id: params[1],
        name: params[2],
        email: params[3],
        password_hash: params[4],
        role,
        created_at: new Date().toISOString(),
      };
      state.users.push(row);
      return { rows: [row] };
    }
    if (/^SELECT u\.id, u\.tenant_id, u\.name, u\.email, u\.password_hash, u\.role/i.test(sql)) {
      const u = state.users.find((x) => x.email === params[0]);
      if (!u) return { rows: [] };
      const t = state.tenants.find((x) => x.id === u.tenant_id);
      return {
        rows: [{
          ...u,
          tenant_name: t.name,
          tenant_slug: t.slug,
          invite_code: t.invite_code,
          quota_bytes: t.quota_bytes,
        }],
      };
    }
    if (/^SELECT u\.id, u\.tenant_id, u\.name, u\.email, u\.role, t\.name AS tenant_name/i.test(sql)) {
      const u = state.users.find((x) => x.id === params[0] && x.tenant_id === params[1]);
      if (!u) return { rows: [] };
      const t = state.tenants.find((x) => x.id === u.tenant_id);
      return { rows: [{ ...u, tenant_name: t.name, tenant_slug: t.slug }] };
    }
    if (/^SELECT id, name, email, role, created_at FROM users WHERE tenant_id = \$1/i.test(sql)) {
      return { rows: state.users.filter((u) => u.tenant_id === params[0]) };
    }

    // TENANTS
    if (/^INSERT INTO tenants/i.test(sql)) {
      const row = {
        id: params[0],
        name: params[1],
        slug: params[2],
        invite_code: params[3],
        quota_bytes: Number(params[4]),
        created_at: new Date().toISOString(),
      };
      state.tenants.push(row);
      return { rows: [row] };
    }
    if (/^SELECT id, name, slug, quota_bytes FROM tenants WHERE UPPER\(invite_code\) = \$1$/i.test(sql)) {
      const t = state.tenants.find((x) => x.invite_code.toUpperCase() === params[0]);
      return { rows: t ? [t] : [] };
    }
    if (/^SELECT id, name, quota_bytes FROM tenants WHERE id = \$1$/i.test(sql)) {
      const t = state.tenants.find((x) => x.id === params[0]);
      return { rows: t ? [t] : [] };
    }
    if (/^SELECT id, name, slug, invite_code, quota_bytes, created_at FROM tenants WHERE id = \$1$/i.test(sql)) {
      const t = state.tenants.find((x) => x.id === params[0]);
      return { rows: t ? [t] : [] };
    }
    if (/^SELECT invite_code FROM tenants WHERE id = \$1$/i.test(sql)) {
      const t = state.tenants.find((x) => x.id === params[0]);
      return { rows: t ? [{ invite_code: t.invite_code }] : [] };
    }
    if (/^UPDATE tenants SET invite_code = \$1 WHERE id = \$2$/i.test(sql)) {
      const t = state.tenants.find((x) => x.id === params[1]);
      if (t) t.invite_code = params[0];
      return { rows: [] };
    }

    // BLOBS
    if (/^SELECT id, size_bytes, storage_provider, storage_key FROM blobs WHERE sha256_hash = \$1$/i.test(sql)) {
      const b = state.blobs.find((x) => x.sha256_hash === params[0]);
      return { rows: b ? [b] : [] };
    }
    if (/^INSERT INTO blobs/i.test(sql)) {
      const existing = state.blobs.find((x) => x.sha256_hash === params[1]);
      if (existing) return { rows: [{ id: existing.id }] };
      const row = {
        id: params[0],
        sha256_hash: params[1],
        size_bytes: Number(params[2]),
        mime_type: params[3],
        storage_provider: params[4],
        storage_key: params[5],
        created_at: new Date().toISOString(),
      };
      state.blobs.push(row);
      return { rows: [{ id: row.id }] };
    }
    if (/^DELETE FROM blobs WHERE id = \$1 RETURNING/i.test(sql)) {
      const idx = state.blobs.findIndex((x) => x.id === params[0]);
      if (idx === -1) return { rows: [] };
      const [removed] = state.blobs.splice(idx, 1);
      return { rows: [{ storage_provider: removed.storage_provider, storage_key: removed.storage_key }] };
    }

    // QUOTA & SNAPSHOTS
    if (/^SELECT COALESCE\(SUM\(b\.size_bytes\), 0\)::bigint AS used_bytes/i.test(sql)) {
      const blobIds = new Set(
        state.file_versions.filter((fv) => fv.tenant_id === params[0]).map((fv) => fv.blob_id)
      );
      let used = 0;
      for (const b of state.blobs) {
        if (blobIds.has(b.id)) used += Number(b.size_bytes);
      }
      return { rows: [{ used_bytes: used, unique_blob_count: blobIds.size }] };
    }
    if (/^SELECT COALESCE\(SUM\(size_bytes\), 0\)::bigint AS logical_bytes/i.test(sql)) {
      const vers = state.file_versions.filter((fv) => fv.tenant_id === params[0]);
      const sum = vers.reduce((acc, v) => acc + Number(v.size_bytes), 0);
      return { rows: [{ logical_bytes: sum, version_count: vers.length }] };
    }
    if (/^SELECT COUNT\(\*\)::int AS file_count FROM files WHERE tenant_id = \$1$/i.test(sql)) {
      return { rows: [{ file_count: state.files.filter((f) => f.tenant_id === params[0]).length }] };
    }
    if (/^INSERT INTO usage_snapshots/i.test(sql)) {
      state.usage_snapshots.push({
        id: params[0],
        tenant_id: params[1],
        used_bytes: Number(params[2]),
        logical_bytes: Number(params[3]),
        file_count: Number(params[4]),
        recorded_at: new Date().toISOString(),
      });
      return { rows: [] };
    }
    if (/^SELECT used_bytes, logical_bytes, file_count, recorded_at FROM/i.test(sql)) {
      return { rows: state.usage_snapshots.filter((s) => s.tenant_id === params[0]) };
    }

    // FILES
    if (/^SELECT id FROM file_versions WHERE tenant_id = \$1 AND blob_id = \$2 LIMIT 1$/i.test(sql)) {
      const found = state.file_versions.find((fv) => fv.tenant_id === params[0] && fv.blob_id === params[1]);
      return { rows: found ? [{ id: found.id }] : [] };
    }
    if (/^SELECT id, filename FROM files WHERE tenant_id = \$1 AND normalized_name = \$2$/i.test(sql)) {
      const f = state.files.find((x) => x.tenant_id === params[0] && x.normalized_name === params[1]);
      return { rows: f ? [{ id: f.id, filename: f.filename }] : [] };
    }
    if (/^INSERT INTO files/i.test(sql)) {
      const row = {
        id: params[0],
        tenant_id: params[1],
        filename: params[2],
        normalized_name: params[3],
        extension: params[4],
        mime_type: params[5],
        current_version_id: null,
        created_by: params[6],
        ai_summary: params[7],
        ai_tags: JSON.parse(params[8] || '[]'),
        ai_source: params[9],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      state.files.push(row);
      return { rows: [row] };
    }
    if (/^UPDATE files SET current_version_id = \$1, filename = \$2/i.test(sql)) {
      const f = state.files.find((x) => x.id === params[7] && x.tenant_id === params[8]);
      if (f) {
        f.current_version_id = params[0];
        f.filename = params[1];
        f.mime_type = params[2];
        if (params[3]) f.ai_summary = params[3];
        if (params[4]) f.ai_tags = JSON.parse(params[5] || '[]');
        if (params[6]) f.ai_source = params[6];
        f.updated_at = new Date().toISOString();
      }
      return { rows: [] };
    }
    if (/^UPDATE files SET current_version_id = \$1, updated_at = NOW\(\) WHERE id = \$2 AND tenant_id = \$3$/i.test(sql)) {
      const f = state.files.find((x) => x.id === params[1] && x.tenant_id === params[2]);
      if (f) {
        f.current_version_id = params[0];
        f.updated_at = new Date().toISOString();
      }
      return { rows: [] };
    }
    if (/^SELECT f\.id, f\.filename, f\.extension, f\.mime_type, f\.current_version_id, f\.ai_summary/i.test(sql) && !sql.includes('WHERE f.id =')) {
      const rows = state.files
        .filter((f) => f.tenant_id === params[0])
        .map((f) => {
          const cv = state.file_versions.find((v) => v.id === f.current_version_id);
          const owner = state.users.find((u) => u.id === f.created_by);
          const count = state.file_versions.filter((v) => v.file_id === f.id).length;
          return {
            ...f,
            current_version_number: cv?.version_number || 1,
            size_bytes: cv?.size_bytes || 0,
            sha256_hash: cv?.sha256_hash || '',
            is_deduplicated: cv?.is_deduplicated || false,
            owner_name: owner?.name || 'Unknown',
            version_count: count,
          };
        });
      return { rows };
    }
    if (/^SELECT f\.id, f\.filename, f\.extension, f\.mime_type, f\.current_version_id, f\.ai_summary/i.test(sql) && sql.includes('WHERE f.id =')) {
      const f = state.files.find((x) => x.id === params[0] && x.tenant_id === params[1]);
      if (!f) return { rows: [] };
      const owner = state.users.find((u) => u.id === f.created_by);
      return { rows: [{ ...f, owner_name: owner?.name || 'Unknown' }] };
    }
    if (/^SELECT id, filename, current_version_id FROM files WHERE id = \$1 AND tenant_id = \$2$/i.test(sql)) {
      const f = state.files.find((x) => x.id === params[0] && x.tenant_id === params[1]);
      return { rows: f ? [f] : [] };
    }
    if (/^SELECT id, filename, extension, current_version_id FROM files WHERE id = \$1 AND tenant_id = \$2$/i.test(sql)) {
      const f = state.files.find((x) => x.id === params[0] && x.tenant_id === params[1]);
      return { rows: f ? [f] : [] };
    }
    if (/^SELECT id, filename, created_by FROM files WHERE id = \$1 AND tenant_id = \$2$/i.test(sql)) {
      const f = state.files.find((x) => x.id === params[0] && x.tenant_id === params[1]);
      return { rows: f ? [f] : [] };
    }
    if (/^DELETE FROM files WHERE id = \$1 AND tenant_id = \$2$/i.test(sql)) {
      state.files = state.files.filter((x) => !(x.id === params[0] && x.tenant_id === params[1]));
      return { rows: [] };
    }

    // FILE VERSIONS
    if (/^SELECT COALESCE\(MAX\(version_number\), 0\)::int AS max_ver FROM file_versions WHERE file_id = \$1$/i.test(sql)) {
      const maxVer = state.file_versions
        .filter((v) => v.file_id === params[0])
        .reduce((m, v) => Math.max(m, v.version_number), 0);
      return { rows: [{ max_ver: maxVer }] };
    }
    if (/^INSERT INTO file_versions/i.test(sql)) {
      const isTrueLiteral = sql.includes('TRUE,');
      const row = isTrueLiteral
        ? {
            id: params[0],
            file_id: params[1],
            tenant_id: params[2],
            blob_id: params[3],
            version_number: Number(params[4]),
            size_bytes: Number(params[5]),
            mime_type: params[6],
            sha256_hash: params[7],
            is_deduplicated: true,
            uploaded_by: params[8],
            note: params[9],
            created_at: new Date().toISOString(),
          }
        : {
            id: params[0],
            file_id: params[1],
            tenant_id: params[2],
            blob_id: params[3],
            version_number: Number(params[4]),
            size_bytes: Number(params[5]),
            mime_type: params[6],
            sha256_hash: params[7],
            is_deduplicated: Boolean(params[8]),
            uploaded_by: params[9],
            note: params[10],
            created_at: new Date().toISOString(),
          };
      state.file_versions.push(row);
      return { rows: [row] };
    }
    if (/OFFSET \$2$/i.test(sql)) {
      const ordered = state.file_versions
        .filter((v) => v.file_id === params[0])
        .sort((a, b) => b.version_number - a.version_number);
      return { rows: ordered.slice(Number(params[1])) };
    }
    if (/^DELETE FROM file_versions WHERE id = \$1$/i.test(sql)) {
      state.file_versions = state.file_versions.filter((v) => v.id !== params[0]);
      return { rows: [] };
    }
    if (/^DELETE FROM file_versions WHERE file_id = \$1 AND tenant_id = \$2$/i.test(sql)) {
      state.file_versions = state.file_versions.filter(
        (v) => !(v.file_id === params[0] && v.tenant_id === params[1])
      );
      return { rows: [] };
    }
    if (/^SELECT COUNT\(\*\)::int AS ref_count FROM file_versions WHERE blob_id = \$1$/i.test(sql)) {
      return { rows: [{ ref_count: state.file_versions.filter((v) => v.blob_id === params[0]).length }] };
    }
    if (/^SELECT fv\.id, fv\.version_number, fv\.size_bytes, fv\.mime_type, fv\.sha256_hash/i.test(sql)) {
      const rows = state.file_versions
        .filter((v) => v.file_id === params[0] && v.tenant_id === params[1])
        .sort((a, b) => b.version_number - a.version_number)
        .map((v) => ({
          ...v,
          uploaded_by_name: state.users.find((u) => u.id === v.uploaded_by)?.name || 'Unknown',
        }));
      return { rows };
    }
    if (/^SELECT id, blob_id, version_number, size_bytes, mime_type, sha256_hash FROM file_versions/i.test(sql)) {
      const v = state.file_versions.find(
        (x) => x.id === params[0] && x.file_id === params[1] && x.tenant_id === params[2]
      );
      return { rows: v ? [v] : [] };
    }
    if (/^SELECT id, version_number FROM file_versions WHERE id = \$1 AND file_id = \$2 AND tenant_id = \$3$/i.test(sql)) {
      const v = state.file_versions.find(
        (x) => x.id === params[0] && x.file_id === params[1] && x.tenant_id === params[2]
      );
      return { rows: v ? [{ id: v.id, version_number: v.version_number }] : [] };
    }
    if (/^SELECT blob_id FROM file_versions WHERE file_id = \$1 AND tenant_id = \$2$/i.test(sql)) {
      return {
        rows: state.file_versions
          .filter((v) => v.file_id === params[0] && v.tenant_id === params[1])
          .map((v) => ({ blob_id: v.blob_id })),
      };
    }
    if (/^SELECT fv\.id, fv\.version_number, fv\.size_bytes, fv\.mime_type, b\.storage_key/i.test(sql)) {
      const v = state.file_versions.find(
        (x) => x.id === params[0] && x.file_id === params[1] && x.tenant_id === params[2]
      );
      if (!v) return { rows: [] };
      const b = state.blobs.find((x) => x.id === v.blob_id);
      return { rows: [{ ...v, storage_key: b.storage_key }] };
    }

    // SHARE LINKS
    if (/^INSERT INTO share_links/i.test(sql)) {
      state.share_links.push({
        id: params[0],
        tenant_id: params[1],
        file_id: params[2],
        version_id: params[3],
        token: params[4],
        created_by: params[5],
        expires_at: params[6],
        download_count: 0,
        created_at: new Date().toISOString(),
      });
      return { rows: [] };
    }
    if (/^DELETE FROM share_links WHERE file_id = \$1 AND tenant_id = \$2$/i.test(sql)) {
      state.share_links = state.share_links.filter(
        (s) => !(s.file_id === params[0] && s.tenant_id === params[1])
      );
      return { rows: [] };
    }
    if (/^SELECT sl\.id, sl\.tenant_id, sl\.file_id, sl\.version_id, sl\.expires_at/i.test(sql)) {
      const sl = state.share_links.find((x) => x.token === params[0]);
      if (!sl) return { rows: [] };
      const f = state.files.find((x) => x.id === sl.file_id);
      const fv = state.file_versions.find((x) => x.id === sl.version_id);
      const b = state.blobs.find((x) => x.id === fv?.blob_id);
      if (!f || !fv || !b) return { rows: [] };
      return {
        rows: [{
          ...sl,
          filename: f.filename,
          version_number: fv.version_number,
          mime_type: fv.mime_type,
          size_bytes: fv.size_bytes,
          storage_key: b.storage_key,
        }],
      };
    }
    if (/^UPDATE share_links SET download_count = download_count \+ 1 WHERE id = \$1$/i.test(sql)) {
      const sl = state.share_links.find((x) => x.id === params[0]);
      if (sl) sl.download_count += 1;
      return { rows: [] };
    }

    // ACTIVITY LOGS
    if (/^INSERT INTO activity_logs/i.test(sql)) {
      state.activity_logs.push({
        id: params[0],
        tenant_id: params[1],
        user_id: params[2],
        actor_name: params[3],
        action: params[4],
        file_id: params[5],
        file_name: params[6],
        details: JSON.parse(params[7] || '{}'),
        created_at: new Date().toISOString(),
      });
      return { rows: [] };
    }
    if (/^SELECT id, user_id, actor_name, action, file_id, file_name, details, created_at FROM activity_logs/i.test(sql)) {
      let rows = state.activity_logs.filter((a) => a.tenant_id === params[0]);
      if (sql.includes('AND action = $2')) {
        rows = rows.filter((a) => a.action === params[1]);
      }
      return { rows: rows.slice().reverse() };
    }

    throw new Error(`Unhandled test SQL: ${sql}`);
  }

  return {
    state,
    query,
    async withTransaction(fn) {
      return fn({ query });
    },
  };
}

function createTestStorage() {
  const objects = new Map();
  return {
    name: 'mock-cloud',
    objects,
    async uploadObject({ key, buffer, mimeType }) {
      objects.set(key, { buffer: Buffer.from(buffer), mimeType });
      return { provider: 'supabase', storageKey: key };
    },
    async downloadObject({ key }) {
      const obj = objects.get(key);
      if (!obj) {
        const err = new Error('Object not found');
        err.status = 404;
        throw err;
      }
      return obj.buffer;
    },
    async deleteObject({ key }) {
      objects.delete(key);
    },
  };
}

function makeFakePng(sizeBytes = 64, marker = 1) {
  const buf = Buffer.alloc(sizeBytes, marker);
  // PNG magic header
  buf[0] = 0x89; buf[1] = 0x50; buf[2] = 0x4e; buf[3] = 0x47;
  buf[4] = 0x0d; buf[5] = 0x0a; buf[6] = 0x1a; buf[7] = 0x0a;
  return buf;
}

async function startServer() {
  const db = createTestDb();
  const storage = createTestStorage();
  const app = createApp({ db, storage });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return { baseUrl, db, storage, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('systemConfig holds exact mandatory Page 1 parameters', () => {
  assert.equal(SYSTEM_CONFIG.TENANT_QUOTA_MB, 15);
  assert.equal(SYSTEM_CONFIG.TENANT_QUOTA_BYTES, 15 * 1024 * 1024);
  assert.equal(SYSTEM_CONFIG.SHARE_LINK_EXPIRY_MINUTES, 10);
  assert.equal(SYSTEM_CONFIG.MAX_VERSIONS_KEPT, 3);
  assert.deepEqual([...SYSTEM_CONFIG.ALLOWED_DISPLAY_TYPES], ['PDF', 'PNG', 'JPG', 'DOCX']);
});

test('file validation rejects disallowed extensions and spoofed magic bytes', () => {
  const txt = validateUploadedFile({
    originalname: 'notes.txt',
    mimetype: 'text/plain',
    buffer: Buffer.from('hello world'),
  });
  assert.equal(txt.valid, false);

  const spoofedPdf = validateUploadedFile({
    originalname: 'fake.pdf',
    mimetype: 'application/pdf',
    buffer: Buffer.from('not really a pdf'),
  });
  assert.equal(spoofedPdf.valid, false);

  const validPng = validateUploadedFile({
    originalname: 'banner.png',
    mimetype: 'image/png',
    buffer: makeFakePng(32),
  });
  assert.equal(validPng.valid, true);
  assert.equal(validPng.extension, 'png');
});

test('end-to-end: health, multi-tenancy, isolation, quota, dedup, versioning, share expiry, activity log', async () => {
  process.env.ROLL_NO = '2300320100147';
  const srv = await startServer();

  try {
    // 1. /health mandatory format
    const healthRes = await fetch(`${srv.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.roll_no, '2300320100147');
    assert.equal(health.problem, 3);
    assert.ok(typeof health.commit === 'string' && health.commit.length > 0);

    // 2. Tenant A signup (owner)
    const signupARes = await fetch(`${srv.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantName: 'GDG ABES',
        name: 'Alice Owner',
        email: 'alice@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(signupARes.status, 201);
    const tenantA = await signupARes.json();
    assert.equal(tenantA.user.role, 'owner');
    assert.ok(tenantA.tenant.inviteCode);

    // Member joins Tenant A via invite code
    const joinRes = await fetch(`${srv.baseUrl}/api/auth/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: tenantA.tenant.inviteCode,
        name: 'Bob Member',
        email: 'bob@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(joinRes.status, 201);
    const memberA = await joinRes.json();
    assert.equal(memberA.user.role, 'member');

    // Tenant B signup (for isolation test)
    const signupBRes = await fetch(`${srv.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantName: 'IEEE ABES',
        name: 'Carol Owner',
        email: 'carol@abes.ac.in',
        password: 'password123',
      }),
    });
    assert.equal(signupBRes.status, 201);
    const tenantB = await signupBRes.json();

    // Helper to upload multipart buffer
    async function uploadFile(token, filename, buffer, mime = 'image/png') {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: mime }), filename);
      return fetch(`${srv.baseUrl}/api/files`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
    }

    // 3. Reject disallowed file type
    const badRes = await uploadFile(tenantA.token, 'malware.exe', Buffer.from('MZ123456'), 'application/octet-stream');
    assert.equal(badRes.status, 400);

    // 4. Upload file to Tenant A (6 MB)
    const sixMB = 6 * 1024 * 1024;
    const pngV1 = makeFakePng(sixMB, 1);
    const up1 = await uploadFile(tenantA.token, 'poster.png', pngV1);
    assert.equal(up1.status, 201);
    const up1Data = await up1.json();
    assert.equal(up1Data.file.currentVersionNumber, 1);
    assert.equal(up1Data.usage.usedBytes, sixMB);
    assert.equal(srv.storage.objects.size, 1);

    // 5. Deduplication: upload IDENTICAL content under another filename -> 0 extra quota, still 1 object in cloud storage!
    const dupRes = await uploadFile(tenantA.token, 'poster-copy.png', pngV1);
    assert.equal(dupRes.status, 201);
    const dupData = await dupRes.json();
    assert.equal(dupData.file.isDeduplicated, true);
    assert.equal(dupData.usage.usedBytes, sixMB);
    assert.equal(dupData.usage.savedBytes, sixMB);
    assert.equal(srv.storage.objects.size, 1);

    // 6. Strict Tenant Isolation: Tenant B cannot access Tenant A's file OR usage
    const isoFile = await fetch(`${srv.baseUrl}/api/files/${up1Data.file.id}`, {
      headers: { Authorization: `Bearer ${tenantB.token}` },
    });
    assert.equal(isoFile.status, 404);

    const isoDl = await fetch(`${srv.baseUrl}/api/files/${up1Data.file.id}/download`, {
      headers: { Authorization: `Bearer ${tenantB.token}` },
    });
    assert.equal(isoDl.status, 404);

    const isoUsage = await fetch(`${srv.baseUrl}/api/tenants/${tenantA.tenant.id}/usage`, {
      headers: { Authorization: `Bearer ${tenantB.token}` },
    });
    assert.equal(isoUsage.status, 403);

    // 7. Quota rejection with exact numbers: 6 MB used + 10 MB incoming = 16 MB > 15 MB
    const tenMB = makeFakePng(10 * 1024 * 1024, 2);
    const overRes = await uploadFile(tenantA.token, 'huge.png', tenMB);
    assert.equal(overRes.status, 413);
    const overData = await overRes.json();
    assert.match(overData.error, /15\.00 MB/);
    assert.match(overData.error, /6\.00 MB/);
    assert.match(overData.error, /9\.00 MB/);

    // 8. Versioning (keep max 3): upload v2, v3, v4 of poster.png (small unique sizes)
    const up2 = await (await uploadFile(tenantA.token, 'poster.png', makeFakePng(1024, 20))).json();
    const up3 = await (await uploadFile(tenantA.token, 'poster.png', makeFakePng(1024, 30))).json();
    const up4 = await (await uploadFile(tenantA.token, 'poster.png', makeFakePng(1024, 40))).json();
    assert.equal(up2.file.currentVersionNumber, 2);
    assert.equal(up3.file.currentVersionNumber, 3);
    assert.equal(up4.file.currentVersionNumber, 4);
    assert.deepEqual(up4.file.evictedVersions, [1]);

    const versRes = await fetch(`${srv.baseUrl}/api/files/${up1Data.file.id}/versions`, {
      headers: { Authorization: `Bearer ${tenantA.token}` },
    });
    const versData = await versRes.json();
    assert.equal(versData.versions.length, 3);
    assert.deepEqual(versData.versions.map((v) => v.versionNumber), [4, 3, 2]);

    // 9. Restore v2 -> creates v5 and evicts v2? Wait: v2 is restored as v5, so kept are [5, 4, 3]!
    const v2Id = versData.versions.find((v) => v.versionNumber === 2).id;
    const restoreRes = await fetch(`${srv.baseUrl}/api/files/${up1Data.file.id}/versions/${v2Id}/restore`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tenantA.token}` },
    });
    assert.equal(restoreRes.status, 200);
    const restoreData = await restoreRes.json();
    assert.equal(restoreData.currentVersionNumber, 5);

    // 10. Expiring share links: valid returns 200, expired returns 410
    const shareRes = await fetch(`${srv.baseUrl}/api/files/${up1Data.file.id}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tenantA.token}` },
    });
    assert.equal(shareRes.status, 201);
    const shareData = await shareRes.json();

    const okDownload = await fetch(`${srv.baseUrl}/s/${shareData.token}`);
    assert.equal(okDownload.status, 200);

    // Force link expiry in DB and assert HTTP 410
    const storedLink = srv.db.state.share_links.find((l) => l.token === shareData.token);
    storedLink.expires_at = new Date(Date.now() - 1000).toISOString();

    const expiredDownload = await fetch(`${srv.baseUrl}/s/${shareData.token}`, {
      headers: { Accept: 'application/json' },
    });
    assert.equal(expiredDownload.status, 410);
    const expiredBody = await expiredDownload.json();
    assert.match(expiredBody.error, /expired/i);

    // 11. Delete frees space immediately
    const delCopy = await fetch(`${srv.baseUrl}/api/files/${dupData.file.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tenantA.token}` },
    });
    assert.equal(delCopy.status, 200);
    const delCopyData = await delCopy.json();
    assert.equal(delCopyData.usage.usedBytes, 3072); // only 3 x 1024-byte versions remain!

    // 12. Activity log captures all actions
    const actRes = await fetch(`${srv.baseUrl}/api/tenants/${tenantA.tenant.id}/activity`, {
      headers: { Authorization: `Bearer ${tenantA.token}` },
    });
    const actData = await actRes.json();
    const actions = new Set(actData.activities.map((a) => a.action));
    for (const expected of ['signup', 'join', 'upload', 'download', 'share', 'restore', 'delete']) {
      assert.ok(actions.has(expected), `Expected activity log to include "${expected}"`);
    }
  } finally {
    await srv.close();
  }
});
