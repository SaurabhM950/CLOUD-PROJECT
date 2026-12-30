const rawBase = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
export const API_BASE = rawBase;

export function getToken() {
  return localStorage.getItem('campusdrive_token');
}

export function setToken(token) {
  if (token) {
    localStorage.setItem('campusdrive_token', token);
  } else {
    localStorage.removeItem('campusdrive_token');
  }
}

export function buildApiUrl(path) {
  return `${API_BASE}${path}`;
}

export function buildAuthenticatedFileUrl(fileId, { versionId, preview } = {}) {
  const token = getToken();
  const params = new URLSearchParams();
  if (token) params.set('token', token);
  if (versionId) params.set('versionId', versionId);
  if (preview) params.set('preview', '1');
  return buildApiUrl(`/api/files/${fileId}/download?${params.toString()}`);
}

export async function apiRequest(path, { method = 'GET', body, isFormData = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(buildApiUrl(path), {
    method,
    headers,
    body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = { message: await res.text() };
  }

  if (!res.ok) {
    const err = new Error(data?.error || data?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}
