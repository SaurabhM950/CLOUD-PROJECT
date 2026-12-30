import { useRef, useState } from 'react';
import { Upload, X, FileUp, AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { formatBytes } from '../utils/format.js';

export function UploadModal({ isOpen, onClose, onUploaded, systemConfig, existingFilenames = [] }) {
  const [selectedFile, setSelectedFile] = useState(null);
  const [note, setNote] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  if (!isOpen) return null;

  const isExistingVersion =
    selectedFile &&
    existingFilenames.some((name) => name.toLowerCase() === selectedFile.name.toLowerCase());

  const allowedExtLabel = systemConfig.allowedTypes.join(', ');

  function resetAndClose() {
    if (uploading) return;
    setSelectedFile(null);
    setNote('');
    setError('');
    setDragActive(false);
    onClose();
  }

  function pickFile(file) {
    setError('');
    if (!file) return;
    setSelectedFile(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a file to upload.');
      return;
    }

    setUploading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (note.trim()) formData.append('note', note.trim());

      const res = await apiRequest('/api/files', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      onUploaded(res);
      setSelectedFile(null);
      setNote('');
      onClose();
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FileUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">Upload to Cloud Vault</h3>
              <p className="text-xs text-slate-500">Stored directly in cloud object storage</p>
            </div>
          </div>
          <button
            onClick={resetAndClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              pickFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
            className={`rounded-xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
              dragActive
                ? 'border-indigo-500 bg-indigo-50/70'
                : selectedFile
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-300 hover:border-indigo-400 hover:bg-slate-50'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
            {selectedFile ? (
              <div className="space-y-1.5">
                <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
                <div className="font-semibold text-slate-900 text-sm break-all">{selectedFile.name}</div>
                <div className="text-xs text-slate-500">
                  {formatBytes(selectedFile.size)} ({selectedFile.size.toLocaleString()} bytes) · Click to change
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <Upload className="w-9 h-9 text-slate-400 mx-auto" />
                <div className="text-sm font-medium text-slate-700">
                  Drag & drop a file here, or <span className="text-indigo-600">browse</span>
                </div>
                <div className="text-xs text-slate-500">
                  Allowed: <strong>{allowedExtLabel}</strong> · Tenant quota: <strong>{systemConfig.quotaMB} MB</strong>
                </div>
              </div>
            )}
          </div>

          {isExistingVersion && (
            <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                A file named <strong>{selectedFile.name}</strong> already exists in your workspace. Uploading will
                create a <strong>new version</strong> (latest {systemConfig.maxVersionsKept} versions are kept; older
                ones are deleted automatically).
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Version note (optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={140}
              placeholder="e.g., Updated budget figures for TechFest"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-xs text-red-800 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={resetAndClose}
              disabled={uploading}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {uploading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Upload File
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
