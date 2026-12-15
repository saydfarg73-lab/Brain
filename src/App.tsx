import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { AcceptanceReport, ActiveTab, OverviewPayload, V2VerificationReport } from './types';
import { EngineeringSpecView } from './components/EngineeringSpecView';
import { ChatDevelopmentStudioView } from './components/ChatDevelopmentStudioView';
import { TrainingWeightsView } from './components/TrainingWeightsView';
import { AcceptanceTestsView } from './components/AcceptanceTestsView';
import { DeliverablesView } from './components/DeliverablesView';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'brain', label: 'شات تطوير العقل' },
  { id: 'tests', label: 'اختبارات القبول' },
  { id: 'spec', label: 'الوثيقة الهندسية' },
  { id: 'training', label: 'الأوزان والتدريب' },
  { id: 'deliverables', label: 'ملفات الحزمة' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('brain');
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/overview')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setOverview)
      .catch((err) => setError(err?.message || 'Failed to load workspace data'));
  }, []);

  function handleAllReportsUpdated(payload: {
    v2VerificationResults?: V2VerificationReport | null;
    disciplineResults?: OverviewPayload['disciplineResults'];
    report: AcceptanceReport;
    languageDialectMatrix: OverviewPayload['languageDialectMatrix'];
    naturalDialogueResults: OverviewPayload['naturalDialogueResults'];
  }) {
    setOverview((prev) =>
      prev
        ? {
            ...prev,
            v2VerificationResults: payload.v2VerificationResults ?? prev.v2VerificationResults,
            disciplineResults: payload.disciplineResults ?? prev.disciplineResults,
            testResults: payload.report,
            languageDialectMatrix: payload.languageDialectMatrix,
            naturalDialogueResults: payload.naturalDialogueResults,
          }
        : prev
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-[1440px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('spec')}
            className="text-base md:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-right cursor-pointer"
          >
            Alhelbawey Polymath Brain
          </button>

          {/* Zone 2: 5 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'text-blue-800 border-blue-800'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <a
              href="/api/package/download"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تنزيل حزمة ZIP</span>
            </a>
          </div>
        </div>

        {/* Mobile Nav Row */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
                activeTab === item.id ? 'text-blue-800 font-semibold' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-8">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
            تعذر تحميل بيانات المنظومة: {error}
          </div>
        )}

        {!overview && !error && (
          <div className="space-y-4">
            <div className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
            <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        )}

        {overview && activeTab === 'spec' && <EngineeringSpecView overview={overview} />}
        {overview && activeTab === 'brain' && <ChatDevelopmentStudioView />}
        {overview && activeTab === 'training' && <TrainingWeightsView overview={overview} />}
        {overview && activeTab === 'tests' && (
          <AcceptanceTestsView
            initialV2Report={overview.v2VerificationResults}
            initialDisciplineResults={overview.disciplineResults ?? null}
            initialDefectsRegister={overview.defectsRegister}
            initialReport={overview.testResults}
            initialMatrix={overview.languageDialectMatrix}
            initialNaturalDialogue={overview.naturalDialogueResults}
            onAllUpdated={handleAllReportsUpdated}
          />
        )}
        {overview && activeTab === 'deliverables' && <DeliverablesView files={overview.files} />}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-6 text-xs text-slate-500">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>ALHELBAWEY AI SOFTWARE FACTORY – ATYA LEGAL MIND</span>
          <span>Android 11 ARM64 · Termux · Node.js · llama.cpp · Apache-2.0 / MIT</span>
        </div>
      </footer>
    </div>
  );
}
