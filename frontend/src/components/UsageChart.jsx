import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { TrendingUp, Sparkles, HardDrive, Layers } from 'lucide-react';
import { formatBytes, formatShortTime } from '../utils/format.js';

export function UsageChart({ usage, systemConfig }) {
  const history = (usage?.history || []).map((point, idx) => ({
    label: formatShortTime(point.recordedAt) || `#${idx + 1}`,
    usedMB: Number((point.usedBytes / (1024 * 1024)).toFixed(3)),
    logicalMB: Number((point.logicalBytes / (1024 * 1024)).toFixed(3)),
    fileCount: point.fileCount,
    usedBytes: point.usedBytes,
    logicalBytes: point.logicalBytes,
  }));

  const quotaMB = Number(((usage?.quotaBytes || systemConfig.quotaBytes) / (1024 * 1024)).toFixed(2));
  const savedBytes = usage?.savedBytes || 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <HardDrive className="w-4 h-4 text-indigo-600" />
            Unique Stored (Billable Quota)
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatBytes(usage?.usedBytes || 0)}
          </div>
          <p className="text-xs text-slate-500 mt-1">Out of {formatBytes(usage?.quotaBytes || systemConfig.quotaBytes)}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Layers className="w-4 h-4 text-slate-500" />
            Logical Size (All Versions)
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {formatBytes(usage?.logicalBytes || 0)}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Across {usage?.versionCount || 0} kept version{usage?.versionCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            Saved via Deduplication
          </div>
          <div className="text-2xl font-bold text-emerald-900 mt-1.5 tabular-nums">
            {formatBytes(savedBytes)}
          </div>
          <p className="text-xs text-emerald-700/80 mt-1">
            {usage?.uniqueBlobCount || 0} unique object{usage?.uniqueBlobCount === 1 ? '' : 's'} in cloud storage
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600" />
              Storage Usage Over Time
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compares deduplicated cloud storage against logical size of all kept versions
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
              Billable (Deduped)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
              Logical Total
            </span>
          </div>
        </div>

        {history.length < 2 ? (
          <div className="h-64 flex flex-col items-center justify-center rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center px-4">
            <TrendingUp className="w-8 h-8 text-slate-400 mb-2" />
            <p className="text-sm font-medium text-slate-700">More activity needed to plot a trend</p>
            <p className="text-xs text-slate-500 mt-1">
              Upload, restore, or delete files to see your tenant’s storage curve update live.
            </p>
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="usedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="logicalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#94a3b8" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#94a3b8" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} stroke="#cbd5e1" />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  stroke="#cbd5e1"
                  tickFormatter={(v) => `${v} MB`}
                  domain={[0, (max) => Math.max(1, Math.min(quotaMB, Math.ceil((max + 0.5) * 2) / 2))]}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 10px 25px rgba(15,23,42,0.08)',
                    fontSize: '12px',
                  }}
                  formatter={(value, name) => [
                    `${Number(value).toFixed(3)} MB`,
                    name === 'usedMB' ? 'Billable (Deduped)' : 'Logical Size',
                  ]}
                />
                <ReferenceLine
                  y={quotaMB}
                  stroke="#ef4444"
                  strokeDasharray="5 5"
                  label={{ value: `Quota ${quotaMB} MB`, position: 'insideTopRight', fill: '#dc2626', fontSize: 11 }}
                />
                <Area
                  type="monotone"
                  dataKey="logicalMB"
                  stroke="#64748b"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                  fill="url(#logicalGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="usedMB"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  fill="url(#usedGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
