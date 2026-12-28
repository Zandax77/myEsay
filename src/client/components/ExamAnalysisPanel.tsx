import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Grid3X3,
  HelpCircle,
  Target,
  Users,
} from 'lucide-react';
import { ChartCanvas } from './ChartCanvas.tsx';

export type ComprehensionKey = 'sangat_paham' | 'paham' | 'cukup_paham' | 'perlu_bimbingan';

export interface AnalysisReportShape {
  exam: {
    kkm: number;
  };
  comprehensionDistribution: Array<{
    key: ComprehensionKey;
    label: string;
    rangeLabel: string;
    count: number;
    percent: number;
  }>;
  analysisInsights: {
    classComprehensionRate: number;
    highCutoff: number;
    partialCutoff: number;
    hardestQuestionNumber: number | null;
    hardestQuestionPercent: number | null;
    easiestQuestionNumber: number | null;
    easiestQuestionPercent: number | null;
    misalignedCount: number;
    weakRevisionCount: number;
    empiricalCounts: {
      mudah: number;
      sedang: number;
      sulit: number;
    };
    canComputeDiscrimination: boolean;
    topMissingOverall: Array<{
      questionNumber: number;
      concept: string;
      count: number;
    }>;
  };
  studentRows: Array<{
    studentId: string;
    studentName: string;
    nisNip: string;
    percentageScore: number;
    passedKkm: boolean;
    comprehensionLevel: ComprehensionKey;
    comprehensionLabel: string;
    avgSubstancePercent: number | null;
    weakestQuestionNumber: number | null;
    weakestQuestionPercent: number | null;
    weakestIndicator: string;
    perQuestion: Array<{
      questionId: string;
      questionNumber: number;
      maxScore: number;
      finalScore: number;
      percent: number;
      isBlank: boolean;
    }>;
  }>;
  questionAnalysis: Array<{
    questionId: string;
    number: number;
    prompt: string;
    competencyIndicator: string;
    weight: number;
    difficulty: string;
    targetDifficultyNormalized: 'mudah' | 'sedang' | 'sulit';
    averagePercent: number;
    difficultyIndex: number;
    empiricalDifficulty: 'mudah' | 'sedang' | 'sulit' | 'belum_ada_data';
    empiricalDifficultyLabel: string;
    difficultyAlignment: 'sesuai' | 'lebih_sulit' | 'lebih_mudah' | 'belum_ada_data';
    discriminationIndex: number | null;
    discriminationLabel: string;
    stdDevPercent: number;
    emptyCount: number;
    belowKkmCount: number;
    needsRemedial: boolean;
    comprehensionCounts: Record<ComprehensionKey, number>;
    topMissingConcepts: Array<{ label: string; count: number }>;
  }>;
}

const TIER_TEXT_COLOR: Record<ComprehensionKey, string> = {
  sangat_paham: 'text-emerald-600 dark:text-emerald-400',
  paham: 'text-sky-600 dark:text-sky-400',
  cukup_paham: 'text-amber-600 dark:text-amber-400',
  perlu_bimbingan: 'text-rose-600 dark:text-rose-400',
};

const TIER_BAR_COLOR: Record<ComprehensionKey, string> = {
  sangat_paham: '#059669',
  paham: '#0284c7',
  cukup_paham: '#d97706',
  perlu_bimbingan: '#e11d48',
};

function targetDifficultyScore(level: 'mudah' | 'sedang' | 'sulit'): number {
  if (level === 'mudah') return 80;
  if (level === 'sedang') return 55;
  return 25;
}

function heatCellClass(pct: number, isBlank: boolean, highCutoff: number, kkm: number, partialCutoff: number): string {
  if (isBlank) return 'bg-slate-200/70 dark:bg-white/5 text-slate-500 dark:text-slate-400';
  if (pct >= highCutoff) return 'bg-emerald-500/20 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200';
  if (pct >= kkm) return 'bg-sky-500/20 dark:bg-sky-500/25 text-sky-800 dark:text-sky-200';
  if (pct >= partialCutoff) return 'bg-amber-500/20 dark:bg-amber-500/25 text-amber-800 dark:text-amber-200';
  return 'bg-rose-500/20 dark:bg-rose-500/25 text-rose-800 dark:text-rose-200';
}

