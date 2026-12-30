import { useEffect, useState } from 'react';
import { X, History, RotateCcw, Download, Sparkles, Loader2 } from 'lucide-react';
import { apiRequest, buildAuthenticatedFileUrl } from '../api/client.js';
import { formatBytes, formatDateTime } from '../utils/format.js';

export function VersionsModal({ file, maxVersionsKept, onClose, onRestored }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    apiRequest(`/api/files/${file.id}/versions`)
      .then((data) => {
        if (!cancelled) setVersions(data.versions || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load version history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  if (!file) return null;

  async function handleRestore(version) {
    setRestoringId(version.id);
    setError('');
    try {
      const res = await apiRequest(`/api/files/${file.id}/versions/${version.id}/restore`, {
        method: 'POST',
      });
      onRestored(res);
      onClose();
    } catch (err) {
      setError(err.message || 'Restore failed.');
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-900 truncate">Version History</h3>
              <p className="text-xs text-slate-500 truncate">
                {file.filename} · Latest {maxVersionsKept} versions kept
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 max-h-[65vh] overflow-y-auto space-y-3">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-slate-500 gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading versions...
            </div>
          ) : error ? (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">{error}</div>
          ) : versions.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">No versions found.</p>
          ) : (
            versions.map((v) => (
              <div
                key={v.id}
                className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  v.isCurrent ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="font-bold text-slate-900 text-sm">Version {v.versionNumber}</span>
                    {v.isCurrent && (
                      <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white uppercase tracking-wide">
                        Current
                      </span>
                    )}
                    {v.isDeduplicated && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        <Sparkles className="w-3 h-3" />
                        Deduped
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatBytes(v.sizeBytes)} · by {v.uploadedBy} · {formatDateTime(v.createdAt)}
                  </div>
                  {v.note && <div className="text-xs text-slate-600 italic">“{v.note}”</div>}
                  <div className="text-[11px] font-mono text-slate-400">
                    sha256: {v.sha256Hash?.slice(0, 16)}…
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={buildAuthenticatedFileUrl(file.id, { versionId: v.id })}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Get
                  </a>
                  {!v.isCurrent && (
                    <button
                      onClick={() => handleRestore(v)}
                      disabled={restoringId === v.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {restoringId === v.id ? 'Restoring...' : 'Restore'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
