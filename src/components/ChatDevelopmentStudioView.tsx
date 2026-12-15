import { useEffect, useState, type KeyboardEvent } from 'react';
import {
  Send,
  Plus,
  Trash2,
  Check,
  Edit3,
  Database,
  Download,
  Cpu,
  ShieldCheck,
  SlidersHorizontal,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  ChatMemoryConflict,
  ChatMemoryRecord,
  ChatSessionFull,
  ChatSessionListItem,
  ChatStudioSummary,
  ChatTurn,
  LearningExportPayload,
  LiveBrainStatus,
} from '../types';

const DOMAIN_OPTIONS = [
  { value: 'general', label: 'عام متعدد المجالات' },
  { value: 'law', label: 'القانون (ATYA LEGAL MIND)' },
  { value: 'arabic_dialects', label: 'اللهجات العربية والتبديل اللغوي' },
  { value: 'engineering', label: 'الهندسة والرياضيات' },
  { value: 'economics', label: 'الاقتصاد والتمويل (NPV/IRR)' },
  { value: 'medicine', label: 'الطب (فرز أولي غير تشخيصي)' },
  { value: 'translation', label: 'الترجمة متعددة اللغات' },
];

const QUICK_SCENARIOS = [
  { label: 'قانون مصري · م163', text: 'اذكرلي نص المادة 163 من القانون المدني المصري' },
  { label: 'صياغة عقد بيع (بدون دولة)', text: 'أريد صياغة عقد بيع شقة سكنية وما هي البنود والضمانات اللازمة؟' },
  { label: 'دارجة + أمازيغية + FR + EN', text: 'واش كاين شي clause de résiliation في الدارجة و Tamazight ⵜⴰⵎⴰⵣⵉⵖⵜ or English review?' },
  { label: 'اقتصاد · NPV', text: 'احسب NPV لاستثمار مبدئي C0 = 1000 ومعدل خصم r = 10% وتدفقات [500, 500, 500]' },
  { label: 'هندسة · تناقض V/I/R', text: 'جهد 12 فولت وتيار 2 أمبير ومقاومة 10 أوم' },
  { label: 'طب · فرز طارئ', text: 'أشعر بـ ألم الصدر وضيق التنفس' },
  { label: 'كتابة للذاكرة (غير مؤكدة)', text: 'تذكر أن موعد الجلسة القادمة للموكل يوم 15 يناير' },
  { label: 'وضع الإنصات', text: 'أنا مضغوط جدًا النهاردة، اسمعني بس من غير حلول أو نصايح' },
];

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/x-ndjson;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function ChatDevelopmentStudioView() {
  const [sessions, setSessions] = useState<ChatSessionListItem[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSessionFull | null>(null);
  const [summary, setSummary] = useState<ChatStudioSummary | null>(null);
  const [memoryRecords, setMemoryRecords] = useState<ChatMemoryRecord[]>([]);
  const [memoryConflicts, setMemoryConflicts] = useState<ChatMemoryConflict[]>([]);
  const [learningExport, setLearningExport] = useState<LearningExportPayload | null>(null);

  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'trace' | 'memory' | 'learning'>('trace');

  // New session form
  const [newTitle, setNewTitle] = useState('');
  const [newDomain, setNewDomain] = useState('general');

  // Composer & Settings
  const [composerText, setComposerText] = useState('');
  const [llamaUrl, setLlamaUrl] = useState('');
  const [showEngineConfig, setShowEngineConfig] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Per-turn Correction (DPO) inline composer
  const [correctingTurnId, setCorrectingTurnId] = useState<string | null>(null);
  const [correctedText, setCorrectedText] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [correctionDomain, setCorrectionDomain] = useState('general');

  // Per-turn Memory Extractor / Direct Memory Adder & Editor
  const [memKey, setMemKey] = useState('');
  const [memValue, setMemValue] = useState('');
  const [memVerified, setMemVerified] = useState(false);
  const [memStatusMsg, setMemStatusMsg] = useState<string | null>(null);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editMemValue, setEditMemValue] = useState('');

  // Live Runtime Status Bar
  const [liveStatus, setLiveStatus] = useState<LiveBrainStatus | null>(null);

  async function refreshLiveStatus() {
    try {
      const data = await fetch('/api/brain/status').then((r) => r.json());
      setLiveStatus(data);
    } catch {
      // Ignore transient poll error
    }
  }

  async function refreshAll(preferredSessionId?: string) {
    const [sessRes, memRes] = await Promise.all([
      fetch('/api/chat/sessions').then((r) => r.json()),
      fetch('/api/chat/memory').then((r) => r.json()),
    ]);
    const list: ChatSessionListItem[] = sessRes.sessions || [];
    setSessions(list);
    setSummary(sessRes.summary || null);
    setMemoryRecords(memRes.records || []);
    setMemoryConflicts(memRes.conflicts || []);

    const targetId = preferredSessionId || activeSession?.id || list[0]?.id;
    if (targetId) {
      const detail = await fetch(`/api/chat/sessions/${encodeURIComponent(targetId)}`).then((r) =>
        r.ok ? r.json() : null
      );
      if (detail?.session) {
        setActiveSession(detail.session);
        const turns: ChatTurn[] = detail.session.turns || [];
        setSelectedTurnId(turns.length > 0 ? turns[turns.length - 1].id : null);
      }
    } else {
      const created = await fetch('/api/chat/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'جلسة تطوير العقل الرئيسية', focusDomain: 'general' }),
      }).then((r) => r.json());
      if (created?.session) {
        setActiveSession(created.session);
        setSessions((prev) => [
          {
            id: created.session.id,
            title: created.session.title,
            focus_domain: created.session.focus_domain,
            target_dialect: created.session.target_dialect,
            created_at: created.session.created_at,
            updated_at: created.session.updated_at,
            turns_count: 0,
            approved_count: 0,
            corrected_count: 0,
            last_preview: '',
          },
          ...prev,
        ]);
        if (created.summary) setSummary(created.summary);
      }
    }
  }

  async function refreshLearningExport() {
    const data = await fetch('/api/chat/learning/export').then((r) => r.json());
    setLearningExport(data);
  }

  useEffect(() => {
    refreshAll().catch((err) => setError(err?.message || 'تعذر تهيئة وحدة الشات'));
    refreshLearningExport().catch(() => {});
    refreshLiveStatus();
  }, []);

  async function handleCreateSession() {
    setError(null);
    const title = newTitle.trim() || `جلسة تطوير (${sessions.length + 1})`;
    const res = await fetch('/api/chat/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, focusDomain: newDomain }),
    });
    const data = await res.json();
    if (res.ok && data.session) {
      setNewTitle('');
      await refreshAll(data.session.id);
    }
  }

  async function handleSelectSession(id: string) {
    setError(null);
    setCorrectingTurnId(null);
    const res = await fetch(`/api/chat/sessions/${encodeURIComponent(id)}`);
    if (!res.ok) return;
    const data = await res.json();
    setActiveSession(data.session);
    setSummary(data.summary);
    setMemoryRecords(data.memory || []);
    setMemoryConflicts(data.conflicts || []);
    const turns: ChatTurn[] = data.session.turns || [];
    setSelectedTurnId(turns.length > 0 ? turns[turns.length - 1].id : null);
  }

  async function handleDeleteSession(id: string) {
    const res = await fetch(`/api/chat/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      if (activeSession?.id === id) setActiveSession(null);
      await refreshAll();
    }
  }

  async function handleSendMessage(overrideText?: string) {
    const msg = (overrideText ?? composerText).trim();
    if (!msg || !activeSession) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/chat/sessions/${encodeURIComponent(activeSession.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, llamaServerUrl: llamaUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل إرسال الرسالة');
      setActiveSession(data.session);
      setSummary(data.summary);
      setMemoryRecords(data.memory || []);
      setMemoryConflicts(data.conflicts || []);
      setSelectedTurnId(data.turn.id);
      if (!overrideText) setComposerText('');
      await refreshAll(data.session.id);
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ أثناء معالجة الدور');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  }

  async function handleApproveTurn(turn: ChatTurn) {
    if (!activeSession) return;
    const res = await fetch(
      `/api/chat/sessions/${encodeURIComponent(activeSession.id)}/turns/${encodeURIComponent(turn.id)}/feedback`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', domainOverride: turn.domain }),
      }
    );
    const data = await res.json();
    if (res.ok) {
      setActiveSession((prev) =>
        prev
          ? { ...prev, turns: prev.turns.map((t) => (t.id === turn.id ? data.turn : t)) }
          : prev
      );
      setSummary(data.summary);
      await refreshLearningExport();
    }
  }

  async function handleSubmitCorrection(turn: ChatTurn) {
    if (!activeSession || !correctedText.trim()) return;
    const res = await fetch(
      `/api/chat/sessions/${encodeURIComponent(activeSession.id)}/turns/${encodeURIComponent(turn.id)}/feedback`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'correct',
          correctedReply: correctedText,
          note: correctionNote,
          domainOverride: correctionDomain,
        }),
      }
    );
    const data = await res.json();
    if (res.ok) {
      setActiveSession((prev) =>
        prev
          ? { ...prev, turns: prev.turns.map((t) => (t.id === turn.id ? data.turn : t)) }
          : prev
      );
      setSummary(data.summary);
      setCorrectingTurnId(null);
      setCorrectedText('');
      setCorrectionNote('');
      await refreshLearningExport();
    }
  }

  async function handleSaveMemoryFact() {
    if (!memKey.trim() || !memValue.trim()) return;
    setMemStatusMsg(null);
    const res = await fetch('/api/chat/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: memKey,
        value: memValue,
        category: activeSession?.focus_domain || 'semantic',
        verified: memVerified,
        sessionId: activeSession?.id || null,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setMemoryRecords(data.records || []);
      setMemoryConflicts(data.conflicts || []);
      setSummary(data.summary);
      setMemKey('');
      setMemValue('');
      setMemStatusMsg(
        data.conflict
          ? `تم التحديث مع تسجيل تعارض مع القيمة السابقة (${data.conflict.previous_value}).`
          : `تم الحفظ (${data.record.verification_status}).`
      );
    }
  }

  async function handleVerifyMemoryRecord(memId: string) {
    const res = await fetch(`/api/chat/memory/${encodeURIComponent(memId)}/verify`, {
      method: 'POST',
    });
    const data = await res.json();
    if (res.ok) {
      setMemoryRecords(data.records || []);
      setMemoryConflicts(data.conflicts || []);
      setSummary(data.summary);
      refreshLiveStatus();
    }
  }

  async function handleEditMemoryRecord(memId: string) {
    if (!editMemValue.trim()) return;
    const res = await fetch(`/api/chat/memory/${encodeURIComponent(memId)}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: editMemValue }),
    });
    const data = await res.json();
    if (res.ok) {
      setMemoryRecords(data.records || []);
      setMemoryConflicts(data.conflicts || []);
      setSummary(data.summary);
      setEditingMemId(null);
      setEditMemValue('');
      setMemStatusMsg('تم تعديل سجل الذاكرة وتحديث سجل التعارضات والقرص.');
      refreshLiveStatus();
    }
  }

  async function handleRollbackLearningRecord(recordId: string) {
    const res = await fetch(`/api/chat/learning/${encodeURIComponent(recordId)}/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'developer_studio_rollback' }),
    });
    const data = await res.json();
    if (res.ok) {
      setSummary(data.summary);
      await refreshLearningExport();
      if (activeSession?.id) await refreshAll(activeSession.id);
      refreshLiveStatus();
    }
  }

  const inspectedTurn =
    activeSession?.turns.find((t) => t.id === selectedTurnId) ||
    (activeSession && activeSession.turns.length > 0
      ? activeSession.turns[activeSession.turns.length - 1]
      : null);

  return (
    <div className="space-y-4">
      {/* Live Runtime & OS Memory Status Bar (/api/brain/status) */}
      <section className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900">حالة العقل الحية:</span>
            <span
              className={`font-mono font-bold ${
                liveStatus?.runtime.reachable ? 'text-emerald-700' : 'text-amber-700'
              }`}
              dir="ltr"
            >
              {liveStatus ? `${liveStatus.runtime.connection_status} (${liveStatus.runtime.generation_mode_default})` : 'LOADING...'}
            </span>
          </div>
          {liveStatus?.runtime.model_name && (
            <div className="font-mono text-slate-700" dir="ltr">
              Model: {liveStatus.runtime.model_name} · n_ctx={liveStatus.runtime.n_ctx}
            </div>
          )}
          {liveStatus?.resources && (
            <div className="font-mono text-slate-600" dir="ltr">
              llama RSS: {liveStatus.resources.llama_server_rss_mb ?? 'N/A'} MB · Node RSS: {liveStatus.resources.node_rss_mb} MB · OS Avail: {liveStatus.resources.os_available_ram_mb} MB
            </div>
          )}
          <div className="font-mono text-amber-800" dir="ltr">
            GPU LoRA Training: {liveStatus?.learning_pipeline.phases?.phase_3_external_gpu_training.status || 'NOT_EXECUTED'}
          </div>
        </div>
        <button
          type="button"
          onClick={refreshLiveStatus}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>تحديث الحالة</span>
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Right Column: Sessions & Studio Counters */}
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">جلسات تطوير العقل</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {sessions.length} جلسات
            </span>
          </div>

          <div className="space-y-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="عنوان جلسة جديدة (اختياري)"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
            <div className="flex gap-2">
              <select
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
              >
                {DOMAIN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCreateSession}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>جديدة</span>
              </button>
            </div>
          </div>
        </div>

        {/* Sessions List */}
        <div className="border-t border-slate-200 pt-3 space-y-1.5 max-h-[340px] overflow-y-auto">
          {sessions.map((s) => {
            const isActive = activeSession?.id === s.id;
            return (
              <div
                key={s.id}
                className={`group flex items-start justify-between gap-2 p-2.5 rounded-lg border transition-colors ${
                  isActive
                    ? 'bg-slate-100 border-slate-300'
                    : 'bg-white border-transparent hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectSession(s.id)}
                  className="flex-1 text-right min-w-0 cursor-pointer"
                >
                  <div className="text-xs font-semibold text-slate-900 truncate">{s.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 font-mono tabular-nums">
                    <span>{s.turns_count} أدوار</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{s.focus_domain}</span>
                    {s.corrected_count > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700">{s.corrected_count} DPO</span>
                      </>
                    )}
                  </div>
                </button>
                {sessions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteSession(s.id)}
                    aria-label="حذف الجلسة"
                    className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Studio Metrics Summary */}
        {summary && (
          <div className="border-t border-slate-200 pt-4 space-y-2 text-xs">
            <div className="font-semibold text-slate-800">حصيلة التطوير المسجلة</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-slate-500">أزواج DPO</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                  {summary.learning_status.dpo_pairs_queued}
                </div>
              </div>
              <div>
                <div className="text-slate-500">عينات SFT</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                  {summary.learning_status.sft_candidates_queued}
                </div>
              </div>
              <div>
                <div className="text-slate-500">ذاكرة نشطة</div>
                <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                  {summary.memory_active_count}
                </div>
              </div>
              <div>
                <div className="text-slate-500">تعارضات مرصودة</div>
                <div className="text-base font-bold font-mono tabular-nums text-amber-700">
                  {summary.memory_conflicts_count}
                </div>
              </div>
            </div>
            <div className="pt-1 text-[11px] text-slate-500 leading-relaxed">
              تُحفظ التصحيحات والبيانات للتدريب الخارجي على GPU؛ أوزان GGUF الأساسية ثابتة ولا تتعدل تلقائيًا.
            </div>
          </div>
        )}
      </aside>

      {/* Center Column: Complete Interactive Chat & Feedback Stream */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[680px]">
        {/* Chat Session Top Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900 truncate">
              {activeSession?.title || 'استوديو محاورة وتطوير العقل'}
            </h1>
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span>المجال: {activeSession?.focus_domain || 'general'}</span>
              <span aria-hidden="true">·</span>
              <span>{llamaUrl.trim() ? 'محرك محلي: llama-server' : 'التحليل الحتمي + محرك المحاورة'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowEngineConfig((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>محرك llama.cpp</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInspectorTab('learning');
                refreshLearningExport();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>بيانات التدريب</span>
            </button>
          </div>
        </div>

        {showEngineConfig && (
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              رابط خادم llama-server المحلي (اختياري لربط أوزان GGUF الحقيقية)
            </label>
            <input
              type="text"
              value={llamaUrl}
              onChange={(e) => setLlamaUrl(e.target.value)}
              placeholder="http://127.0.0.1:8089"
              dir="ltr"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
            />
          </div>
        )}

        {/* Conversation Turns Feed */}
        <div className="flex-1 p-5 space-y-5 overflow-y-auto max-h-[520px]">
          {(!activeSession || activeSession.turns.length === 0) && (
            <div className="py-10 text-center space-y-3 max-w-md mx-auto">
              <div className="text-sm font-semibold text-slate-900">
                ابدأ حوارًا لتطوير واختبار قدرات العقل
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                أرسل سؤالًا بأي لهجة عربية أو لغة عالمية، ثم راجع مراحل الاستدلال الخمس، أو صحح أي إجابة لبناء أزواج DPO وبيانات SFT، أو وثّق الحقائق في الذاكرة طويلة الأمد.
              </p>
            </div>
          )}

          {activeSession?.turns.map((turn) => {
            const isSelected = inspectedTurn?.id === turn.id;
            const stage5 = turn.brain_trace?.layers?.reasoning_engine?.post_generation_audit;
            return (
              <div key={turn.id} className="space-y-3 pb-5 border-b border-slate-100 last:border-b-0">
                {/* User Message */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">المستخدم · دور #{turn.turn_index}</span>
                    <span className="font-mono tabular-nums" dir="ltr">
                      {turn.detected_dialect} · {turn.intent}
                    </span>
                  </div>
                  <div className="text-sm text-slate-900 leading-relaxed">{turn.user_message}</div>
                </div>

                {/* Assistant Reply & Developer Actions */}
                <div
                  className={`p-4 rounded-lg border space-y-3 transition-colors ${
                    isSelected ? 'bg-white border-blue-800/40' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-800">العقل الاصطناعي</span>
                      <span
                        className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                          turn.used_live_llm
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                        dir="ltr"
                      >
                        {turn.generation_mode || (turn.used_live_llm ? 'LIVE_LLM_GENERATION' : 'OFFLINE_DETERMINISTIC_FALLBACK')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{turn.variety_name_ar}</span>
                      <span aria-hidden="true">·</span>
                      <span>{turn.domain_label}</span>
                    </div>
                    <div className="font-mono tabular-nums" dir="ltr">
                      {turn.used_live_llm
                        ? `TTFT:${turn.ttft_ms ?? '-'}ms · ${turn.tokens_per_second ?? '-'} tok/s · LLM:${turn.llm_generation_ms ?? 0}ms`
                        : `Rules:${turn.deterministic_pipeline_ms ?? turn.latency_ms}ms`}{' '}
                      · {stage5 ? `Audit:${stage5.outcome_status || (stage5.audit_passed ? 'PASS' : 'FAIL')}` : 'Audit:N/A'}
                    </div>
                  </div>

                  {turn.used_live_llm && (
                    <div className="text-[11px] font-mono text-slate-500 flex flex-wrap gap-3" dir="ltr">
                      <span>Model: {turn.model_name || 'Qwen3-1.7B-Q4_K_M.gguf'}</span>
                      <span>ReqID: {turn.request_id}</span>
                      <span>Rules Overhead: {turn.deterministic_pipeline_ms ?? 0} ms</span>
                    </div>
                  )}

                  <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {turn.assistant_reply}
                  </div>

                  {turn.feedback && (
                    <div className="pt-2 border-t border-slate-100 text-xs text-emerald-700 space-y-1">
                      <div className="font-semibold">
                        {turn.feedback.status === 'approved'
                          ? `تم الاعتماد كعينة SFT (${turn.feedback.record_id || turn.feedback.learning_id})`
                          : turn.feedback.status === 'rolled_back'
                          ? `تم التراجع الآمن ROLLED_BACK (${turn.feedback.record_id || turn.feedback.learning_id})`
                          : `تم تسجيل التصحيح كزوج DPO (${turn.feedback.record_id || turn.feedback.learning_id})`}
                      </div>
                      {turn.feedback.corrected_reply && (
                        <div className="text-slate-700 bg-slate-50 p-2.5 rounded border border-slate-200">
                          الإجابة المعتمدة: {turn.feedback.corrected_reply}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Interactive Turn Developer Toolbar */}
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleApproveTurn(turn)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>اعتماد (SFT)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCorrectingTurnId(correctingTurnId === turn.id ? null : turn.id);
                        setCorrectedText(turn.feedback?.corrected_reply || turn.assistant_reply);
                        setCorrectionDomain(turn.domain || 'general');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تصحيح (DPO)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMemKey(turn.user_message.slice(0, 40));
                        setMemValue(turn.assistant_reply.slice(0, 140));
                        setMemVerified(false);
                        setInspectorTab('memory');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>للذاكرة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTurnId(turn.id);
                        setInspectorTab('trace');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer mr-auto"
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      <span>فحص الطبقات</span>
                    </button>
                  </div>

                  {/* Inline DPO Correction Composer */}
                  {correctingTurnId === turn.id && (
                    <div className="pt-3 border-t border-slate-200 space-y-2.5">
                      <div className="text-xs font-semibold text-slate-900">
                        صياغة الإجابة المثالية البديلة لتدريب DPO
                      </div>
                      <textarea
                        rows={3}
                        value={correctedText}
                        onChange={(e) => setCorrectedText(e.target.value)}
                        placeholder="اكتب الإجابة المصححة الدقيقة باللهجة أو الصياغة القانونية المطلوبة..."
                        className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={correctionDomain}
                          onChange={(e) => setCorrectionDomain(e.target.value)}
                          className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          {DOMAIN_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={correctionNote}
                          onChange={(e) => setCorrectionNote(e.target.value)}
                          placeholder="ملاحظة هندسية (اختياري)"
                          className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleSubmitCorrection(turn)}
                          className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          حفظ زوج DPO
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Composer + Quick Development Prompts */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3 rounded-b-xl">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_SCENARIOS.map((sc) => (
              <button
                key={sc.label}
                type="button"
                onClick={() => handleSendMessage(sc.text)}
                disabled={sending}
                className="px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                {sc.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex gap-2 items-end">
            <textarea
              rows={2}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="اكتب رسالتك لاختبار الفهم أو الاستدلال أو الذاكرة أو اللهجات (Enter للإرسال)..."
              className="flex-1 p-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800 resize-none"
            />
            <button
              type="button"
              onClick={() => handleSendMessage()}
              disabled={sending || !composerText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'جارٍ...' : 'إرسال'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Left Column: 10-Layer Trace, Memory Verification & DPO Dataset Studio */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setInspectorTab('trace')}
            className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              inspectorTab === 'trace' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تفكيك التوليد
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('memory')}
            className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              inspectorTab === 'memory' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            الذاكرة ({memoryRecords.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setInspectorTab('learning');
              refreshLearningExport();
            }}
            className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              inspectorTab === 'learning' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            التدريب وDPO
          </button>
        </div>

        {/* Tab 1: Reasoning, Dialects, KB & Context Budget Trace */}
        {inspectorTab === 'trace' && (
          <div className="space-y-3.5 text-xs">
            {!inspectedTurn ? (
              <p className="text-slate-500 py-8 text-center">
                أرسل رسالة في الشات لعرض مسار الطبقات العشر ومراحل الاستدلال الخمس هنا.
              </p>
            ) : (
              <>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="font-semibold text-slate-900">
                    محرك المحاورة واللهجات (دور #{inspectedTurn.turn_index})
                  </div>
                  <div className="text-slate-700">
                    اللهجة:{' '}
                    <span className="font-mono">
                      {inspectedTurn.brain_trace.layers.natural_dialogue_engine?.dialect_analysis.primary_code ||
                        inspectedTurn.detected_dialect}
                    </span>
                    {inspectedTurn.brain_trace.layers.natural_dialogue_engine?.dialect_analysis.code_switching &&
                      ' · Code-Switching'}
                  </div>
                  <div className="text-slate-600">
                    المقصد: <span className="font-mono">{inspectedTurn.intent}</span> · الوضع:{' '}
                    <span className="font-mono">
                      {inspectedTurn.brain_trace.layers.natural_dialogue_engine?.listening_mode
                        ? 'Listening Mode'
                        : 'Standard'}
                    </span>
                  </div>
                  <div className="text-slate-600 font-mono" dir="ltr">
                    Slots:{' '}
                    {JSON.stringify(
                      inspectedTurn.brain_trace.layers.natural_dialogue_engine?.context_snapshot.resolved_slots || {}
                    )}
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">الاستدلال التنفيذي (5 مراحل)</span>
                    <span className="font-mono text-[11px] text-slate-500" dir="ltr">
                      [
                      {inspectedTurn.brain_trace.layers.reasoning_engine.execution_order?.join('→') || '1→2→3→4→5'}
                      ]
                    </span>
                  </div>

                  {inspectedTurn.brain_trace.layers.reasoning_engine.deterministic_math.detected && (
                    <div
                      className={`font-mono ${
                        inspectedTurn.brain_trace.layers.reasoning_engine.deterministic_math.verified === false
                          ? 'text-red-700'
                          : 'text-emerald-700'
                      }`}
                      dir="ltr"
                    >
                      {inspectedTurn.brain_trace.layers.reasoning_engine.deterministic_math.verified === false
                        ? `Math Rejected (${inspectedTurn.brain_trace.layers.reasoning_engine.deterministic_math.error})`
                        : `Math Verified: ${inspectedTurn.brain_trace.layers.reasoning_engine.deterministic_math.expression} = ${JSON.stringify(
                            inspectedTurn.brain_trace.layers.reasoning_engine.deterministic_math.result
                          )}`}
                    </div>
                  )}

                  {inspectedTurn.brain_trace.layers.reasoning_engine.domain_verifier && (
                    <div className="text-slate-700">
                      تحقق التخصص:{' '}
                      <span
                        className={`font-mono font-semibold ${
                          inspectedTurn.brain_trace.layers.reasoning_engine.domain_verifier.verified
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                        dir="ltr"
                      >
                        verified={String(inspectedTurn.brain_trace.layers.reasoning_engine.domain_verifier.verified)}
                        {inspectedTurn.brain_trace.layers.reasoning_engine.domain_verifier.error
                          ? ` (${inspectedTurn.brain_trace.layers.reasoning_engine.domain_verifier.error})`
                          : ''}
                      </span>
                    </div>
                  )}

                  <ul className="space-y-1.5 text-slate-600 pt-1">
                    {inspectedTurn.brain_trace.layers.reasoning_engine.steps.map((s) => (
                      <li key={s.step} className="leading-snug">
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            s.status === 'PASS'
                              ? 'text-emerald-700'
                              : s.status === 'FAIL' || s.status === 'BLOCKED'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          [{s.status || 'PASS'} · {s.duration_ms ?? 0}ms]
                        </span>{' '}
                        {s.step}. {s.action}
                      </li>
                    ))}
                  </ul>

                  {inspectedTurn.brain_trace.layers.reasoning_engine.post_generation_audit && (
                    <div className="pt-2 border-t border-slate-200 font-mono text-[10px] text-slate-600 space-y-1 break-all" dir="ltr">
                      <div>
                        Stage 5: passed=
                        {String(inspectedTurn.brain_trace.layers.reasoning_engine.post_generation_audit.audit_passed)}{' '}
                        · shaVerified=
                        {String(
                          inspectedTurn.brain_trace.layers.reasoning_engine.post_generation_audit.sha256_verification?.verified ??
                            true
                        )}
                      </div>
                      <div>
                        input_sha256:{' '}
                        {inspectedTurn.brain_trace.layers.reasoning_engine.post_generation_audit.input_sha256 ||
                          inspectedTurn.brain_trace.layers.reasoning_engine.post_generation_audit.final_sha256_prefix}
                      </div>
                      <div>
                        output_sha256:{' '}
                        {inspectedTurn.brain_trace.layers.reasoning_engine.post_generation_audit.output_sha256 ||
                          inspectedTurn.brain_trace.layers.reasoning_engine.post_generation_audit.final_sha256_prefix}
                      </div>
                    </div>
                  )}
                </div>

                {inspectedTurn.brain_trace.layers.knowledge_retrieval.hits_count > 0 && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <div className="font-semibold text-slate-900">
                      مصادر قاعدة المعرفة ({inspectedTurn.brain_trace.layers.knowledge_retrieval.hits_count})
                    </div>
                    {inspectedTurn.brain_trace.layers.knowledge_retrieval.hits.map((h) => (
                      <div key={h.id} className="text-[11px] text-slate-700">
                        <div className="font-mono text-slate-900" dir="ltr">
                          {h.id} · {h.record_type || 'RECORD'} · {h.integrity_status || 'UNCHECKED'}
                        </div>
                        <div className="text-slate-600">{h.title}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 font-mono text-[10px] text-slate-600" dir="ltr">
                  <div className="font-semibold text-slate-900">Inference Engine & Timings</div>
                  <div>
                    Mode: {inspectedTurn.brain_trace.layers.inference_engine.generation_mode || inspectedTurn.brain_trace.layers.inference_engine.status}
                  </div>
                  <div>
                    Model: {inspectedTurn.brain_trace.layers.inference_engine.model_name || 'N/A'} · Engine: {inspectedTurn.brain_trace.layers.inference_engine.engine_path || 'N/A'}
                  </div>
                  <div>
                    ReqID: {inspectedTurn.brain_trace.layers.inference_engine.request_id || 'N/A'} · TTFT: {inspectedTurn.brain_trace.layers.inference_engine.ttft_ms ?? 'N/A'} ms · {inspectedTurn.brain_trace.layers.inference_engine.tokens_per_second ?? 'N/A'} tok/s
                  </div>
                  <div>
                    LLM Time: {inspectedTurn.brain_trace.metrics.llm_generation_ms ?? 0} ms · Deterministic Rules: {inspectedTurn.brain_trace.metrics.deterministic_pipeline_ms ?? 0} ms
                  </div>
                  <div>
                    Tokens: {inspectedTurn.brain_trace.layers.inference_engine.context_budget.total_input_tokens} /{' '}
                    {inspectedTurn.brain_trace.layers.inference_engine.context_budget.max_context_tokens} · TruthGate:{' '}
                    {String(inspectedTurn.brain_trace.layers.safety_truthfulness.passed_truth_gate)}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 2: Long-Term Memory Verification & Conflict Log */}
        {inspectorTab === 'memory' && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
              <div className="font-semibold text-slate-900">إضافة أو اختبار حقيقة في الذاكرة</div>
              <input
                type="text"
                value={memKey}
                onChange={(e) => setMemKey(e.target.value)}
                placeholder="مفتاح المعلومة (مثال: حالة العقد)"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900"
              />
              <input
                type="text"
                value={memValue}
                onChange={(e) => setMemValue(e.target.value)}
                placeholder="القيمة (مثال: منتهي / ساري)"
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={memVerified}
                    onChange={(e) => setMemVerified(e.target.checked)}
                  />
                  <span>موثقة مباشرة (verified)</span>
                </label>
                <button
                  type="button"
                  onClick={handleSaveMemoryFact}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  حفظ الحقيقة
                </button>
              </div>
              {memStatusMsg && <div className="text-emerald-700 font-medium">{memStatusMsg}</div>}
            </div>

            <div className="space-y-2 max-h-[280px] overflow-y-auto">
              <div className="font-semibold text-slate-900">السجلات النشطة ({memoryRecords.length})</div>
              {memoryRecords.length === 0 ? (
                <p className="text-slate-500">لا توجد سجلات ذاكرة نشطة بعد.</p>
              ) : (
                memoryRecords.map((rec) => (
                  <div key={rec.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900">{rec.key}</span>
                      <span
                        className={`font-mono text-[10px] shrink-0 ${
                          rec.verified ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'
                        }`}
                      >
                        {rec.verification_status}
                      </span>
                    </div>
                    <div className="text-slate-700">{rec.value}</div>
                    <div className="font-mono text-[10px] text-slate-500" dir="ltr">
                      confidence={rec.confidence ?? 0.5} · conflict={rec.conflict_status || 'NONE'}
                    </div>
                    {editingMemId === rec.id ? (
                      <div className="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          value={editMemValue}
                          onChange={(e) => setEditMemValue(e.target.value)}
                          className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => handleEditMemoryRecord(rec.id)}
                          className="px-2 py-1 text-[11px] bg-blue-800 text-white rounded cursor-pointer"
                        >
                          حفظ
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {!rec.verified && (
                          <button
                            type="button"
                            onClick={() => handleVerifyMemoryRecord(rec.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-800 bg-white hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>توثيق</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMemId(rec.id);
                            setEditMemValue(rec.value);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>تعديل</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {memoryConflicts.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-200 pt-3">
                <div className="font-semibold text-amber-800">سجل التعارضات ({memoryConflicts.length})</div>
                {memoryConflicts.map((c) => (
                  <div key={c.conflict_id} className="p-2 bg-amber-50/60 border border-amber-200 rounded text-[11px] text-slate-700">
                    <div>
                      <span className="font-semibold">{c.key}:</span> استُبدلت ({c.previous_value}) ← ({c.new_value})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: DPO & SFT Training Queue, Phases, Rollback & Export */}
        {inspectorTab === 'learning' && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="font-semibold text-slate-900">مراحل التعلم المفصولة وحفظ JSONL</div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]" dir="ltr">
                <div>P1 Collection: {learningExport?.learning_status?.phases?.phase_1_collection.status || 'EXECUTED'}</div>
                <div>P2 Dedup: {learningExport?.learning_status?.phases?.phase_2_curation_and_dedup.status || 'EXECUTED'}</div>
                <div className="text-amber-800 font-bold">P3 GPU Train: {learningExport?.learning_status?.phases?.phase_3_external_gpu_training.status || 'NOT_EXECUTED'}</div>
                <div>P4 Export: {learningExport?.learning_status?.phases?.phase_4_export.status || 'READY'}</div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={!learningExport || learningExport.sft_candidates_count === 0}
                  onClick={() => learningExport && downloadTextFile('alhelbawey_chat_sft.jsonl', learningExport.sft_jsonl)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تصدير SFT ({learningExport?.sft_candidates_count ?? 0})</span>
                </button>
                <button
                  type="button"
                  disabled={!learningExport || learningExport.dpo_pairs_count === 0}
                  onClick={() => learningExport && downloadTextFile('alhelbawey_chat_dpo.jsonl', learningExport.dpo_jsonl)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تصدير DPO ({learningExport?.dpo_pairs_count ?? 0})</span>
                </button>
              </div>
            </div>

            {learningExport && (
              <div className="space-y-2 max-h-[340px] overflow-y-auto">
                <div className="font-semibold text-slate-900">
                  سجلات التعلم المسجلة ({learningExport.all_entries?.length ?? learningExport.dpo_pairs_count} · متراجع: {learningExport.rolled_back_count ?? 0})
                </div>
                {(learningExport.all_entries || []).length === 0 ? (
                  <p className="text-slate-500">
                    اضغط &laquo;اعتماد (SFT)&raquo; أو &laquo;تصحيح (DPO)&raquo; تحت أي رد لتوليد سجل تدريب هنا.
                  </p>
                ) : (
                  (learningExport.all_entries || []).map((p) => (
                    <div key={p.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-slate-500" dir="ltr">{p.record_id || p.id}</span>
                        <span className={`font-mono text-[10px] font-bold ${p.status === 'ROLLED_BACK' ? 'text-amber-800' : 'text-emerald-700'}`}>
                          {p.status}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900">{p.prompt.slice(0, 100)}</div>
                      {p.rejected && <div className="text-red-700">مرفوض: {p.rejected.slice(0, 90)}</div>}
                      <div className="text-emerald-700">معتمد: {p.chosen.slice(0, 90)}</div>
                      {p.status !== 'ROLLED_BACK' && (
                        <button
                          type="button"
                          onClick={() => handleRollbackLearningRecord(p.record_id || p.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-amber-800 bg-white hover:bg-amber-50 border border-amber-200 rounded cursor-pointer mt-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>تراجع آمن (Rollback)</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
    </div>
  );
}
