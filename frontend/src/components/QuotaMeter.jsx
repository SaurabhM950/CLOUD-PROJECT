import { HardDrive, Layers, Sparkles, FileText } from 'lucide-react';
import { formatBytes } from '../utils/format.js';

export function QuotaMeter({ usage, systemConfig }) {
  const quotaBytes = usage?.quotaBytes ?? systemConfig.quotaBytes;
  const usedBytes = usage?.usedBytes ?? 0;
  const remainingBytes = usage?.remainingBytes ?? Math.max(0, quotaBytes - usedBytes);
  const savedBytes = usage?.savedBytes ?? 0;
  const usedPercent = usage?.usedPercent ?? 0;
  const fileCount = usage?.fileCount ?? 0;
  const versionCount = usage?.versionCount ?? 0;

  let barColor = 'bg-emerald-500';
  let statusBadge = { text: 'Healthy', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (usedPercent >= 90) {
    barColor = 'bg-red-500';
    statusBadge = { text: 'Almost full', cls: 'bg-red-50 text-red-700 border-red-200' };
  } else if (usedPercent >= 75) {
    barColor = 'bg-amber-500';
    statusBadge = { text: 'High usage', cls: 'bg-amber-50 text-amber-700 border-amber-200' };
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">Tenant Storage Quota</h2>
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusBadge.cls}`}>
                {statusBadge.text}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Measured service · Cloud object storage · Max {systemConfig.maxVersionsKept} versions per file
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <div className="text-xl font-bold text-slate-900 tabular-nums">
            {formatBytes(usedBytes)}
            <span className="text-sm font-medium text-slate-400"> / {formatBytes(quotaBytes)}</span>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {formatBytes(remainingBytes)} remaining ({usedPercent.toFixed(1)}% used)
          </div>
        </div>
      </div>

      <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${Math.min(100, Math.max(usedBytes > 0 ? 1.5 : 0, usedPercent))}%` }}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-100">
        <StatChip icon={FileText} label="Active Files" value={fileCount} />
        <StatChip icon={Layers} label="Stored Versions" value={versionCount} />
        <StatChip
          icon={HardDrive}
          label="Remaining Space"
          value={formatBytes(remainingBytes)}
        />
        <StatChip
          icon={Sparkles}
          label="Saved by Dedup"
          value={formatBytes(savedBytes)}
          highlight={savedBytes > 0}
        />
      </div>
    </section>
  );
}

function StatChip({ icon: Icon, label, value, highlight }) {
  return (
    <div className={`rounded-xl px-3.5 py-2.5 border ${highlight ? 'bg-indigo-50/70 border-indigo-200/80' : 'bg-slate-50/80 border-slate-200/60'}`}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
        <Icon className={`w-3.5 h-3.5 ${highlight ? 'text-indigo-600' : 'text-slate-400'}`} />
        {label}
      </div>
      <div className={`text-sm font-bold mt-0.5 tabular-nums ${highlight ? 'text-indigo-700' : 'text-slate-900'}`}>
        {value}
      </div>
    </div>
  );
}
