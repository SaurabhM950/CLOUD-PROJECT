import { useState } from 'react';
import { X, Download, Sparkles, Tag, RefreshCw, FileText } from 'lucide-react';
import { apiRequest, buildAuthenticatedFileUrl } from '../api/client.js';
import { formatBytes } from '../utils/format.js';

export function FilePreviewModal({ file, onClose, onAiUpdated }) {
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState('');

  if (!file) return null;

  const isPdf = file.extension === 'pdf';
  const isImage = ['png', 'jpg', 'jpeg'].includes(file.extension);
  const previewUrl = buildAuthenticatedFileUrl(file.id, { preview: true });
  const downloadUrl = buildAuthenticatedFileUrl(file.id);

  async function handleGenerateAi() {
    setGeneratingAi(true);
    setAiError('');
    try {
      const data = await apiRequest(`/api/files/${file.id}/ai-summary`, { method: 'POST' });
      onAiUpdated(file.id, data);
    } catch (err) {
      setAiError(err.message || 'Failed to generate AI summary.');
    } finally {
      setGeneratingAi(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 truncate">{file.filename}</h3>
            <p className="text-xs text-slate-500">
              {file.extension.toUpperCase()} · {formatBytes(file.sizeBytes)} · v{file.currentVersionNumber}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
              aria-label="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          <div className="flex-1 bg-slate-900/95 flex items-center justify-center overflow-auto min-h-[360px] p-2">
            {isPdf ? (
              <iframe
                src={previewUrl}
                title={file.filename}
                className="w-full h-full min-h-[520px] rounded-lg bg-white"
              />
            ) : isImage ? (
              <img
                src={previewUrl}
                alt={file.filename}
                className="max-w-full max-h-[72vh] object-contain rounded-lg shadow-lg"
              />
            ) : (
              <div className="text-center text-slate-300 p-8">
                <FileText className="w-12 h-12 mx-auto mb-3 text-slate-500" />
                <p className="text-sm font-medium">Inline preview is available for PDFs and images.</p>
                <a
                  href={downloadUrl}
                  className="inline-flex items-center gap-1.5 mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="w-4 h-4" />
                  Download {file.extension.toUpperCase()}
                </a>
              </div>
            )}
          </div>

          {isPdf && (
            <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-slate-200 bg-white p-5 overflow-y-auto space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  AI Summary & Tags
                </div>
                <button
                  onClick={handleGenerateAi}
                  disabled={generatingAi}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${generatingAi ? 'animate-spin' : ''}`} />
                  {file.aiSummary ? 'Refresh' : 'Generate'}
                </button>
              </div>

              {file.aiSource && (
                <div className="inline-flex items-center rounded-full bg-indigo-50 border border-indigo-200/70 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                  Source: {file.aiSource === 'huggingface' ? 'Hugging Face API' : 'Local Extractive NLP'}
                </div>
              )}

              {file.aiSummary ? (
                <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 border border-slate-200/70 rounded-xl p-3.5">
                  {file.aiSummary}
                </p>
              ) : (
                <p className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl p-3.5">
                  No summary generated yet. Click <strong>Generate</strong> to extract key sentences and automatic tags.
                </p>
              )}

              {file.aiTags?.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
                    <Tag className="w-3.5 h-3.5" />
                    Auto-generated tags
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {file.aiTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {aiError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                  {aiError}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                <div><strong>SHA-256:</strong></div>
                <div className="font-mono break-all text-slate-600">{file.sha256Hash}</div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
