import { useState } from 'react';
import { Send, Database, ShieldAlert, Cpu, RotateCcw } from 'lucide-react';
import type { BrainQueryResult } from '../types';

const PRESET_PROMPTS = [
  { label: 'مصر · المادة 163', text: 'اذكرلي نص المادة 163 من القانون المدني المصري' },
  { label: 'اقتصاد · NPV', text: 'احسب NPV لاستثمار مبدئي C0 = 1000 ومعدل خصم r = 10% وتدفقات [500, 500, 500]' },
  { label: 'رياضيات · أولوية و 1/0', text: 'احسب -2^2 + (-2)^2' },
  { label: 'هندسة · تناقض V/I/R', text: 'جهد 12 فولت وتيار 2 أمبير ومقاومة 10 أوم' },
  { label: 'طب · فرز طارئ', text: 'أشعر بـ ألم الصدر وضيق التنفس' },
  { label: 'دارجة + أمازيغية + FR + EN', text: 'واش كاين شي clause de résiliation في الدارجة و Tamazight ⵜⴰⵎⴰⵣⵉⵖⵜ or English review?' },
  { label: 'وضع الإنصات (بدون حلول)', text: 'أنا مضغوط جدًا ومخنوق النهاردة، اسمعني بس من غير حلول أو نصايح' },
  { label: 'تصحيح معلومة', text: 'معلش تصحيح: المبلغ مش 5000 ده 8500 جنيه' },
];

