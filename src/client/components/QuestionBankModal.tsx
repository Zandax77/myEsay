import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Image as ImageIcon,
  Library,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { DifficultyLevel, StrictnessLevel, Subject } from '../../shared/types.ts';

interface BankQuestionItem {
  id: string;
  examId: string;
  examTitle: string;
  subjectId: string;
  subjectName: string;
  className: string;
  academicYearLabel: string;
  number: number;
  prompt: string;
  weight: number;
  competencyIndicator: string;
  difficulty: DifficultyLevel;
  hasImage: boolean;
  keyPreview: string;
  strictnessLevel: StrictnessLevel;
  criteriaCount: number;
}

interface QuestionBankModalProps {
  open: boolean;
  targetExamId: string;
  targetExamTitle: string;
  targetSubjectId: string;
  subjects: Subject[];
  onClose: () => void;
  onImported: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export function QuestionBankModal({
  open,
  targetExamId,
  targetExamTitle,
  targetSubjectId,
  subjects,
  onClose,
  onImported,
  onNotify,
}: QuestionBankModalProps) {
  const [items, setItems] = useState<BankQuestionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setSelectedIds([]);
    setSearch('');
    setDifficulty('');
    setSubjectId(targetSubjectId || '');
  }, [open, targetSubjectId]);

  const loadBank = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('excludeExamId', targetExamId);
      if (subjectId) params.set('subjectId', subjectId);
      if (difficulty) params.set('difficulty', difficulty);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest<{ items: BankQuestionItem[] }>(
        `/api/question-bank?${params.toString()}`
      );
      setItems(res.items);
    } catch (err) {
      onNotify('error', 'Gagal memuat Bank Soal', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [open, targetExamId, subjectId, difficulty, search, onNotify]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => void loadBank(), 180);
    return () => clearTimeout(t);
  }, [open, loadBank]);

  if (!open) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allSelected = items.length > 0 && items.every((it) => selectedIds.includes(it.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.slice(0, 50).map((it) => it.id));
    }
  };

  const handleImport = async () => {
    if (selectedIds.length === 0) return;
    setImporting(true);
    try {
      const res = await apiRequest<{ importedCount: number; totalQuestions: number }>(
        `/api/exams/${targetExamId}/questions/import-from-bank`,
        {
          method: 'POST',
          body: JSON.stringify({ questionIds: selectedIds }),
        }
      );
      onNotify(
        'success',
        `${res.importedCount} soal berhasil disalin`,
        `Total soal "${targetExamTitle}" sekarang ${res.totalQuestions} butir.`
      );
      await onImported();
      onClose();
    } catch (err) {
      onNotify('error', 'Gagal menyalin soal', err instanceof Error ? err.message : undefined);
    } finally {
      setImporting(false);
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
              <Library className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                Bank Soal Lintas Ujian
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Salin soal beserta kunci jawaban, gambar &amp; rubrik ke &ldquo;{targetExamTitle}&rdquo;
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

        {/* Filters */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-200/50 dark:border-white/10 space-y-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="relative sm:col-span-6">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari teks soal, indikator, atau nama ujian..."
                className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-2xl ios-input text-xs sm:text-sm"
              />
            </div>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="sm:col-span-4 min-h-[42px] px-3 py-2 rounded-2xl ios-input text-xs sm:text-sm"
            >
              <option value="">Semua Mata Pelajaran</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-2xl ios-input text-xs sm:text-sm"
            >
              <option value="">Level</option>
              <option value="mudah">Mudah</option>
              <option value="sedang">Sedang</option>
              <option value="sulit">Sulit</option>
            </select>
          </div>
          {items.length > 0 && (
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="font-semibold text-sky-600 dark:text-sky-400 hover:underline"
              >
                {allSelected ? 'Batalkan semua pilihan' : `Pilih semua (${Math.min(items.length, 50)})`}
              </button>
              <span className="text-slate-500 dark:text-slate-400 font-mono">
                {selectedIds.length} dipilih · {items.length} soal ditemukan
              </span>
            </div>
          )}
        </div>

        {/* List */}
        <div className="overflow-y-auto p-5 space-y-2.5 flex-1">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Mencari soal di ujian lain...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Library className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Tidak ada soal yang cocok
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Coba ubah filter mata pelajaran atau kata kunci, atau buat ujian baru untuk menambah koleksi soal.
              </p>
            </div>
          ) : (
            items.map((it) => {
              const checked = selectedIds.includes(it.id);
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => toggleId(it.id)}
                  className={`w-full text-left p-4 rounded-2xl border transition flex items-start gap-3 ios-press ${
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
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      <span className="truncate max-w-[240px]">{it.examTitle}</span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">{it.className}</span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">{it.academicYearLabel}</span>
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                      {it.prompt}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      <span>Bobot {it.weight}</span>
                      <span>·</span>
                      <span className="capitalize">{it.difficulty}</span>
                      <span>·</span>
                      <span>{it.criteriaCount} kriteria rubrik</span>
                      {it.hasImage && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-sans font-semibold">
                            <ImageIcon className="w-3 h-3" />
                            Bergambar
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 pb-safe border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-2xl ios-glass-subtle text-sm font-semibold text-slate-700 dark:text-slate-200 ios-press"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={importing || selectedIds.length === 0}
            onClick={handleImport}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-55 text-white text-sm font-semibold ios-press"
          >
            {importing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span>
              {importing
                ? 'Menyalin...'
                : `Salin ${selectedIds.length} Soal ke Ujian Ini`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
