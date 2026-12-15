import { useState } from 'react';
import type { OverviewPayload } from '../types';

export function TrainingWeightsView({ overview }: { overview: OverviewPayload }) {
  const [prompt, setPrompt] = useState('');
  const [badResponse, setBadResponse] = useState('');
  const [correctedResponse, setCorrectedResponse] = useState('');
  const [domain, setDomain] = useState('law');
  const [queuedCount, setQueuedCount] = useState(overview.learningStatus.dpo_pairs_queued);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const phases = overview.learningStatus.phases;

  async function recordCorrection() {
    if (!prompt.trim() || !correctedResponse.trim()) {
      setErrorMsg('EMPTY_RECORD_REJECTED: الحقول المطلوبة فارغة.');
      return;
    }
    setNotice(null);
    setErrorMsg(null);
    const res = await fetch('/api/brain/correction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, badResponse, correctedResponse, domain }),
    });
    const data = await res.json();
    if (res.ok) {
      setQueuedCount(data.learningStatus.dpo_pairs_queued);
      setNotice(`تم تسجيل السجل (${data.entry?.record_id || data.entry?.id}) في قائمة تدريب GPU الخارجي (applied_to_weights = false).`);
      setPrompt('');
      setBadResponse('');
      setCorrectedResponse('');
    } else {
      setErrorMsg(data.error || 'تعذر تسجيل العينة.');
    }
  }

  return (
    <div className="space-y-8">
      {/* Honesty Banner on Weights & 4-Phase Training Gate */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">حالة الأوزان ومحولات LoRA ومراحل التعلم الأربع</h2>
          <span className="text-xs font-mono font-semibold text-amber-700" dir="ltr">
            {overview.loraSpec.status}
          </span>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          {overview.loraSpec.honesty_declaration} — الملفات ثنائية الأوزان (<span className="font-mono">.gguf</span>) تُسحب من مصادر Hugging Face الرسمية عبر{' '}
          <span className="font-mono">weights/download_weights.sh</span> وتُفحص بصمتها عبر <span className="font-mono">weights/verify_weights.mjs</span>. مقارنة الأوزان قبل/بعد التدريب:{' '}
          <span className="font-mono text-amber-800">{overview.learningStatus.before_after_comparison_status || 'NOT_EXECUTED_AWAITING_GPU_WEIGHTS'}</span>.
        </p>

        {phases && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="font-semibold text-slate-900">1. جمع التصحيحات (Collection)</div>
              <div className="font-mono text-emerald-700 mt-1">{phases.phase_1_collection.status}</div>
              <div className="text-slate-600 mt-0.5">نشط: {phases.phase_1_collection.active_records} · متراجع: {phases.phase_1_collection.rolled_back_records}</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="font-semibold text-slate-900">2. التنقية ومنع التكرار (Curation)</div>
              <div className="font-mono text-emerald-700 mt-1">{phases.phase_2_curation_and_dedup.status}</div>
              <div className="text-slate-600 mt-0.5">SFT: {phases.phase_2_curation_and_dedup.sft_candidates} · DPO: {phases.phase_2_curation_and_dedup.dpo_pairs}</div>
            </div>
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg">
              <div className="font-semibold text-slate-900">3. تدريب الأوزان (GPU LoRA)</div>
              <div className="font-mono text-amber-800 font-bold mt-1">{phases.phase_3_external_gpu_training.status}</div>
              <div className="text-slate-600 mt-0.5">يتطلب GPU خارجي (&ge;24GB VRAM)</div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="font-semibold text-slate-900">4. التصدير (JSONL Export)</div>
              <div className="font-mono text-blue-800 mt-1">{phases.phase_4_export.status}</div>
              <div className="text-slate-600 mt-0.5">{phases.phase_4_export.formats.join(' · ')}</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-xs">
          <div>
            <div className="text-slate-500">معرف محول LoRA المستهدف</div>
            <div className="font-mono text-slate-900 font-medium mt-0.5" dir="ltr">{overview.loraSpec.adapter_id}</div>
          </div>
          <div>
            <div className="text-slate-500">النموذج الأساسي المتوافق</div>
            <div className="font-mono text-slate-900 font-medium mt-0.5" dir="ltr">{overview.loraSpec.target_base_model} ({overview.loraSpec.compatible_gguf})</div>
          </div>
          <div>
            <div className="text-slate-500">أزواج DPO المسجلة حاليًا للتدريب القادم</div>
            <div className="font-mono tabular-nums text-slate-900 font-medium mt-0.5">{queuedCount}</div>
          </div>
        </div>
        {errorMsg && <div className="text-xs text-red-700 font-medium">{errorMsg}</div>}
      </section>

      {/* Licensed Datasets Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">سجل مجموعات البيانات المرخصة (DATASET_MANIFEST.json)</h2>
          <p className="text-xs text-slate-600">{overview.datasetManifest.curation_policy}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500">
                <th className="py-2.5 pl-3 font-medium">المجموعة</th>
                <th className="py-2.5 px-3 font-medium">المصدر المرجعي</th>
                <th className="py-2.5 px-3 font-medium">اللغات</th>
                <th className="py-2.5 px-3 font-medium">الترخيص</th>
                <th className="py-2.5 pr-3 font-medium text-left">النسبة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.datasetManifest.datasets.map((ds) => (
                <tr key={ds.id} className="hover:bg-slate-50">
                  <td className="py-3 pl-3 font-medium text-slate-900">
                    <div>{ds.domain}</div>
                    <div className="text-xs text-slate-500 font-normal">{ds.purpose}</div>
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-600">{ds.source_example}</td>
                  <td className="py-3 px-3 font-mono text-xs text-slate-700" dir="ltr">{ds.languages.join(', ')}</td>
                  <td className="py-3 px-3 font-mono text-xs text-emerald-700 whitespace-nowrap">{ds.license}</td>
                  <td className="py-3 pr-3 font-mono tabular-nums text-left text-slate-900">{ds.target_proportion_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* DPO Correction Queue Recorder */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">تسجيل تصحيح DPO للتدريب الخارجي (Learning Engine)</h2>
          <p className="text-xs text-slate-600">
            يتم حفظ التصحيح في <span className="font-mono">dpo_feedback.jsonl</span> تمهيدًا لتشغيل <span className="font-mono">training/train_dpo.py</span> على GPU خارجي — ولا يتم الادعاء بأن الأوزان تغيرت لحظيًا.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">السؤال أو الحالة القانونية/الهندسية</span>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="مثال: ما حكم المادة 999 المختلقة؟"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">المجال</span>
            <select
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            >
              <option value="law">القانون (ATYA LEGAL MIND)</option>
              <option value="engineering">الهندسة</option>
              <option value="medicine">الطب</option>
              <option value="arabic_dialects">اللهجات العربية</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">الإجابة المرفوضة (Rejected)</span>
            <textarea
              rows={2}
              value={badResponse}
              onChange={(e) => setBadResponse(e.target.value)}
              placeholder="إجابة اختلقت مرجعًا أو أخطأت في اللهجة"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">الإجابة المعتمدة (Chosen)</span>
            <textarea
              rows={2}
              value={correctedResponse}
              onChange={(e) => setCorrectedResponse(e.target.value)}
              placeholder="الإجابة الدقيقة الموثقة أو التصريح بحدود المعرفة"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
            />
          </label>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-emerald-700">{notice || ''}</span>
          <button
            type="button"
            onClick={recordCorrection}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap shrink-0"
          >
            إضافة إلى قائمة تدريب DPO
          </button>
        </div>
      </section>
    </div>
  );
}