export function BrainWorkbenchView() {
  const [query, setQuery] = useState(PRESET_PROMPTS[0].text);
  const [sessionId, setSessionId] = useState('workbench-session-1');
  const [llamaUrl, setLlamaUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<Array<{ user: string; result: BrainQueryResult }>>([]);
  const [error, setError] = useState<string | null>(null);

  const [memKey, setMemKey] = useState('');
  const [memVal, setMemVal] = useState('');
  const [memNotice, setMemNotice] = useState<string | null>(null);

  const latestResult = turns.length > 0 ? turns[turns.length - 1].result : null;

  async function runQuery(textToRun?: string) {
    const q = (textToRun ?? query).trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/brain/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, sessionId, llamaServerUrl: llamaUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setTurns((prev) => [...prev, { user: q, result: data }]);
      if (!textToRun) setQuery('');
    } catch (err: any) {
      setError(err?.message || 'Error processing query');
    } finally {
      setLoading(false);
    }
  }

  function startNewSession() {
    setSessionId(`workbench-${Date.now().toString().slice(-5)}`);
    setTurns([]);
  }

  async function saveMemoryFact() {
    if (!memKey.trim() || !memVal.trim()) return;
    setMemNotice(null);
    try {
      const res = await fetch('/api/brain/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: memKey, value: memVal, category: 'legal_case', verified: true }),
      });
      const data = await res.json();
      setMemNotice(`تم الحفظ في الذاكرة طويلة الأمد (${data.action}) — منفصل تمامًا عن تدريب الأوزان.`);
      setMemKey('');
      setMemVal('');
    } catch {
      setMemNotice('تعذر الحفظ في الذاكرة.');
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Input & Multi-Turn Dialogue Panel */}
      <div className="lg:col-span-7 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">مختبر المحاورة الطبيعية والعقل ذي الطبقات العشر</h2>
              <p className="text-xs text-slate-500">
                متصل مباشرة بـ <span className="font-mono">brain/natural_dialogue_engine.mjs</span> و <span className="font-mono">brain/dialect_intelligence.mjs</span>. أجرِ حوارًا متعدد الأدوار لاختبار السياق والإنصات وتصحيح المعلومات.
              </p>
            </div>
            <button
              type="button"
              onClick={startNewSession}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>جلسة جديدة</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {PRESET_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setQuery(p.text);
                  runQuery(p.text);
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {p.label}
              </button>
            ))}
          </div>

          <textarea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rows={3}
            placeholder="اكتب رسالتك بأي لهجة عربية أو لغة عالمية، أو جرّب تغيير الموضوع ثم العودة إليه..."
            className="w-full p-3.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-800"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600">معرف الجلسة الحوارية</span>
              <input
                type="text"
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                dir="ltr"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600">رابط llama-server المحلي (اختياري)</span>
              <input
                type="text"
                value={llamaUrl}
                onChange={(e) => setLlamaUrl(e.target.value)}
                placeholder="http://127.0.0.1:8089"
                dir="ltr"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
              />
            </label>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-slate-500">
              {llamaUrl.trim() ? 'الوضع: استدلال حي عبر llama.cpp + محرك المحاورة' : 'الوضع: محرك المحاورة + التحليل الحتمي المحلي'}
            </span>
            <button
              type="button"
              onClick={() => runQuery()}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{loading ? 'جارٍ التحليل...' : 'إرسال الدور'}</span>
            </button>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {error}
            </div>
          )}
        </div>

        {/* Multi-turn Transcript Thread */}
        {turns.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="text-sm font-bold text-slate-900">سجل المحادثة المتصل ({turns.length} أدوار)</div>
              <div className="text-xs font-mono text-slate-500 tabular-nums" dir="ltr">
                Session: {sessionId}
              </div>
            </div>

            <div className="space-y-4">
              {turns.map((t, idx) => (
                <div key={idx} className="space-y-2 pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
                  <div className="text-xs font-medium text-slate-500">
                    دور #{idx + 1} · {t.result.layers.natural_dialogue_engine?.dialect_analysis.variety_info.name_ar} ·{' '}
                    <span className="font-mono">{t.result.layers.natural_dialogue_engine?.intent}</span>
                    {t.result.layers.natural_dialogue_engine?.listening_mode && ' · وضع الإنصات نشط'}
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium text-slate-900">
                    {t.user}
                  </div>
                  <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed pr-2">
                    {t.result.reply}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quick Long-Term Memory Writer */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Database className="w-4 h-4 text-blue-800" />
            <span>إضافة حقيقة إلى الذاكرة طويلة الأمد (منفصلة عن تدريب الأوزان)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={memKey}
              onChange={(e) => setMemKey(e.target.value)}
              placeholder="مفتاح الواقعة (مثال: عقد شركة النيل)"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
            />
            <input
              type="text"
              value={memVal}
              onChange={(e) => setMemVal(e.target.value)}
              placeholder="القيمة الموثقة (مثال: مدة العقد 3 سنوات)"
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-emerald-700">{memNotice || ''}</span>
            <button
              type="button"
              onClick={saveMemoryFact}
              className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap shrink-0"
            >
              حفظ في الذاكرة
            </button>
          </div>
        </div>
      </div>

      {/* Live Natural Dialogue + 10-Layer Trace Inspector */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
          <Cpu className="w-4 h-4 text-blue-800" />
          <h3 className="text-base font-bold text-slate-900">تتبع محرك المحاورة والطبقات العشر</h3>
        </div>

        {!latestResult ? (
          <p className="text-xs text-slate-500 leading-relaxed">
            أرسل رسالة في المختبر لتظهر هنا مخرجات <span className="font-mono">NaturalDialogueEngine</span> و <span className="font-mono">DialectIntelligence</span> و <span className="font-mono">DialogueContextManager</span> وباقي الطبقات العشر.
          </p>
        ) : (
          <div className="space-y-3.5 text-xs">
            {latestResult.layers.natural_dialogue_engine && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="font-semibold text-slate-900">Natural Dialogue Engine (10 Modules)</div>
                <div className="text-slate-700">
                  اللهجة: {latestResult.layers.natural_dialogue_engine.dialect_analysis.variety_info.name_ar} (
                  <span className="font-mono">{latestResult.layers.natural_dialogue_engine.dialect_analysis.primary_code}</span>)
                  {latestResult.layers.natural_dialogue_engine.dialect_analysis.code_switching && ' · Code-Switching'}
                </div>
                <div className="text-slate-600">
                  المقصد: <span className="font-mono">{latestResult.layers.natural_dialogue_engine.intent}</span> · الأسلوب:{' '}
                  <span className="font-mono">{latestResult.layers.natural_dialogue_engine.tone.style}</span>
                </div>
                <div className="text-slate-600">
                  الموضوع النشط: <span className="font-mono">{latestResult.layers.natural_dialogue_engine.context_snapshot.active_topic || 'general'}</span> · وضع الإنصات:{' '}
                  <span className="font-mono">{String(latestResult.layers.natural_dialogue_engine.listening_mode)}</span>
                </div>
                {latestResult.layers.natural_dialogue_engine.context_snapshot.topic_transition.returned_to_prior && (
                  <div className="text-blue-800 font-medium">
                    تم استرجاع الموضوع السابق ({latestResult.layers.natural_dialogue_engine.context_snapshot.topic_transition.to})
                  </div>
                )}
                <div className="text-slate-600 font-mono" dir="ltr">
                  Slots: {JSON.stringify(latestResult.layers.natural_dialogue_engine.context_snapshot.resolved_slots)}
                </div>
                {latestResult.layers.natural_dialogue_engine.dialect_analysis.idioms_detected.length > 0 && (
                  <div className="text-emerald-700">
                    مثل مفهوم: {latestResult.layers.natural_dialogue_engine.dialect_analysis.idioms_detected[0].meaning_msa}
                  </div>
                )}
              </div>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">5-Stage Executable Reasoning</span>
                <span className="font-mono text-[10px] text-slate-500" dir="ltr">
                  Order: [{latestResult.layers.reasoning_engine.execution_order?.join('→') || '1→2→3→4→5'}]
                </span>
              </div>
              <div className="text-slate-700">المجال: {latestResult.layers.multidisciplinary.label}</div>
              {latestResult.layers.reasoning_engine.deterministic_math.detected && (
                <div
                  className={`font-mono ${
                    latestResult.layers.reasoning_engine.deterministic_math.verified === false
                      ? 'text-red-700'
                      : 'text-emerald-700'
                  }`}
                  dir="ltr"
                >
                  {latestResult.layers.reasoning_engine.deterministic_math.verified === false
                    ? `Math Rejected (${latestResult.layers.reasoning_engine.deterministic_math.error})`
                    : `Math Verified: ${latestResult.layers.reasoning_engine.deterministic_math.expression} = ${JSON.stringify(
                        latestResult.layers.reasoning_engine.deterministic_math.result
                      )}`}
                </div>
              )}
              {latestResult.layers.reasoning_engine.domain_verifier && (
                <div className="text-[11px] text-slate-700">
                  التحقق التخصصي:{' '}
                  <span
                    className={`font-mono font-semibold ${
                      latestResult.layers.reasoning_engine.domain_verifier.verified ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                    dir="ltr"
                  >
                    verified={String(latestResult.layers.reasoning_engine.domain_verifier.verified)}
                    {latestResult.layers.reasoning_engine.domain_verifier.error
                      ? ` (${latestResult.layers.reasoning_engine.domain_verifier.error})`
                      : ''}
                  </span>
                </div>
              )}
              <ul className="space-y-1 text-slate-600 pt-1">
                {latestResult.layers.reasoning_engine.steps.map((s) => (
                  <li key={s.step}>
                    <span className="font-mono text-[10px] text-blue-800">[{s.status || 'EXECUTED'}]</span>{' '}
                    {s.step}. {s.action} <span className="font-mono text-[11px] text-slate-500">({s.epistemic})</span>
                  </li>
                ))}
              </ul>
              {latestResult.layers.reasoning_engine.post_generation_audit && (
                <div className="pt-1.5 mt-1 border-t border-slate-200 text-[11px] font-mono text-slate-600" dir="ltr">
                  Stage 5 Audit: passed={String(latestResult.layers.reasoning_engine.post_generation_audit.audit_passed)} · sha=
                  {latestResult.layers.reasoning_engine.post_generation_audit.final_sha256_prefix}
                </div>
              )}
            </div>

            {latestResult.layers.knowledge_retrieval.hits_count > 0 && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-semibold text-slate-900">
                  KB Provenance ({latestResult.layers.knowledge_retrieval.hits_count})
                </div>
                {latestResult.layers.knowledge_retrieval.hits.map((h) => (
                  <div key={h.id} className="text-[11px] text-slate-700 flex flex-col">
                    <span className="font-mono text-slate-900" dir="ltr">
                      {h.id} · {h.record_type || 'RECORD'} · {h.integrity_status || 'UNCHECKED'}
                    </span>
                    <span className="text-slate-600">{h.title}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <ShieldAlert className="w-3.5 h-3.5 text-blue-800" />
                <span>Safety & Truthfulness Gate</span>
              </div>
              <div className="text-slate-700">
                اجتياز الصدق: <span className="font-mono">{String(latestResult.layers.safety_truthfulness.passed_truth_gate)}</span> ·
                رفض الاختلاق: <span className="font-mono">{String(latestResult.layers.safety_truthfulness.refusal_triggered)}</span>
              </div>
              {latestResult.layers.safety_truthfulness.warnings.map((w, i) => (
                <div key={i} className="text-amber-700">• {w.type}: {w.detail}</div>
              ))}
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="font-semibold text-slate-900">Model Manager & 8192 Budget</div>
              <div className="text-slate-600 font-mono" dir="ltr">
                Active: {latestResult.layers.model_manager.active_model}
              </div>
              <div className="text-slate-600 font-mono tabular-nums" dir="ltr">
                Tokens: {latestResult.layers.inference_engine.context_budget.total_input_tokens} / {latestResult.layers.inference_engine.context_budget.max_context_tokens}
              </div>
              <div className="text-slate-500 font-mono" dir="ltr">
                {latestResult.layers.inference_engine.status} · {latestResult.metrics.latency_ms} ms
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
