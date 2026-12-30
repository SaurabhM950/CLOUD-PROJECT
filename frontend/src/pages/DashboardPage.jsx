import { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  Search,
  Eye,
  History,
  Link2,
  Download,
  Trash2,
  FileText,
  Image as ImageIcon,
  FileType2,
  FolderOpen,
  BarChart3,
  Activity,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { apiRequest, buildAuthenticatedFileUrl } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Navbar } from '../components/Navbar.jsx';
import { QuotaMeter } from '../components/QuotaMeter.jsx';
import { UploadModal } from '../components/UploadModal.jsx';
import { FilePreviewModal } from '../components/FilePreviewModal.jsx';
import { VersionsModal } from '../components/VersionsModal.jsx';
import { ShareModal } from '../components/ShareModal.jsx';
import { InviteModal } from '../components/InviteModal.jsx';
import { UsageChart } from '../components/UsageChart.jsx';
import { ActivityLog } from '../components/ActivityLog.jsx';
import { formatBytes, formatRelativeTime } from '../utils/format.js';

function FileIcon({ extension }) {
  if (extension === 'pdf') {
    return (
      <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200/70 text-red-600 flex items-center justify-center shrink-0">
        <FileText className="w-4 h-4" />
      </div>
    );
  }
  if (['png', 'jpg', 'jpeg'].includes(extension)) {
    return (
      <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200/70 text-sky-600 flex items-center justify-center shrink-0">
        <ImageIcon className="w-4 h-4" />
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200/70 text-indigo-600 flex items-center justify-center shrink-0">
      <FileType2 className="w-4 h-4" />
    </div>
  );
}

export function DashboardPage({ notify }) {
  const { user, tenant, systemConfig, updateTenantInviteCode, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('files'); // 'files' | 'usage' | 'activity'
  const [files, setFiles] = useState([]);
  const [usage, setUsage] = useState(null);
  const [activities, setActivities] = useState([]);
  const [activityFilter, setActivityFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const [versionsFile, setVersionsFile] = useState(null);
  const [shareFile, setShareFile] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadFiles = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (typeFilter !== 'all') params.set('type', typeFilter);
    const data = await apiRequest(`/api/files?${params.toString()}`);
    setFiles(data.files || []);
  }, [search, typeFilter]);

  const loadUsage = useCallback(async () => {
    if (!tenant?.id) return;
    const data = await apiRequest(`/api/tenants/${tenant.id}/usage`);
    setUsage(data);
  }, [tenant?.id]);

  const loadActivity = useCallback(async () => {
    if (!tenant?.id) return;
    const params = new URLSearchParams();
    if (activityFilter !== 'all') params.set('action', activityFilter);
    const data = await apiRequest(`/api/tenants/${tenant.id}/activity?${params.toString()}`);
    setActivities(data.activities || []);
  }, [tenant?.id, activityFilter]);

  const refreshAll = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        await Promise.all([loadFiles(), loadUsage(), loadActivity()]);
      } catch (err) {
        notify(err.message || 'Failed to sync workspace data.', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadFiles, loadUsage, loadActivity, notify]
  );

  useEffect(() => {
    refreshAll(true);
  }, [refreshAll]);

  function handleUploaded(res) {
    const f = res.file;
    let msg = `"${f.filename}" uploaded as v${f.currentVersionNumber}.`;
    if (f.isDeduplicated) msg += ' Deduplicated (0 extra quota used).';
    if (f.evictedVersions?.length) msg += ` Evicted old v${f.evictedVersions.join(', v')}.`;
    notify(msg, 'success');
    refreshAll(true);
  }

  function handleRestored(res) {
    if (res.alreadyCurrent) {
      notify('That version is already the current version.', 'info');
      return;
    }
    notify(`Restored v${res.restoredFromVersion} as new v${res.currentVersionNumber}.`, 'success');
    refreshAll(true);
  }

  function handleAiUpdated(fileId, data) {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === fileId
          ? { ...f, aiSummary: data.aiSummary, aiTags: data.aiTags, aiSource: data.aiSource }
          : f
      )
    );
    setPreviewFile((prev) =>
      prev && prev.id === fileId
        ? { ...prev, aiSummary: data.aiSummary, aiTags: data.aiTags, aiSource: data.aiSource }
        : prev
    );
    notify('PDF summary and tags updated.', 'success');
  }

  async function handleDelete(file) {
    const ok = window.confirm(
      `Delete "${file.filename}" and all ${file.versionCount} kept version(s)? Space will be freed immediately.`
    );
    if (!ok) return;

    setDeletingId(file.id);
    try {
      const res = await apiRequest(`/api/files/${file.id}`, { method: 'DELETE' });
      notify(`Deleted "${res.filename}". Storage freed immediately.`, 'success');
      refreshAll(true);
    } catch (err) {
      notify(err.message || 'Delete failed.', 'error');
    } finally {
      setDeletingId(null);
    }
  }

  const tabs = [
    { id: 'files', label: 'Files', icon: FolderOpen, count: usage?.fileCount },
    { id: 'usage', label: 'Usage Chart', icon: BarChart3 },
    { id: 'activity', label: 'Activity Log', icon: Activity },
  ];

  const fileTypeChips = ['all', 'pdf', 'png', 'jpg', 'docx'];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar
        user={user}
        tenant={tenant}
        onOpenInvite={() => setInviteOpen(true)}
        onLogout={logout}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <QuotaMeter usage={usage} systemConfig={systemConfig} />

        {/* Navigation Tabs + Upload CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center rounded-xl bg-white border border-slate-200 p-1 shadow-xs self-start">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-all ${
                    active
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {typeof tab.count === 'number' && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => refreshAll(false)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              title="Refresh workspace"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors"
            >
              <Upload className="w-4 h-4" />
              Upload File
            </button>
          </div>
        </div>

        {/* Active Tab Content */}
        {activeTab === 'files' && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            {/* Search & Filters */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search files in your workspace..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {fileTypeChips.map((chip) => (
                  <button
                    key={chip}
                    onClick={() => setTypeFilter(chip)}
                    className={`rounded-full px-3 py-1 text-xs font-medium uppercase tracking-wide transition-colors ${
                      typeFilter === chip
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="py-16 text-center text-sm text-slate-500">Loading your files...</div>
            ) : files.length === 0 ? (
              <div className="py-16 px-4 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                  <FolderOpen className="w-6 h-6" />
                </div>
                <h3 className="font-semibold text-slate-900">No files in your vault yet</h3>
                <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
                  Upload a {systemConfig.allowedTypes.join(', ')} file to store it securely in cloud object storage.
                </p>
                <button
                  onClick={() => setUploadOpen(true)}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-sm font-semibold text-white transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  Upload first file
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50/80 text-xs font-semibold text-slate-500 uppercase tracking-wide border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3">File</th>
                      <th className="px-5 py-3">Size</th>
                      <th className="px-5 py-3">Version</th>
                      <th className="px-5 py-3 hidden md:table-cell">Uploaded By</th>
                      <th className="px-5 py-3 hidden lg:table-cell">Updated</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {files.map((file) => (
                      <tr key={file.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-start gap-3 min-w-0">
                            <FileIcon extension={file.extension} />
                            <div className="min-w-0">
                              <button
                                onClick={() => setPreviewFile(file)}
                                className="font-semibold text-slate-900 hover:text-indigo-600 truncate block max-w-[240px] sm:max-w-xs text-left transition-colors"
                              >
                                {file.filename}
                              </button>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span className="text-[11px] font-medium uppercase text-slate-400">
                                  {file.extension}
                                </span>
                                {file.isDeduplicated && (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0 text-[10px] font-semibold text-emerald-700">
                                    <Sparkles className="w-2.5 h-2.5" />
                                    Deduped
                                  </span>
                                )}
                                {file.aiTags?.slice(0, 2).map((tag) => (
                                  <span
                                    key={tag}
                                    className="hidden sm:inline rounded-full bg-slate-100 px-1.5 py-0 text-[10px] font-medium text-slate-600"
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-slate-700 font-medium tabular-nums whitespace-nowrap">
                          {formatBytes(file.sizeBytes)}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <button
                            onClick={() => setVersionsFile(file)}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700 transition-colors"
                          >
                            v{file.currentVersionNumber}
                            <span className="text-slate-400 font-normal">
                              ({file.versionCount}/{systemConfig.maxVersionsKept})
                            </span>
                          </button>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600 hidden md:table-cell whitespace-nowrap">
                          {file.uploadedBy}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 hidden lg:table-cell whitespace-nowrap">
                          {formatRelativeTime(file.updatedAt)}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            {file.isPreviewable && (
                              <ActionBtn
                                icon={Eye}
                                label="Preview"
                                onClick={() => setPreviewFile(file)}
                              />
                            )}
                            <ActionBtn
                              icon={History}
                              label="Versions"
                              onClick={() => setVersionsFile(file)}
                            />
                            <ActionBtn
                              icon={Link2}
                              label={`Share (${systemConfig.shareLinkExpiryMinutes}m link)`}
                              onClick={() => setShareFile(file)}
                            />
                            <a
                              href={buildAuthenticatedFileUrl(file.id)}
                              title="Download"
                              className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                              onClick={() => setTimeout(() => refreshAll(true), 800)}
                            >
                              <Download className="w-4 h-4" />
                            </a>
                            {file.canDelete && (
                              <button
                                onClick={() => handleDelete(file)}
                                disabled={deletingId === file.id}
                                title="Delete file"
                                className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'usage' && <UsageChart usage={usage} systemConfig={systemConfig} />}

        {activeTab === 'activity' && (
          <ActivityLog
            activities={activities}
            filter={activityFilter}
            onFilterChange={setActivityFilter}
          />
        )}
      </main>

      <footer className="border-t border-slate-200/70 bg-white/60 py-4 px-4 text-center text-xs text-slate-500">
        CampusDrive · Cloud Hackathon 2026 (Problem 3) · Stateless PaaS · Cloud Object Storage ·{' '}
        {systemConfig.quotaMB} MB quota / {systemConfig.shareLinkExpiryMinutes}m share TTL /{' '}
        {systemConfig.maxVersionsKept} versions max
      </footer>

      {/* Modals */}
      <UploadModal
        isOpen={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={handleUploaded}
        systemConfig={systemConfig}
        existingFilenames={files.map((f) => f.filename)}
      />

      <FilePreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onAiUpdated={handleAiUpdated}
      />

      <VersionsModal
        file={versionsFile}
        maxVersionsKept={systemConfig.maxVersionsKept}
        onClose={() => setVersionsFile(null)}
        onRestored={handleRestored}
      />

      <ShareModal
        file={shareFile}
        expiryMinutes={systemConfig.shareLinkExpiryMinutes}
        onClose={() => setShareFile(null)}
        onShared={() => refreshAll(true)}
      />

      <InviteModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        user={user}
        tenant={tenant}
        onInviteRegenerated={(code) => {
          updateTenantInviteCode(code);
          notify('Invite code regenerated.', 'success');
          refreshAll(true);
        }}
      />
    </div>
  );
}

function ActionBtn({ icon: Icon, label, onClick }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
    >
      <Icon className="w-4 h-4" />
    </button>
  );
}