export function ExamAnalysisPanel({
  report,
  darkMode,
}: {
  report: AnalysisReportShape;
  darkMode: boolean;
}) {
  const [subTab, setSubTab] = useState<'comprehension' | 'difficulty' | 'matrix'>('comprehension');
  const [studentTierFilter, setStudentTierFilter] = useState<'all' | ComprehensionKey>('all');
  const [questionFilter, setQuestionFilter] = useState<'all' | 'sulit' | 'sedang' | 'mudah' | 'revisi'>('all');

  const insights = report.analysisInsights;

  const filteredStudents = useMemo(() => {
    const list =
      studentTierFilter === 'all'
        ? report.studentRows
        : report.studentRows.filter((s) => s.comprehensionLevel === studentTierFilter);
    return [...list].sort((a, b) => a.percentageScore - b.percentageScore);
  }, [report.studentRows, studentTierFilter]);

  const filteredQuestions = useMemo(() => {
    if (questionFilter === 'all') return report.questionAnalysis;
    if (questionFilter === 'revisi') {
      return report.questionAnalysis.filter(
        (q) =>
          q.difficultyAlignment !== 'sesuai' ||
          (q.discriminationIndex !== null && q.discriminationIndex < 0.2)
      );
    }
    return report.questionAnalysis.filter((q) => q.empiricalDifficulty === questionFilter);
  }, [report.questionAnalysis, questionFilter]);

  if (report.studentRows.length === 0) {
    return (
      <div className="rounded-3xl ios-glass p-8 text-center space-y-2">
        <Brain className="w-8 h-8 mx-auto text-slate-400" />
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          Belum Ada Data untuk Dianalisis
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Tingkat pemahaman siswa dan tingkat kesulitan soal akan muncul otomatis setelah siswa mengumpulkan jawaban dan koreksi dijalankan.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Quick Diagnostic Summary */}
      <div className="rounded-3xl ios-glass p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Analisa Pemahaman Siswa &amp; Kesulitan Soal
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dihitung otomatis dari nilai akhir per soal, Indeks Kesukaran (P), dan Daya Pembeda (D)
              </p>
            </div>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl ios-glass-subtle shrink-0">
            {[
              { id: 'comprehension' as const, label: 'Pemahaman Siswa', Icon: Users },
              { id: 'difficulty' as const, label: 'Kesulitan Soal', Icon: Target },
              { id: 'matrix' as const, label: 'Peta Penguasaan', Icon: Grid3X3 },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl ios-press whitespace-nowrap shrink-0 ${
                  subTab === id
                    ? 'bg-sky-600 dark:bg-sky-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 4 Compact Real Diagnostic Highlights */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200/60 dark:border-white/10">
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Pemahaman Kelas
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400">
              {insights.classComprehensionRate}%
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Paham &amp; Sangat Paham
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Soal Tersulit
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {insights.hardestQuestionNumber !== null ? `#${insights.hardestQuestionNumber}` : '-'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {insights.hardestQuestionPercent !== null
                ? `Rata-rata ${insights.hardestQuestionPercent}%`
                : 'Belum ada data'}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Soal Termudah
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {insights.easiestQuestionNumber !== null ? `#${insights.easiestQuestionNumber}` : '-'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {insights.easiestQuestionPercent !== null
                ? `Rata-rata ${insights.easiestQuestionPercent}%`
                : 'Belum ada data'}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Perlu Evaluasi Soal
            </p>
            <p className="text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {insights.misalignedCount}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {insights.canComputeDiscrimination
                ? `Beda target · ${insights.weakRevisionCount} D rendah`
                : 'Beda dengan target guru'}
            </p>
          </div>
        </div>
      </div>

      {/* TAB 1: STUDENT COMPREHENSION ANALYSIS */}
      {subTab === 'comprehension' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-break-inside-avoid">
            <div className="lg:col-span-5 rounded-3xl ios-glass p-5 space-y-3">
              <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                Distribusi Tingkat Pemahaman
              </h5>
              <ChartCanvas
                type="doughnut"
                labels={report.comprehensionDistribution.map((d) => `${d.label} (${d.count})`)}
                datasets={[
                  {
                    label: 'Jumlah Siswa',
                    data: report.comprehensionDistribution.map((d) => d.count),
                    backgroundColor: report.comprehensionDistribution.map((d) => TIER_BAR_COLOR[d.key]),
                    borderWidth: 0,
                  },
                ]}
                darkMode={darkMode}
                height={210}
              />
            </div>

            <div className="lg:col-span-7 rounded-3xl ios-glass p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                  Kategori Penguasaan Materi
                </h5>
                <div className="space-y-3">
                  {report.comprehensionDistribution.map((tier) => (
                    <div key={tier.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {tier.label}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            · {tier.rangeLabel}
                          </span>
                        </span>
                        <span className={`font-mono tabular-nums font-bold ${TIER_TEXT_COLOR[tier.key]}`}>
                          {tier.count} siswa ({tier.percent}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-200/70 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.max(0, tier.percent))}%`,
                            backgroundColor: TIER_BAR_COLOR[tier.key],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {insights.topMissingOverall.length > 0 && (
                <div className="pt-3 border-t border-slate-200/60 dark:border-white/10 space-y-1.5">
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Konsep yang Paling Sering Terlewat
                  </p>
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {insights.topMissingOverall.map((m, idx) => (
                      <li key={`${m.questionNumber}-${idx}`} className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="font-mono font-bold text-amber-600 dark:text-amber-400 mr-1.5">
                            #{m.questionNumber}
                          </span>
                          <span>{m.concept}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                          {m.count}x
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-3xl ios-glass overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                Profil Pemahaman Per Siswa
              </h5>
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl ios-glass-subtle">
                {[
                  { id: 'all' as const, label: 'Semua' },
                  { id: 'perlu_bimbingan' as const, label: 'Perlu Bimbingan' },
                  { id: 'cukup_paham' as const, label: 'Cukup' },
                  { id: 'paham' as const, label: 'Paham' },
                  { id: 'sangat_paham' as const, label: 'Sangat Paham' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStudentTierFilter(opt.id)}
                    className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-xl ios-press whitespace-nowrap ${
                      studentTierFilter === opt.id
                        ? 'bg-sky-600 dark:bg-sky-500 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Siswa</th>
                    <th className="px-4 py-3 font-semibold text-right">Nilai %</th>
                    <th className="px-4 py-3 font-semibold text-right">Substansi AI</th>
                    <th className="px-4 py-3 font-semibold">Tingkat Pemahaman</th>
                    <th className="px-5 py-3 font-semibold">Fokus Perbaikan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-xs text-slate-500">
                        Tidak ada siswa pada kategori ini.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((stu) => (
                      <tr key={stu.studentId} className="hover:bg-white/40 dark:hover:bg-white/5">
                        <td className="px-5 py-3">
                          <span className="font-mono text-xs text-slate-500 mr-2">{stu.nisNip}</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {stu.studentName}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                          {stu.percentageScore}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                          {stu.avgSubstancePercent !== null ? `${stu.avgSubstancePercent}%` : '-'}
                        </td>
                        <td className={`px-4 py-3 text-xs font-bold ${TIER_TEXT_COLOR[stu.comprehensionLevel]}`}>
                          {stu.comprehensionLabel}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {stu.weakestQuestionNumber !== null ? (
                            <span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                Soal #{stu.weakestQuestionNumber}
                              </span>{' '}
                              ({stu.weakestQuestionPercent}%)
                              {stu.weakestIndicator ? ` · ${stu.weakestIndicator}` : ''}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ITEM DIFFICULTY & DISCRIMINATION ANALYSIS */}
      {subTab === 'difficulty' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-break-inside-avoid">
            <div className="lg:col-span-8 rounded-3xl ios-glass p-5 space-y-3">
              <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                Rata-rata Capaian (%) vs Perkiraan Target Kesulitan Guru
              </h5>
              <ChartCanvas
                type="bar"
                labels={report.questionAnalysis.map((q) => `#${q.number}`)}
                datasets={[
                  {
                    label: 'Capaian Aktual (%)',
                    data: report.questionAnalysis.map((q) => q.averagePercent),
                    backgroundColor: report.questionAnalysis.map((q) =>
                      q.empiricalDifficulty === 'sulit'
                        ? '#e11d48'
                        : q.empiricalDifficulty === 'sedang'
                        ? '#d97706'
                        : '#059669'
                    ),
                  },
                  {
                    label: 'Acuan Target Guru (%)',
                    data: report.questionAnalysis.map((q) =>
                      targetDifficultyScore(q.targetDifficultyNormalized)
                    ),
                    backgroundColor: darkMode ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.3)',
                  },
                ]}
                darkMode={darkMode}
                height={230}
                maxY={100}
              />
            </div>

            <div className="lg:col-span-4 rounded-3xl ios-glass p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                  Sebaran Kesulitan Aktual
                </h5>
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Mudah (P ≥ 0.71)
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {insights.empiricalCounts.mudah} soal
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      Sedang (P 0.31–0.70)
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {insights.empiricalCounts.sedang} soal
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-rose-600 dark:text-rose-400">
                      Sulit (P &lt; 0.31)
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {insights.empiricalCounts.sulit} soal
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/60 dark:border-white/10 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                  <HelpCircle className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Cara Membaca Indeks</span>
                </p>
                <p>
                  <span className="font-semibold">Indeks P</span> menunjukkan proporsi skor rata-rata (0.00–1.00): makin kecil, makin sulit soal tersebut.
                </p>
                <p>
                  <span className="font-semibold">Daya Pembeda (D)</span> membandingkan 27% siswa skor tertinggi vs 27% terendah (min. 4 peserta).
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl ios-glass overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                Analisis Kualitas &amp; Kesulitan Per Soal
              </h5>
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl ios-glass-subtle">
                {[
                  { id: 'all' as const, label: 'Semua' },
                  { id: 'sulit' as const, label: 'Sulit' },
                  { id: 'sedang' as const, label: 'Sedang' },
                  { id: 'mudah' as const, label: 'Mudah' },
                  { id: 'revisi' as const, label: 'Perlu Evaluasi' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setQuestionFilter(opt.id)}
                    className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-xl ios-press whitespace-nowrap ${
                      questionFilter === opt.id
                        ? 'bg-sky-600 dark:bg-sky-500 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Soal &amp; Indikator</th>
                    <th className="px-3 py-3 font-semibold text-right">Indeks P</th>
                    <th className="px-3 py-3 font-semibold">Kesulitan Aktual</th>
                    <th className="px-3 py-3 font-semibold">Target vs Realitas</th>
                    <th className="px-3 py-3 font-semibold text-right">Daya Pembeda (D)</th>
                    <th className="px-3 py-3 font-semibold text-right">Kosong / Remedial</th>
                    <th className="px-5 py-3 font-semibold">Poin Terlewat Terbanyak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {filteredQuestions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-6 text-center text-xs text-slate-500">
                        Tidak ada soal pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredQuestions.map((q) => (
                      <tr key={q.questionId} className="hover:bg-white/40 dark:hover:bg-white/5 align-top">
                        <td className="px-5 py-3 min-w-[210px] max-w-[300px]">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            Soal #{q.number} · Bobot {q.weight}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5">
                            {q.competencyIndicator || q.prompt}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-xs">
                          {q.difficultyIndex.toFixed(2)}
                          <p className="text-[11px] font-normal text-slate-500">{q.averagePercent}%</p>
                        </td>
                        <td className="px-3 py-3 text-xs font-bold whitespace-nowrap">
                          <span
                            className={
                              q.empiricalDifficulty === 'sulit'
                                ? 'text-rose-600 dark:text-rose-400'
                                : q.empiricalDifficulty === 'sedang'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {q.empiricalDifficultyLabel}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-xs whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            {q.difficultyAlignment === 'sesuai' ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="text-emerald-700 dark:text-emerald-300">Sesuai</span>
                              </>
                            ) : (
                              <>
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span className="text-amber-700 dark:text-amber-300">
                                  {q.difficultyAlignment === 'lebih_sulit' ? 'Lebih Sulit' : 'Lebih Mudah'}
                                </span>
                              </>
                            )}
                          </span>
                          <p className="text-[11px] text-slate-500 mt-0.5">Target: {q.difficulty}</p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                          <span
                            className={
                              q.discriminationIndex === null
                                ? 'text-slate-400'
                                : q.discriminationIndex < 0.2
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : 'font-bold text-slate-900 dark:text-white'
                            }
                          >
                            {q.discriminationIndex !== null ? q.discriminationIndex.toFixed(2) : '-'}
                          </span>
                          <p className="font-sans text-[11px] text-slate-500 mt-0.5">
                            {q.discriminationLabel}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                          {q.emptyCount} / {q.belowKkmCount}
                          <p className="font-sans text-[11px] text-slate-500 mt-0.5">
                            σ {q.stdDevPercent}%
                          </p>
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300 min-w-[180px] max-w-[260px]">
                          {q.topMissingConcepts.length > 0 ? (
                            <ul className="space-y-1">
                              {q.topMissingConcepts.map((mc, i) => (
                                <li key={i} className="leading-snug">
                                  • {mc.label}{' '}
                                  <span className="font-mono text-slate-400">({mc.count}x)</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: STUDENT x QUESTION MASTERY MATRIX (HEATMAP) */}
      {subTab === 'matrix' && (
        <div className="rounded-3xl ios-glass overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-sm font-bold text-slate-900 dark:text-white">
                Peta Penguasaan Siswa × Soal (%)
              </h5>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hijau: Sangat Paham (≥{insights.highCutoff}%) · Biru: Paham (≥{report.exam.kkm}%) · Kuning: Cukup (≥{insights.partialCutoff}%) · Merah: Perlu Bimbingan (&lt;{insights.partialCutoff}%)
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                <tr>
                  <th className="px-4 py-3 font-semibold sticky left-0 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
                    Siswa
                  </th>
                  {report.questionAnalysis.map((q) => (
                    <th key={q.questionId} className="px-2 py-3 font-semibold text-center whitespace-nowrap">
                      <div>#{q.number}</div>
                      <div className="font-mono text-[10px] font-normal text-slate-400">
                        P {q.difficultyIndex.toFixed(2)}
                      </div>
                    </th>
                  ))}
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Total %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                {[...report.studentRows]
                  .sort((a, b) => b.percentageScore - a.percentageScore)
                  .map((stu) => (
                    <tr key={stu.studentId}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap sticky left-0 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md">
                        {stu.studentName}
                      </td>
                      {report.questionAnalysis.map((q) => {
                        const cell = stu.perQuestion.find((pq) => pq.questionId === q.questionId);
                        const pct = cell ? cell.percent : 0;
                        const blank = !cell || cell.isBlank;
                        return (
                          <td key={q.questionId} className="px-1.5 py-2 text-center">
                            <span
                              title={`Soal #${q.number}: ${blank ? 'Kosong' : `${cell?.finalScore}/${cell?.maxScore} (${pct}%)`}`}
                              className={`inline-flex items-center justify-center min-w-[46px] h-8 rounded-lg font-mono tabular-nums font-bold ${heatCellClass(
                                pct,
                                blank,
                                insights.highCutoff,
                                report.exam.kkm,
                                insights.partialCutoff
                              )}`}
                            >
                              {blank ? '—' : `${Math.round(pct)}%`}
                            </span>
                          </td>
                        );
                      })}
                      <td
                        className={`px-4 py-2.5 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                          TIER_TEXT_COLOR[stu.comprehensionLevel]
                        }`}
                      >
                        {stu.percentageScore}%
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
