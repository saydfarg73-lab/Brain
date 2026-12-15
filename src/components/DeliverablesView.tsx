import { useEffect, useState } from 'react';
import { Download, FileCode } from 'lucide-react';
import type { DeliverableFile } from '../types';

export function DeliverablesView({ files }: { files: DeliverableFile[] }) {
  const [selectedPath, setSelectedPath] = useState<string>(files[0]?.path || 'README.md');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedPath) return;
    setLoading(true);
    fetch(`/api/files/read?path=${encodeURIComponent(selectedPath)}`)
      .then((r) => r.json())
      .then((d) => setContent(d.content || d.error || ''))
      .catch(() => setContent('Error loading file'))
      .finally(() => setLoading(false));
  }, [selectedPath]);

  const activeFile = files.find((f) => f.path === selectedPath);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">مستكشف ملفات التسليم وبصمات SHA-256</h2>
          <p className="text-xs text-slate-600">
            يحتوي الأرشيف على {files.length} ملفًا مكتملًا وقابلًا للفحص، مع بصمات <span className="font-mono">SHA256SUMS.txt</span> المولدة آليًا.
          </p>
        </div>
        <a
          href="/api/package/download"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>تنزيل الحزمة الكاملة (ZIP)</span>
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 max-h-[680px] overflow-y-auto">
          <div className="text-xs font-semibold text-slate-500 px-2 pb-2 border-b border-slate-100">
            شجرة الملفات ({files.length})
          </div>
          <div className="divide-y divide-slate-100 mt-1">
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setSelectedPath(f.path)}
                className={`w-full text-left px-2.5 py-2 flex items-center justify-between gap-2 text-xs transition-colors rounded ${
                  selectedPath === f.path
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
                dir="ltr"
              >
                <span className="inline-flex items-center gap-1.5 truncate font-mono">
                  <FileCode className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{f.path}</span>
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                  {(f.size_bytes / 1024).toFixed(1)} KB
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2" dir="ltr">
            <span className="font-mono text-xs font-semibold text-slate-900">{selectedPath}</span>
            {activeFile && (
              <span className="font-mono text-[11px] text-slate-500 truncate max-w-md">
                SHA-256: {activeFile.sha256}
              </span>
            )}
          </div>
          <pre
            dir="ltr"
            className="p-5 text-xs font-mono text-slate-800 bg-white overflow-x-auto max-h-[620px] leading-relaxed whitespace-pre-wrap"
          >
            {loading ? 'Loading file...' : content}
          </pre>
        </div>
      </div>
    </div>
  );
}
