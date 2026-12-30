import { useEffect, useState } from 'react';
import { X, Users, Copy, Check, RefreshCw, Shield, Loader2 } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { formatDateTime } from '../utils/format.js';

export function InviteModal({ isOpen, onClose, user, tenant, onInviteRegenerated }) {
  const [members, setMembers] = useState([]);
  const [inviteCode, setInviteCode] = useState(tenant?.inviteCode || '');
  const [loading, setLoading] = useState(false);
  const [regenLoading, setRegenLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !tenant?.id) return;
    let cancelled = false;
    setLoading(true);
    setError('');

    apiRequest(`/api/tenants/${tenant.id}/members`)
      .then((data) => {
        if (!cancelled) {
          setMembers(data.members || []);
          if (data.inviteCode) setInviteCode(data.inviteCode);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load members.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, tenant?.id]);

  if (!isOpen) return null;

  const isOwner = user?.role === 'owner';

  async function handleCopy() {
    if (!inviteCode) return;
    await navigator.clipboard.writeText(inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRegenerate() {
    setRegenLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/tenants/${tenant.id}/invite/regenerate`, {
        method: 'POST',
      });
      setInviteCode(data.inviteCode);
      onInviteRegenerated?.(data.inviteCode);
    } catch (err) {
      setError(err.message || 'Failed to regenerate invite code.');
    } finally {
      setRegenLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Workspace Team & Invite</h3>
              <p className="text-xs text-slate-500">{tenant?.name}</p>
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

        <div className="p-6 space-y-5">
          {isOwner ? (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                  Member Invite Code
                </span>
                <button
                  onClick={handleRegenerate}
                  disabled={regenLoading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${regenLoading ? 'animate-spin' : ''}`} />
                  Regenerate
                </button>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 rounded-lg bg-white border border-slate-300 px-3.5 py-2.5 font-mono text-base font-bold tracking-[0.2em] text-slate-900 text-center">
                  {inviteCode || '--------'}
                </div>
                <button
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Share this code with members so they can join via <strong>Join with Invite</strong>.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600">
              <Shield className="w-4 h-4 text-slate-400 shrink-0" />
              Only the workspace <strong>owner</strong> can view or regenerate the invite code.
            </div>
          )}

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
              Members ({members.length})
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-6 text-slate-500 text-sm gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading members...
              </div>
            ) : error ? (
              <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800">{error}</div>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                {members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {m.name}{' '}
                        {m.id === user?.id && <span className="text-xs text-slate-400">(you)</span>}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {m.email} · joined {formatDateTime(m.createdAt)}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide shrink-0 ${
                        m.role === 'owner'
                          ? 'bg-indigo-100 text-indigo-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {m.role}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
