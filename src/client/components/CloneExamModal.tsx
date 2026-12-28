import React, { useEffect, useState } from 'react';
import { Copy, Loader2, X } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { AcademicYear, Exam, SchoolClass } from '../../shared/types.ts';

interface CloneSourceExam {
  id: string;
  title: string;
  classId: string;
  academicYearId: string;
  durationMinutes: number;
  kkm: number;
  questionCount: number;
  useToken: boolean;
  shuffleQuestions?: boolean;
  autoSchedule?: boolean;
  startAt?: string;
  endAt?: string;
}

interface CloneExamModalProps {
  source: CloneSourceExam | null;
  classes: SchoolClass[];
  academicYears: AcademicYear[];
  onClose: () => void;
  onCloned: (newExamId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

function toDatetimeLocalValue(iso?: string, fallbackOffsetHours = 0): string {
  const date = iso && !Number.isNaN(Date.parse(iso))
    ? new Date(iso)
    : new Date(Date.now() + fallbackOffsetHours * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CloneExamModal({
  source,
  classes,
  academicYears,
  onClose,
  onCloned,
  onNotify,
}: CloneExamModalProps) {
  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [tokenCode, setTokenCode] = useState('');
  const [status, setStatus] = useState<'draft' | 'published' | 'ongoing'>('draft');
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [autoSchedule, setAutoSchedule] = useState(false);
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [cloning, setCloning] = useState(false);

  useEffect(() => {
    if (!source) return;
    setTitle(`${source.title} (Salinan)`);
    setClassId(source.classId);
    setAcademicYearId(source.academicYearId);
    setTokenCode('');
    setStatus('draft');
    setShuffleQuestions(Boolean(source.shuffleQuestions));
    setAutoSchedule(Boolean(source.autoSchedule));
    setStartLocal(toDatetimeLocalValue(undefined, 0));
    setEndLocal(toDatetimeLocalValue(undefined, 2));
  }, [source]);

  if (!source) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const startIso = startLocal ? new Date(startLocal).toISOString() : new Date().toISOString();
    const endIso = endLocal
      ? new Date(endLocal).toISOString()
      : new Date(Date.now() + 2 * 3600_000).toISOString();

    if (autoSchedule && Date.parse(endIso) <= Date.parse(startIso)) {
      onNotify('error', 'Jadwal tidak valid', 'Waktu selesai harus setelah waktu mulai.');
      return;
    }

    setCloning(true);
    try {
      const res = await apiRequest<{ exam: Exam; copiedQuestions: number }>(
        `/api/exams/${source.id}/clone`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            classId,
            academicYearId,
            tokenCode: tokenCode.trim() || undefined,
            status: autoSchedule ? 'published' : status,
            shuffleQuestions,
            autoSchedule,
            startAt: startIso,
            endAt: endIso,
          }),
        }
      );
      onNotify(
        'success',
        'Ujian berhasil disalin',
        `"${res.exam.title}" dibuat beserta ${res.copiedQuestions} soal, kunci jawaban, dan rubrik.`
      );
      await onCloned(res.exam.id);
      onClose();
    } catch (err) {
      onNotify('error', 'Gagal menyalin ujian', err instanceof Error ? err.message : undefined);
    } finally {
      setCloning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl ios-liquid-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Copy className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                Salin Ujian
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Duplikasi {source.questionCount} soal, kunci &amp; rubrik ke kelas/semester baru
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-500 dark:text-slate-300 ios-press"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Judul Ujian Baru
            </span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl ios-input text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Kelas Tujuan
              </span>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl ios-input text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Tahun Pelajaran / Semester
              </span>
              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl ios-input text-sm"
              >
                {academicYears.map((ay) => (
                  <option key={ay.id} value={ay.id}>
                    {ay.yearLabel} ({ay.semester})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Token Baru (kosong = otomatis)
              </span>
              <input
                type="text"
                value={tokenCode}
                onChange={(e) => setTokenCode(e.target.value.toUpperCase())}
                placeholder="Dibuat acak otomatis"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl ios-input text-sm font-mono uppercase"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Status Awal
              </span>
              <select
                value={autoSchedule ? 'published' : status}
                disabled={autoSchedule}
                onChange={(e) => setStatus(e.target.value as 'draft' | 'published' | 'ongoing')}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-2xl ios-input text-sm disabled:opacity-60"
              >
                <option value="draft">Draf</option>
                <option value="published">Terjadwal</option>
                <option value="ongoing">Langsung Berlangsung</option>
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <label className="flex items-center justify-between gap-3 rounded-2xl ios-glass-subtle p-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Acak Urutan Soal
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Urutan soal diacak berbeda untuk tiap siswa dan terkunci selama ujian.
                </p>
              </div>
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="w-5 h-5 accent-sky-600 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-2xl ios-glass-subtle p-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Jadwal Buka &amp; Tutup Otomatis
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ujian terbuka dan tertutup sendiri sesuai jam mulai dan selesai.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoSchedule}
                onChange={(e) => setAutoSchedule(e.target.checked)}
                className="w-5 h-5 accent-sky-600 shrink-0"
              />
            </label>
          </div>

          {autoSchedule && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Waktu Buka (Mulai)
                </span>
                <input
                  type="datetime-local"
                  required
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-2xl ios-input text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Waktu Tutup (Selesai)
                </span>
                <input
                  type="datetime-local"
                  required
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-2xl ios-input text-xs"
                />
              </label>
            </div>
          )}

          <div className="pt-2 pb-safe flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-2xl ios-glass-subtle text-sm font-semibold text-slate-700 dark:text-slate-200 ios-press"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={cloning}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold ios-press"
            >
              {cloning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
              <span>{cloning ? 'Menyalin...' : 'Salin Ujian'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
