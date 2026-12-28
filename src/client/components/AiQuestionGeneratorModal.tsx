import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronLeft,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { EnrichedMaterial } from './MaterialsManager.tsx';
import type { ToastItem } from './ToastAndModal.tsx';
import type {
  DifficultyLevel,
  GeneratedQuestionDraft,
  StrictnessLevel,
} from '../../shared/types.ts';

interface AiQuestionGeneratorModalProps {
  open: boolean;
  examId: string;
  examTitle: string;
  examSubjectId: string;
  materials: EnrichedMaterial[];
  preselectedMaterialId?: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (type: ToastItem['type'], title: string, message?: string) => void;
}

function rebalanceCriteriaTo100(
  criteria: GeneratedQuestionDraft['criteria']
): GeneratedQuestionDraft['criteria'] {
  const weights = criteria.map((c) => Math.max(0, Number(c.weightPercent) || 0));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) {
    const defaults = [40, 30, 20, 10];
    return criteria.map((c, idx) => ({ ...c, weightPercent: defaults[idx] ?? 25 }));
  }
  const scaled = weights.map((w) => Math.round((w / sum) * 100));
  const diff = 100 - scaled.reduce((a, b) => a + b, 0);
  let maxIdx = 0;
  for (let i = 1; i < scaled.length; i++) {
    if (scaled[i] > scaled[maxIdx]) maxIdx = i;
  }
  scaled[maxIdx] = Math.max(0, scaled[maxIdx] + diff);
  return criteria.map((c, idx) => ({ ...c, weightPercent: scaled[idx] }));
}

