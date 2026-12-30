import { useEffect, useState } from 'react';
import { X, Link2, Copy, Check, Clock, ExternalLink, Loader2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { formatCountdown, formatDateTime } from '../utils/format.js';

export function ShareModal({ file, expiryMinutes, onClose, onShared }) {
  const [linkData, setLinkData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [remainingSec, setRemainingSec] = useState(0);

  useEffect(() => {
    if (!file) {
      setLinkData(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    setCopied(false);

    apiRequest(`/api/files/${file.id}/share`, { method: 'POST' })
      .then((data) => {
        if (!cancelled) {
          setLinkData(data);
          setRemainingSec(Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000)));
          onShared?.(data);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not create share link.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  useEffect(() => {
    if (!linkData) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.floor((new Date(linkData.expiresAt).getTime() - Date.now()) / 1000));
      setRemainingSec(left);
    }, 1000);
    return () => clearInterval(timer);
  }, [linkData]);

  if (!file) return null;

  async function copyLink() {
    if (!linkData?.shareUrl) return;
    await navigator.clipboard.writeText(linkData.shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const isExpired = linkData && remainingSec <= 0;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-900 truncate">Expiring Share Link</h3>
              <p className="text-xs text-slate-500 truncate">{file.filename}</p>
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

        <div className="p-6 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Generating secure share link...
            </div>
          ) : error ? (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">{error}</div>
          ) : linkData ? (
            <>
              <div
                className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                  isExpired ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Clock className="w-4 h-4" />
                  {isExpired ? 'Link expired (returns HTTP 410)' : `Expires in ${formatCountdown(remainingSec)}`}
                </div>
                <span className="text-xs opacity-80">{expiryMinutes} min TTL</span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Anyone with this link can download until expiry
                </label>
                <div className="flex items-stretch gap-2">
                  <input
                    type="text"
                    readOnly
                    value={linkData.shareUrl}
                    className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700"
                  />
                  <button
                    onClick={copyLink}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors shrink-0"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  Valid until {formatDateTime(linkData.expiresAt)}. After expiry, requests return <strong>HTTP 410 Gone</strong>.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <a
                  href={linkData.shareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Test link in new tab
                </a>
                <button
                  onClick={onClose}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Done
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
