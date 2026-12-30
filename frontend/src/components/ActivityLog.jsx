import {
  Upload,
  Download,
  Share2,
  RotateCcw,
  Trash2,
  UserPlus,
  RefreshCw,
  Activity,
} from 'lucide-react';
import { formatBytes, formatDateTime } from '../utils/format.js';

const ACTION_META = {
  upload: { label: 'Upload', cls: 'bg-blue-50 text-blue-700 border-blue-200', icon: Upload },
  download: { label: 'Download', cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: Download },
  share: { label: 'Share', cls: 'bg-amber-50 text-amber-700 border-amber-200', icon: Share2 },
  restore: { label: 'Restore', cls: 'bg-violet-50 text-violet-700 border-violet-200', icon: RotateCcw },
  delete: { label: 'Delete', cls: 'bg-red-50 text-red-700 border-red-200', icon: Trash2 },
  signup: { label: 'Workspace', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: UserPlus },
  join: { label: 'Member Join', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: UserPlus },
  invite_regen: { label: 'Invite Regen', cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: RefreshCw },
};

function summarizeDetails(action, details = {}) {
  if (action === 'upload') {
    const parts = [];
    if (details.versionNumber) parts.push(`v${details.versionNumber}`);
    if (details.sizeBytes !== undefined) parts.push(formatBytes(details.sizeBytes));
    if (details.deduplicated) parts.push('deduplicated');
    if (details.evictedVersions?.length) parts.push(`evicted v${details.evictedVersions.join(', v')}`);
    return parts.join(' · ') || '—';
  }
  if (action === 'download') {
    const parts = [];
    if (details.versionNumber) parts.push(`v${details.versionNumber}`);
    if (details.viaShareLink) parts.push('via share link');
    return parts.join(' · ') || '—';
  }
  if (action === 'share') {
    return `Expires in ${details.expiryMinutes || 10} min`;
  }
  if (action === 'restore') {
    return `v${details.restoredFromVersion} → v${details.newVersionNumber}`;
  }
  if (action === 'delete') {
    return `${details.versionsRemoved || 1} version${details.versionsRemoved === 1 ? '' : 's'} removed`;
  }
  if (action === 'signup') {
    return `Created "${details.tenantName}" as owner`;
  }
  if (action === 'join') {
    return 'Joined with invite code';
  }
  return details.message || '—';
}

export function ActivityLog({ activities, filter, onFilterChange }) {
  const filters = ['all', 'upload', 'download', 'share', 'restore', 'delete'];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
        <div>
          <h3 className="font-semibold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-600" />
            Tenant Activity Log
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable audit trail of uploads, downloads, shares, restores, and deletions
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f}
              onClick={() => onFilterChange(f)}
              className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors ${
                filter === f
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {activities.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500">
          No activity recorded for this filter yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-xs font-semibold text-slate-500 uppercase tracking-wide border-b border-slate-100">
              <tr>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">File</th>
                <th className="px-5 py-3">Details</th>
                <th className="px-5 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activities.map((item) => {
                const meta = ACTION_META[item.action] || {
                  label: item.action,
                  cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  icon: Activity,
                };
                const Icon = meta.icon;
                return (
                  <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.cls}`}>
                        <Icon className="w-3 h-3" />
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-800 whitespace-nowrap">{item.actorName}</td>
                    <td className="px-5 py-3 text-slate-700 max-w-xs truncate">{item.fileName || '—'}</td>
                    <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {summarizeDetails(item.action, item.details)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500 text-right whitespace-nowrap">
                      {formatDateTime(item.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