export function AiQuestionGeneratorModal({
  open,
  examId,
  examTitle,
  examSubjectId,
  materials,
  preselectedMaterialId,
  onClose,
  onSaved,
  onNotify,
}: AiQuestionGeneratorModalProps) {
  const [step, setStep] = useState<'config' | 'review'>('config');
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>([]);
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<DifficultyLevel | 'campuran'>('campuran');
  const [totalWeight, setTotalWeight] = useState(100);
  const [strictnessLevel, setStrictnessLevel] = useState<StrictnessLevel>('standar');
  const [extraInstructions, setExtraInstructions] = useState('');
  const [generating, setGenerating] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<GeneratedQuestionDraft[]>([]);
  const [showAllSubjects, setShowAllSubjects] = useState(false);

  const sortedMaterials = useMemo(() => {
    const matching = materials.filter((m) => m.subjectId === examSubjectId);
    const list = showAllSubjects || matching.length === 0 ? materials : matching;
    return [...list].sort((a, b) => {
      if (a.subjectId === examSubjectId && b.subjectId !== examSubjectId) return -1;
      if (a.subjectId !== examSubjectId && b.subjectId === examSubjectId) return 1;
      return a.chapterNumber - b.chapterNumber;
    });
  }, [materials, examSubjectId, showAllSubjects]);

  const otherSubjectCount = useMemo(
    () => materials.filter((m) => m.subjectId !== examSubjectId).length,
    [materials, examSubjectId]
  );

  useEffect(() => {
    if (!open) return;
    setStep('config');
    setDrafts([]);
    if (preselectedMaterialId && materials.some((m) => m.id === preselectedMaterialId)) {
      const target = materials.find((m) => m.id === preselectedMaterialId);
      setSelectedMaterialIds([preselectedMaterialId]);
      if (target && target.subjectId !== examSubjectId) {
        setShowAllSubjects(true);
      }
    } else {
      const defaults = materials
        .filter((m) => m.subjectId === examSubjectId)
        .map((m) => m.id);
      setSelectedMaterialIds(defaults.slice(0, 3));
      setShowAllSubjects(false);
    }
  }, [open, preselectedMaterialId, examSubjectId, materials]);

  if (!open) return null;

  const toggleMaterial = (id: string) => {
    setSelectedMaterialIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleGenerate = async () => {
    if (selectedMaterialIds.length === 0) {
      onNotify('error', 'Pilih minimal 1 bab materi terlebih dahulu');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiRequest<{ drafts: GeneratedQuestionDraft[] }>(
        `/api/exams/${examId}/questions/generate-from-materials`,
        {
          method: 'POST',
          body: JSON.stringify({
            materialIds: selectedMaterialIds,
            count,
            difficulty,
            totalWeight,
            strictnessLevel,
            extraInstructions,
          }),
        }
      );
      setDrafts(res.drafts);
      setStep('review');
      onNotify(
        'success',
        `${res.drafts.length} draf soal siap ditinjau`,
        'Periksa & sesuaikan sebelum menyimpan ke Bank Soal.'
      );
    } catch (err) {
      onNotify('error', 'Gagal membuat draf soal', err instanceof Error ? err.message : undefined);
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateOne = async (draft: GeneratedQuestionDraft) => {
    if (selectedMaterialIds.length === 0) return;
    setRegeneratingId(draft.id);
    try {
      const res = await apiRequest<{ drafts: GeneratedQuestionDraft[] }>(
        `/api/exams/${examId}/questions/generate-from-materials`,
        {
          method: 'POST',
          body: JSON.stringify({
            materialIds: selectedMaterialIds,
            count: 1,
            difficulty: draft.difficulty,
            totalWeight: Math.max(1, draft.weight),
            strictnessLevel: draft.strictnessLevel,
            extraInstructions: `Buat 1 alternatif soal baru yang berbeda dari: "${draft.prompt.slice(0, 120)}". ${extraInstructions}`.trim(),
          }),
        }
      );
      if (res.drafts[0]) {
        setDrafts((prev) => prev.map((d) => (d.id === draft.id ? res.drafts[0] : d)));
        onNotify('success', 'Draf soal diperbarui');
      }
    } catch (err) {
      onNotify('error', 'Gagal membuat ulang draf', err instanceof Error ? err.message : undefined);
    } finally {
      setRegeneratingId(null);
    }
  };

  const updateDraft = (id: string, patch: Partial<GeneratedQuestionDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const updateCriterion = (
    draftId: string,
    idx: number,
    patch: Partial<GeneratedQuestionDraft['criteria'][number]>
  ) => {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== draftId) return d;
        const nextCriteria = d.criteria.map((c, i) => (i === idx ? { ...c, ...patch } : c));
        return { ...d, criteria: nextCriteria };
      })
    );
  };

  const invalidDraftIndexes = drafts
    .map((d, idx) => {
      const sum = d.criteria.reduce((s, c) => s + Number(c.weightPercent || 0), 0);
      const valid =
        d.prompt.trim().length > 0 &&
        d.keyText.trim().length > 0 &&
        Number(d.weight) > 0 &&
        Math.round(sum) === 100;
      return valid ? -1 : idx + 1;
    })
    .filter((n) => n > 0);

  const handleSaveBatch = async () => {
    if (drafts.length === 0) return;
    if (invalidDraftIndexes.length > 0) {
      onNotify(
        'error',
        'Masih ada draf yang belum valid',
        `Periksa Draf #${invalidDraftIndexes.join(', #')} (pertanyaan, kunci, bobot > 0, dan total rubrik 100%).`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ savedCount: number; totalQuestions: number }>(
        `/api/exams/${examId}/questions/batch`,
        {
          method: 'POST',
          body: JSON.stringify({ items: drafts }),
        }
      );
      onNotify(
        'success',
        `${res.savedCount} soal disimpan ke Bank Soal`,
        `Total soal ujian sekarang ${res.totalQuestions} butir.`
      );
      await onSaved();
      onClose();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan soal', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl ios-liquid-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {step === 'config'
                  ? 'Buat Soal, Kunci & Rubrik Otomatis'
                  : `Pratinjau & Edit ${drafts.length} Draf Soal`}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Ujian: {examTitle} · Berbasis teks murni tanpa asumsi gambar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-500 dark:text-slate-300 ios-press shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5 flex-1">
          {step === 'config' ? (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    1. Pilih Bab Bahan Belajar ({selectedMaterialIds.length} dipilih)
                  </span>
                  {otherSubjectCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllSubjects((s) => !s)}
                      className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      {showAllSubjects ? 'Tampilkan mapel ujian saja' : `Tampilkan semua mapel (+${otherSubjectCount})`}
                    </button>
                  )}
                </div>

                {sortedMaterials.length === 0 ? (
                  <div className="rounded-2xl ios-glass-subtle p-6 text-center space-y-2">
                    <BookOpen className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Belum ada bab bahan belajar yang tersedia.
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tambahkan bab terlebih dahulu di menu Bahan Belajar lalu kembali ke sini.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                    {sortedMaterials.map((m) => {
                      const checked = selectedMaterialIds.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleMaterial(m.id)}
                          className={`text-left p-3 rounded-2xl border transition flex items-start gap-2.5 ios-press ${
                            checked
                              ? 'border-sky-500 bg-sky-500/10 dark:bg-sky-400/15'
                              : 'border-slate-200/70 dark:border-white/10 ios-glass-subtle'
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                              checked
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 truncate">
                              {m.subjectName} · Bab {m.chapterNumber}
                            </p>
                            <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                              {m.title}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              {m.charCount.toLocaleString('id-ID')} karakter
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Jumlah Soal
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={count}
                    onChange={(e) => setCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl ios-input text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Tingkat Kesulitan
                  </span>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyLevel | 'campuran')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-2xl ios-input text-sm"
                  >
                    <option value="campuran">Campuran</option>
                    <option value="mudah">Mudah</option>
                    <option value="sedang">Sedang</option>
                    <option value="sulit">Sulit</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Total Bobot
                  </span>
                  <input
                    type="number"
                    min={count}
                    max={1000}
                    value={totalWeight}
                    onChange={(e) => setTotalWeight(Math.max(1, Number(e.target.value) || 100))}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl ios-input text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Ketelitian Rubrik
                  </span>
                  <select
                    value={strictnessLevel}
                    onChange={(e) => setStrictnessLevel(e.target.value as StrictnessLevel)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-2xl ios-input text-sm"
                  >
                    <option value="fleksibel">Fleksibel</option>
                    <option value="standar">Standar</option>
                    <option value="ketat">Ketat</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Instruksi Tambahan Guru (Opsional)
                </span>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={extraInstructions}
                  onChange={(e) => setExtraInstructions(e.target.value)}
                  placeholder="Contoh: Fokuskan pada studi kasus penerapan sehari-hari, hindari pertanyaan definisi sederhana, sertakan rumus jika relevan..."
                  className="w-full px-3.5 py-2.5 rounded-2xl ios-input text-sm"
                />
              </label>

              <div className="rounded-2xl bg-sky-500/8 dark:bg-sky-400/10 p-3.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                AI menyusun <strong>draf</strong> lengkap beserta kunci jawaban, konsep wajib, toleransi jawaban alternatif, dan 4 kriteria rubrik (100%). Anda wajib meninjau dan dapat mengedit setiap butir sebelum disimpan ke Bank Soal.
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {invalidDraftIndexes.length > 0 && (
                <div className="rounded-2xl bg-amber-500/12 border border-amber-500/30 p-3 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Draf #{invalidDraftIndexes.join(', #')} perlu diperiksa (total rubrik harus tepat 100% dan teks wajib terisi).
                  </span>
                </div>
              )}

              {drafts.map((d, idx) => {
                const critTotal = Math.round(
                  d.criteria.reduce((sum, c) => sum + Number(c.weightPercent || 0), 0)
                );
                const critOk = critTotal === 100;

                return (
                  <div
                    key={d.id}
                    className="rounded-3xl ios-glass-subtle p-4 sm:p-5 space-y-3.5 border border-slate-200/70 dark:border-white/10"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-sky-700 dark:text-sky-300">
                        Draf Soal #{idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={regeneratingId === d.id}
                          onClick={() => handleRegenerateOne(d)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/75 dark:bg-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 ios-press"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${regeneratingId === d.id ? 'animate-spin' : ''}`}
                          />
                          <span>Ganti Soal</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrafts((prev) => prev.filter((item) => item.id !== d.id))}
                          aria-label="Hapus Draf"
                          className="min-h-[36px] w-9 inline-flex items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 ios-press"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <label className="block space-y-1 sm:col-span-2">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Indikator Kompetensi
                        </span>
                        <input
                          type="text"
                          value={d.competencyIndicator}
                          onChange={(e) => updateDraft(d.id, { competencyIndicator: e.target.value })}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl ios-input text-xs"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Bobot
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={d.weight}
                            onChange={(e) =>
                              updateDraft(d.id, { weight: Math.max(1, Number(e.target.value) || 1) })
                            }
                            className="w-full min-h-[40px] px-2.5 py-2 rounded-xl ios-input text-xs"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Level
                          </span>
                          <select
                            value={d.difficulty}
                            onChange={(e) =>
                              updateDraft(d.id, { difficulty: e.target.value as DifficultyLevel })
                            }
                            className="w-full min-h-[40px] px-2 py-2 rounded-xl ios-input text-xs"
                          >
                            <option value="mudah">Mudah</option>
                            <option value="sedang">Sedang</option>
                            <option value="sulit">Sulit</option>
                          </select>
                        </label>
                      </div>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Pertanyaan Uraian
                      </span>
                      <textarea
                        rows={3}
                        value={d.prompt}
                        onChange={(e) => updateDraft(d.id, { prompt: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ios-input text-xs sm:text-sm"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Kunci Jawaban Guru
                      </span>
                      <textarea
                        rows={3}
                        value={d.keyText}
                        onChange={(e) => updateDraft(d.id, { keyText: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl ios-input text-xs sm:text-sm"
                      />
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Konsep Wajib (pisahkan koma)
                        </span>
                        <input
                          type="text"
                          value={d.mandatoryConcepts.join(', ')}
                          onChange={(e) =>
                            updateDraft(d.id, {
                              mandatoryConcepts: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            })
                          }
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl ios-input text-xs"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          Toleransi Jawaban Alternatif
                        </span>
                        <input
                          type="text"
                          value={d.alternativeTolerance}
                          onChange={(e) =>
                            updateDraft(d.id, { alternativeTolerance: e.target.value })
                          }
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl ios-input text-xs"
                        />
                      </label>
                    </div>

                    {/* 4 Criteria Rubrik */}
                    <div className="space-y-2 pt-2 border-t border-slate-200/60 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          Rubrik Penilaian (4 Kriteria)
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[11px] font-bold font-mono ${
                              critOk
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            Total: {critTotal}%
                          </span>
                          {!critOk && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(d.id, {
                                  criteria: rebalanceCriteriaTo100(d.criteria),
                                })
                              }
                              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                            >
                              Samakan 100%
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {d.criteria.map((c, cIdx) => (
                          <div
                            key={`${d.id}-c-${cIdx}`}
                            className="p-2.5 rounded-xl bg-white/55 dark:bg-white/5 border border-slate-200/60 dark:border-white/10 space-y-1.5"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={c.name}
                                onChange={(e) =>
                                  updateCriterion(d.id, cIdx, { name: e.target.value })
                                }
                                className="flex-1 min-w-0 px-2 py-1 rounded-lg ios-input text-xs font-semibold"
                              />
                              <div className="flex items-center gap-1 shrink-0">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={c.weightPercent}
                                  onChange={(e) =>
                                    updateCriterion(d.id, cIdx, {
                                      weightPercent: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="w-14 px-1.5 py-1 rounded-lg ios-input text-xs text-right font-mono"
                                />
                                <span className="text-[11px] text-slate-500">%</span>
                              </div>
                            </div>
                            <input
                              type="text"
                              value={c.description}
                              onChange={(e) =>
                                updateCriterion(d.id, cIdx, { description: e.target.value })
                              }
                              className="w-full px-2 py-1 rounded-lg ios-input text-[11px]"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 pb-safe border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {step === 'config' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-2xl ios-glass-subtle text-sm font-semibold text-slate-700 dark:text-slate-200 ios-press"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={generating || selectedMaterialIds.length === 0}
                onClick={handleGenerate}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold ios-press"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{generating ? 'Menyusun Draf...' : 'Buat Draf Soal'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep('config')}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl ios-glass-subtle text-sm font-semibold text-slate-700 dark:text-slate-200 ios-press"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Ubah Pengaturan</span>
              </button>
              <button
                type="button"
                disabled={saving || drafts.length === 0 || invalidDraftIndexes.length > 0}
                onClick={handleSaveBatch}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold ios-press"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>
                  {saving ? 'Menyimpan...' : `Simpan ${drafts.length} Soal ke Bank Soal`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
