import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  CloudOff,
  Eye,
  FileText,
  KeyRound,
  Maximize2,
  Minimize2,
  Play,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sigma,
  Target,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.ts';
import { ChartCanvas } from './ChartCanvas.tsx';
import { SymbolKeyboard, insertTextAtCursor } from './SymbolKeyboard.tsx';
import { StudentMaterialsView } from './StudentMaterialsView.tsx';
import type { EnrichedMaterial } from './MaterialsManager.tsx';
import type { ConfirmDialogState } from './ToastAndModal.tsx';
import type { ExamAttempt, IntegrityViolationType, PublicUser, Question } from '../../shared/types.ts';

interface StudentExamListItem {
  id: string;
  title: string;
  examType: string;
  subjectName: string;
  className: string;
  teacherName: string;
  durationMinutes: number;
  questionCount: number;
  useToken: boolean;
  kkm: number;
  status: string;
  startAt?: string;
  endAt?: string;
  shuffleQuestions?: boolean;
  autoSchedule?: boolean;
  myAttempt: ExamAttempt | null;
  myResult: {
    percentageScore: number;
    passedKkm: boolean;
  } | null;
}

interface ActiveExamSession {
  exam: {
    id: string;
    title: string;
    examType: string;
    durationMinutes: number;
    kkm: number;
  };
  attempt: ExamAttempt;
  remainingSeconds: number;
  questions: Question[];
}

interface StudentResultRow {
  attemptId: string;
  examId: string;
  examTitle: string;
  examType: string;
  subjectId: string;
  subjectName: string;
  kkm: number;
  submittedAt: string | null;
  status: string;
  isPublished: boolean;
  result: {
    totalFinalScore: number;
    maxPossibleScore: number;
    percentageScore: number;
    passedKkm: boolean;
  } | null;
  details: Array<{
    questionNumber: number;
    prompt: string;
    maxScore: number;
    answerText: string;
    finalScore: number;
    improvementFeedback: string;
    teacherNotes: string;
    correctParts: string[];
    missingParts: string[];
  }>;
}

function formatTimer(totalSec: number): string {
  const s = Math.max(0, totalSec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const MAX_TAB_LEAVE_STRIKES = 5;

export function StudentPortal({
  user,
  activeTab,
  darkMode,
  onNotify,
  onAskConfirm,
  onExamLockChange,
  initialMaterialSubjectId,
  onOpenMaterials,
}: {
  user: PublicUser;
  activeTab: string;
  darkMode: boolean;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onAskConfirm: (cfg: ConfirmDialogState) => void;
  onExamLockChange?: (locked: boolean) => void;
  initialMaterialSubjectId?: string;
  onOpenMaterials?: (subjectId: string) => void;
}) {
  const [exams, setExams] = useState<StudentExamListItem[]>([]);
  const [results, setResults] = useState<StudentResultRow[]>([]);
  const [materials, setMaterials] = useState<EnrichedMaterial[]>([]);
  const [loading, setLoading] = useState(true);

  const [preStartExam, setPreStartExam] = useState<StudentExamListItem | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [agreedToRules, setAgreedToRules] = useState(false);

  const [session, setSession] = useState<ActiveExamSession | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [lastSavedLabel, setLastSavedLabel] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  const [violationCount, setViolationCount] = useState(0);
  const [tabLeaveCount, setTabLeaveCount] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [violationWarning, setViolationWarning] = useState<{
    severity: 'critical' | 'warning';
    title: string;
    ruleBroken: string;
    message: string;
    leaves: number;
    totalViolations: number;
  } | null>(null);
  const [forcedSubmitNotice, setForcedSubmitNotice] = useState<{
    examTitle: string;
    leaves: number;
    totalViolations: number;
  } | null>(null);

  const [selectedResult, setSelectedResult] = useState<StudentResultRow | null>(null);
  const [zoomImage, setZoomImage] = useState<{ url: string; caption?: string } | null>(null);
  const [showSymbols, setShowSymbols] = useState(false);

  const answerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const answersRef = useRef(answersMap);
  answersRef.current = answersMap;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const autoSubmitTriggeredRef = useRef(false);
  const submittingRef = useRef(false);
  submittingRef.current = submitting;
  const tabLeaveCountRef = useRef(tabLeaveCount);
  tabLeaveCountRef.current = tabLeaveCount;
  const violationCountRef = useRef(violationCount);
  violationCountRef.current = violationCount;
  const lastLeaveTsRef = useRef(0);
  const lastBlockedAlertTsRef = useRef(0);
  const wasFullscreenRef = useRef(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [exRes, resRes, matRes] = await Promise.all([
        apiRequest<{ exams: StudentExamListItem[] }>('/api/exams'),
        apiRequest<{ results: StudentResultRow[] }>('/api/student/results'),
        apiRequest<{ materials: EnrichedMaterial[] }>('/api/materials'),
      ]);
      setExams(exRes.exams);
      setResults(resRes.results);
      setMaterials(matRes.materials);
    } catch (err) {
      onNotify('error', 'Gagal memuat data', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const [clockNow, setClockNow] = useState(() => Date.now());
  const hasFutureScheduledExam = exams.some((ex) => {
    if (!ex.autoSchedule || !ex.startAt) return false;
    const ms = Date.parse(ex.startAt);
    return Number.isFinite(ms) && ms > clockNow;
  });

  useEffect(() => {
    if (!hasFutureScheduledExam) return;
    const timer = window.setInterval(() => {
      setClockNow(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [hasFutureScheduledExam]);

  const draftStorageKey = (attemptId: string) => `evaluaai_draft_${attemptId}`;

  const startOrResumeExam = async (exam: StudentExamListItem, tokenCode?: string) => {
    try {
      const data = await apiRequest<{
        exam: ActiveExamSession['exam'];
        attempt: ExamAttempt;
        remainingSeconds: number;
        questions: Question[];
        answers: Array<{ questionId: string; answerText: string }>;
      }>(`/api/student/exams/${exam.id}/start`, {
        method: 'POST',
        body: JSON.stringify({ tokenCode: tokenCode || '' }),
      });

      const initialMap: Record<string, string> = {};
      for (const a of data.answers) {
        initialMap[a.questionId] = a.answerText;
      }

      try {
        const cached = sessionStorage.getItem(draftStorageKey(data.attempt.id));
        if (cached) {
          const parsed = JSON.parse(cached) as Record<string, string>;
          for (const [qId, text] of Object.entries(parsed)) {
            if (text && (!initialMap[qId] || text.length >= initialMap[qId].length)) {
              initialMap[qId] = text;
            }
          }
        }
      } catch {
        // Ignore storage errors
      }

      autoSubmitTriggeredRef.current = false;
      setAnswersMap(initialMap);
      setCurrentIdx(0);
      setSecondsLeft(data.remainingSeconds);
      setViolationCount(data.attempt.violationCount ?? 0);
      setTabLeaveCount(data.attempt.tabLeaveCount ?? 0);
      setViolationWarning(null);
      setForcedSubmitNotice(null);
      setSession({
        exam: data.exam,
        attempt: data.attempt,
        remainingSeconds: data.remainingSeconds,
        questions: data.questions,
      });
      setPreStartExam(null);
      setTokenInput('');
      setAgreedToRules(false);
      setSaveState('saved');

      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          void document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch {
        // Ignore fullscreen restriction
      }
    } catch (err) {
      onNotify('error', 'Gagal memulai', err instanceof Error ? err.message : undefined);
    }
  };

  const syncAnswerToServer = useCallback(async (attemptId: string, questionId: string, answerText: string) => {
    setSaveState('saving');
    try {
      const res = await apiRequest<{ savedAt: string }>(`/api/student/attempts/${attemptId}/autosave`, {
        method: 'PUT',
        body: JSON.stringify({ questionId, answerText }),
      });
      setSaveState('saved');
      setLastSavedLabel(new Date(res.savedAt).toLocaleTimeString('id-ID'));
    } catch {
      setSaveState('offline');
    }
  }, []);

  useEffect(() => {
    if (!session) return;
    const q = session.questions[currentIdx];
    if (!q) return;
    const text = answersMap[q.id] ?? '';

    try {
      sessionStorage.setItem(draftStorageKey(session.attempt.id), JSON.stringify(answersMap));
    } catch {
      // Ignore quota errors
    }

    const timer = setTimeout(() => {
      void syncAnswerToServer(session.attempt.id, q.id, text);
    }, 900);
    return () => clearTimeout(timer);
  }, [answersMap, currentIdx, session, syncAnswerToServer]);

  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      const q = sessionRef.current?.questions[currentIdx];
      if (!q || !sessionRef.current) return;
      void syncAnswerToServer(sessionRef.current.attempt.id, q.id, answersRef.current[q.id] ?? '');
    }, 15000);
    return () => clearInterval(interval);
  }, [session, currentIdx, syncAnswerToServer]);

  const submitExamFinal = useCallback(
    async (autoSubmitted: boolean) => {
      const active = sessionRef.current;
      if (!active || submitting) return;
      setSubmitting(true);
      try {
        await apiRequest(`/api/student/attempts/${active.attempt.id}/submit`, {
          method: 'POST',
          body: JSON.stringify({
            answers: answersRef.current,
            autoSubmitted,
          }),
        });
        try {
          sessionStorage.removeItem(draftStorageKey(active.attempt.id));
        } catch {
          // Ignore
        }
        setSession(null);
        setViolationWarning(null);
        try {
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen().catch(() => {});
          }
        } catch {
          // Ignore
        }
        onNotify(
          'success',
          autoSubmitted ? 'Dikumpulkan Otomatis' : 'Jawaban Terkirim',
          'Menunggu koreksi & publikasi guru.'
        );
        await loadData();
      } catch (err) {
        onNotify('error', 'Gagal mengumpulkan', err instanceof Error ? err.message : undefined);
      } finally {
        setSubmitting(false);
      }
    },
    [loadData, onNotify, submitting]
  );

  useEffect(() => {
    onExamLockChange?.(Boolean(session));
    return () => {
      onExamLockChange?.(false);
    };
  }, [session, onExamLockChange]);

  const recordViolation = useCallback(
    (
      type: IntegrityViolationType,
      detail: string,
      options?: { isLeave?: boolean; toastMessage?: string }
    ) => {
      const active = sessionRef.current;
      if (!active || submittingRef.current || autoSubmitTriggeredRef.current) return;

      const now = Date.now();
      if (options?.isLeave) {
        if (now - lastLeaveTsRef.current < 1500) return;
        lastLeaveTsRef.current = now;
      }

      const nextTotal = violationCountRef.current + 1;
      const nextLeaves = options?.isLeave ? tabLeaveCountRef.current + 1 : tabLeaveCountRef.current;
      violationCountRef.current = nextTotal;
      tabLeaveCountRef.current = nextLeaves;
      setViolationCount(nextTotal);
      setTabLeaveCount(nextLeaves);

      void apiRequest<{ violationCount: number; tabLeaveCount: number }>(
        `/api/student/attempts/${active.attempt.id}/violation`,
        {
          method: 'POST',
          body: JSON.stringify({ type, detail }),
        }
      ).catch(() => {});

      if (options?.isLeave) {
        if (nextLeaves >= MAX_TAB_LEAVE_STRIKES) {
          autoSubmitTriggeredRef.current = true;
          setViolationWarning(null);
          setForcedSubmitNotice({
            examTitle: active.exam.title,
            leaves: nextLeaves,
            totalViolations: nextTotal,
          });
          onNotify('error', 'Batas Keluar Terlampaui', 'Ujian dikumpulkan otomatis.');
          void submitExamFinal(true);
        } else {
          setViolationWarning({
            severity: 'critical',
            title: 'Peringatan Meninggalkan Ujian!',
            ruleBroken: 'Larangan Pindah Tab / Keluar Layar Penuh',
            message: `${detail} Sisa toleransi keluar halaman: ${MAX_TAB_LEAVE_STRIKES - nextLeaves} kali lagi sebelum ujian dikumpulkan otomatis.`,
            leaves: nextLeaves,
            totalViolations: nextTotal,
          });
        }
      } else if (now - lastBlockedAlertTsRef.current >= 1200) {
        lastBlockedAlertTsRef.current = now;
        const ruleLabel =
          type === 'copy_attempt'
            ? 'Larangan Menyalin Soal/Teks (Copy)'
            : type === 'paste_attempt'
            ? 'Larangan Menempel Teks (Paste/Drop)'
            : type === 'cut_attempt'
            ? 'Larangan Memotong Teks (Cut)'
            : type === 'context_menu'
            ? 'Menu Klik Kanan Dinonaktifkan'
            : 'Pintasan Browser / Pengembang Diblokir';

        onNotify('error', 'Pelanggaran Terdeteksi', options?.toastMessage || detail);
        setViolationWarning({
          severity: 'warning',
          title: 'Peringatan Pelanggaran Integritas',
          ruleBroken: ruleLabel,
          message: `${detail} Aksi ini diblokir oleh sistem dan dicatat dalam laporan pengawasan Guru.`,
          leaves: nextLeaves,
          totalViolations: nextTotal,
        });
      }
    },
    [onNotify, submitExamFinal]
  );

  useEffect(() => {
    if (!session) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (submittingRef.current || autoSubmitTriggeredRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        recordViolation('tab_leave', 'Berpindah tab atau meminimalkan jendela.', { isLeave: true });
      }
    };

    const handleWindowBlur = () => {
      if (document.visibilityState === 'hidden') return;
      recordViolation('tab_leave', 'Fokus keluar dari halaman ujian.', { isLeave: true });
    };

    const handleFullscreenChange = () => {
      const currentlyFs = Boolean(document.fullscreenElement);
      setIsFullscreen(currentlyFs);
      if (wasFullscreenRef.current && !currentlyFs && sessionRef.current && !submittingRef.current) {
        recordViolation('fullscreen_exit', 'Keluar dari mode layar penuh.', { isLeave: true });
      }
      wasFullscreenRef.current = currentlyFs;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const hasModifier = e.ctrlKey || e.metaKey;
      if (
        (hasModifier && ['c', 'v', 'x', 'u', 's', 'p'].includes(key)) ||
        (hasModifier && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        e.key === 'F12' ||
        e.key === 'PrintScreen'
      ) {
        e.preventDefault();
        e.stopPropagation();
        const label = e.key === 'PrintScreen' ? 'PrintScreen' : `${hasModifier ? 'Ctrl+' : ''}${e.key.toUpperCase()}`;
        recordViolation(
          key === 'c'
            ? 'copy_attempt'
            : key === 'v'
            ? 'paste_attempt'
            : key === 'x'
            ? 'cut_attempt'
            : 'shortcut_blocked',
          `Pintasan ${label} diblokir.`,
          { toastMessage: `Pintasan ${label} diblokir.` }
        );
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [session, recordViolation]);

  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen().catch(() => {
          onNotify('info', 'Layar penuh dibatasi browser');
        });
      } else if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!session) return;
    const tick = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (!autoSubmitTriggeredRef.current) {
            autoSubmitTriggeredRef.current = true;
            void submitExamFinal(true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [session, submitExamFinal]);

  // =========================================================================
  // ACTIVE EXAM INTERFACE (iOS Glassy + Locked)
  // =========================================================================
  if (session) {
    const activeQ = session.questions[currentIdx];
    const currentText = activeQ ? answersMap[activeQ.id] ?? '' : '';
    const wordCount = currentText.trim() ? currentText.trim().split(/\s+/).length : 0;
    const answeredCount = session.questions.filter((q) => (answersMap[q.id] ?? '').trim().length > 0).length;

    const blockClipboardAction = (
      e: React.ClipboardEvent | React.MouseEvent | React.DragEvent,
      type: IntegrityViolationType,
      label: string
    ) => {
      e.preventDefault();
      recordViolation(type, `Percobaan ${label}.`, {
        toastMessage: `${label} dinonaktifkan.`,
      });
    };

    return (
      <div
        className="space-y-4 sm:space-y-6 select-none"
        onCopy={(e) => blockClipboardAction(e, 'copy_attempt', 'Copy')}
        onCut={(e) => blockClipboardAction(e, 'cut_attempt', 'Cut')}
        onPaste={(e) => blockClipboardAction(e, 'paste_attempt', 'Paste')}
        onContextMenu={(e) => blockClipboardAction(e, 'context_menu', 'Klik kanan')}
        onDragStart={(e) => e.preventDefault()}
        onDrop={(e) => blockClipboardAction(e, 'paste_attempt', 'Drop')}
      >
        {/* Top Glass Exam Bar */}
        <div className="rounded-3xl ios-glass p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                {session.exam.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {user.name} · {user.nisNip}
              </p>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* Autosave icon */}
              <div
                title={saveState === 'saved' ? `Tersimpan ${lastSavedLabel}` : saveState === 'saving' ? 'Menyimpan...' : 'Offline'}
                className="w-10 h-10 rounded-2xl ios-glass-subtle flex items-center justify-center"
              >
                {saveState === 'offline' ? (
                  <CloudOff className="w-4 h-4 text-rose-500" />
                ) : (
                  <CloudCheck
                    className={`w-4 h-4 ${
                      saveState === 'saving' ? 'text-amber-500 animate-pulse' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                )}
              </div>

              {/* Fullscreen icon */}
              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
                aria-label="Layar Penuh"
                className="w-10 h-10 rounded-2xl ios-glass-subtle flex items-center justify-center ios-press"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>

              {/* Integrity counter */}
              <div
                title={`Peringatan keluar ${tabLeaveCount}/${MAX_TAB_LEAVE_STRIKES}`}
                className={`h-10 px-3 rounded-2xl ios-glass-subtle inline-flex items-center gap-1.5 font-mono text-xs font-bold tabular-nums ${
                  tabLeaveCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-teal-700 dark:text-teal-400'
                }`}
              >
                {tabLeaveCount > 0 ? <ShieldAlert className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                <span>
                  {tabLeaveCount}/{MAX_TAB_LEAVE_STRIKES}
                </span>
              </div>

              {/* Timer */}
              <div
                className={`h-10 px-3.5 rounded-2xl inline-flex items-center gap-1.5 font-mono text-sm sm:text-base font-bold tabular-nums ${
                  secondsLeft < 300
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                    : 'ios-glass-subtle text-slate-900 dark:text-white'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{formatTimer(secondsLeft)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Active Exam Integrity Status Bar */}
        <div
          className={`rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            violationCount > 0
              ? 'bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300'
              : 'ios-glass-subtle text-slate-600 dark:text-slate-300'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {violationCount > 0 ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            )}
            <span className="font-medium">
              {violationCount > 0
                ? `Peringatan: ${violationCount} pelanggaran integritas tercatat ke Guru. Dilarang copy-paste, klik kanan, atau pindah tab.`
                : 'Pengawasan aktif · Dilarang copy-paste, klik kanan, pintasan keyboard, atau meninggalkan halaman ujian.'}
            </span>
          </div>
          <span className="font-mono font-bold tabular-nums shrink-0">
            Batas keluar: {tabLeaveCount}/{MAX_TAB_LEAVE_STRIKES}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Question Workspace */}
          <div className="lg:col-span-8 rounded-3xl ios-glass p-5 sm:p-7">
            {activeQ ? (
              <>
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/60 dark:border-white/10">
                  <span className="text-sm font-bold text-sky-600 dark:text-sky-400">
                    Soal {activeQ.number}/{session.questions.length}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {activeQ.weight} poin · {activeQ.difficulty}
                  </span>
                </div>

                <p className="mt-5 text-base font-medium text-slate-900 dark:text-slate-100 leading-relaxed select-none">
                  {activeQ.prompt}
                </p>

                {activeQ.imageUrl && (
                  <div className="mt-4 rounded-2xl ios-glass-subtle p-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {activeQ.imageCaption || `Gambar #${activeQ.number}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setZoomImage({
                            url: activeQ.imageUrl!,
                            caption: activeQ.imageCaption || `Gambar #${activeQ.number}`,
                          })
                        }
                        aria-label="Perbesar Gambar"
                        className="w-8 h-8 rounded-xl ios-glass-subtle inline-flex items-center justify-center ios-press"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex justify-center">
                      <img
                        src={activeQ.imageUrl}
                        alt={activeQ.imageCaption || `Gambar Soal #${activeQ.number}`}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        onClick={() =>
                          setZoomImage({
                            url: activeQ.imageUrl!,
                            caption: activeQ.imageCaption || `Gambar #${activeQ.number}`,
                          })
                        }
                        className="max-h-64 w-auto rounded-xl object-contain cursor-zoom-in"
                      />
                    </div>
                  </div>
                )}

                <div className="mt-5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Jawaban</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setShowSymbols((s) => !s)}
                        aria-expanded={showSymbols}
                        className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl ios-press ${
                          showSymbols
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'ios-glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
                        }`}
                      >
                        <Sigma className="w-3.5 h-3.5" />
                        <span>Simbol</span>
                      </button>
                      <span className="text-xs font-mono tabular-nums text-slate-500">{wordCount} kata</span>
                    </div>
                  </div>

                  <SymbolKeyboard
                    open={showSymbols}
                    onClose={() => setShowSymbols(false)}
                    onInsert={(sym) =>
                      insertTextAtCursor(answerTextareaRef.current, currentText, sym, (next) =>
                        setAnswersMap((prev) => ({ ...prev, [activeQ.id]: next }))
                      )
                    }
                  />

                  <textarea
                    ref={answerTextareaRef}
                    rows={8}
                    value={currentText}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) =>
                      setAnswersMap((prev) => ({ ...prev, [activeQ.id]: e.target.value }))
                    }
                    onCopy={(e) => blockClipboardAction(e, 'copy_attempt', 'Copy')}
                    onCut={(e) => blockClipboardAction(e, 'cut_attempt', 'Cut')}
                    onPaste={(e) => blockClipboardAction(e, 'paste_attempt', 'Paste')}
                    onContextMenu={(e) => blockClipboardAction(e, 'context_menu', 'Klik kanan')}
                    onDrop={(e) => blockClipboardAction(e, 'paste_attempt', 'Drop')}
                    placeholder="Ketik jawaban langsung..."
                    className="w-full p-4 text-sm leading-relaxed rounded-2xl ios-input text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 select-text"
                  />
                </div>

                <div className="mt-5 pt-4 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => i - 1)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-2xl ios-glass-subtle disabled:opacity-40 ios-press"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Kembali</span>
                  </button>

                  {currentIdx < session.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentIdx((i) => i + 1)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
                    >
                      <span>Lanjut</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: 'Kirim Jawaban?',
                          description: `Terjawab ${answeredCount} dari ${session.questions.length} soal.`,
                          confirmLabel: 'Kirim',
                          onConfirm: () => submitExamFinal(false),
                        })
                      }
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white ios-press"
                    >
                      <Send className="w-4 h-4" />
                      <span>Kirim</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">Belum ada soal.</p>
            )}
          </div>

          {zoomImage && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4"
              onClick={() => setZoomImage(null)}
            >
              <div
                className="max-w-4xl w-full rounded-3xl ios-glass-bar p-4 space-y-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold truncate">{zoomImage.caption}</span>
                  <button
                    type="button"
                    onClick={() => setZoomImage(null)}
                    aria-label="Tutup"
                    className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex justify-center bg-slate-950/80 rounded-2xl p-2">
                  <img
                    src={zoomImage.url}
                    alt={zoomImage.caption || 'Gambar soal'}
                    referrerPolicy="no-referrer"
                    className="max-h-[75vh] w-auto object-contain rounded-xl"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Question Navigator Sidebar */}
          <aside className="lg:col-span-4 rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Nomor Soal</h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {answeredCount}/{session.questions.length}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-5 gap-2">
              {session.questions.map((q, idx) => {
                const isAnswered = (answersMap[q.id] ?? '').trim().length > 0;
                const isCurrent = idx === currentIdx;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIdx(idx)}
                    className={`min-h-[44px] rounded-2xl font-mono text-sm font-bold tabular-nums ios-press ${
                      isCurrent
                        ? 'bg-sky-600 text-white shadow-sm'
                        : isAnswered
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                        : 'ios-glass-subtle text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {q.number}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                onAskConfirm({
                  open: true,
                  title: 'Kirim Jawaban?',
                  description: `Terjawab ${answeredCount} dari ${session.questions.length} soal.`,
                  confirmLabel: 'Kirim',
                  onConfirm: () => submitExamFinal(false),
                })
              }
              className="mt-5 w-full min-h-[46px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white ios-press"
            >
              <Send className="w-4 h-4" />
              <span>Selesai &amp; Kirim</span>
            </button>
          </aside>
        </div>

        {/* Violation Warning Modal (Clipboard / Shortcut / Leave Page) */}
        {violationWarning && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-md p-3 sm:p-4">
            <div className="w-full max-w-md rounded-3xl ios-glass-bar p-6 text-center space-y-4">
              <div
                className={`mx-auto w-14 h-14 rounded-2xl flex items-center justify-center ${
                  violationWarning.severity === 'critical'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {violationWarning.severity === 'critical' ? (
                  <AlertTriangle className="w-7 h-7" />
                ) : (
                  <ShieldAlert className="w-7 h-7" />
                )}
              </div>
              <div className="space-y-1.5">
                <p
                  className={`text-xs font-bold ${
                    violationWarning.severity === 'critical'
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {violationWarning.ruleBroken}
                </p>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{violationWarning.title}</h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {violationWarning.message}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl ios-glass-subtle p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Keluar Halaman</p>
                  <p className="mt-0.5 text-sm font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                    {violationWarning.leaves} / {MAX_TAB_LEAVE_STRIKES}
                  </p>
                </div>
                <div className="rounded-2xl ios-glass-subtle p-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Pelanggaran</p>
                  <p className="mt-0.5 text-sm font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                    {violationWarning.totalViolations} tercatat
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Jika keluar halaman mencapai {MAX_TAB_LEAVE_STRIKES} kali, sistem otomatis mengumpulkan ujian Anda.
              </p>
              <button
                type="button"
                onClick={() => {
                  setViolationWarning(null);
                  try {
                    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
                      void document.documentElement.requestFullscreen().catch(() => {});
                    }
                  } catch {
                    // Ignore
                  }
                }}
                className="w-full min-h-[46px] py-2.5 px-4 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
              >
                Saya Mengerti &amp; Kembali ke Ujian
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-3xl ios-glass animate-pulse" />
        ))}
      </div>
    );
  }

  const availableExams = exams.filter(
    (e) =>
      (e.status === 'ongoing' || e.status === 'published') &&
      (!e.myAttempt || e.myAttempt.status === 'in_progress')
  );
  const publishedResults = results.filter((r) => r.isPublished && r.result);
  const avgPublished = publishedResults.length
    ? Number(
        (
          publishedResults.reduce((sum, r) => sum + (r.result?.percentageScore ?? 0), 0) /
          publishedResults.length
        ).toFixed(1)
      )
    : 0;
  const passedCount = publishedResults.filter((r) => r.result?.passedKkm).length;

  const studentKpis = [
    {
      label: 'Tersedia',
      value: availableExams.length,
      icon: FileText,
      tint: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Selesai',
      value: results.length,
      icon: CheckCircle2,
      tint: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Rata-rata',
      value: publishedResults.length ? avgPublished : '-',
      icon: BarChart3,
      tint: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
    },
    {
      label: 'Tuntas',
      value: `${passedCount}/${publishedResults.length}`,
      icon: Award,
      tint: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    },
  ];

  return (
    <div className="space-y-6">
      {(activeTab === 'overview' || activeTab === 'exams') && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {studentKpis.map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="rounded-3xl ios-glass p-4 sm:p-5 space-y-3">
                  <span className={`w-10 h-10 rounded-2xl flex items-center justify-center ${k.tint}`}>
                    <Icon className="w-5 h-5" />
                  </span>
                  <div>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {k.value}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{k.label}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Ujian {user.className || 'Aktif'}
                </h3>
              </div>
            </div>

            {availableExams.length === 0 ? (
              <div className="mt-5 py-10 text-center rounded-2xl ios-glass-subtle text-xs text-slate-500 dark:text-slate-400">
                Belum ada ujian aktif.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                {availableExams.map((ex) => {
                  const startMs = ex.startAt ? Date.parse(ex.startAt) : NaN;
                  const endMs = ex.endAt ? Date.parse(ex.endAt) : NaN;
                  const isScheduledFuture = Boolean(
                    ex.autoSchedule && Number.isFinite(startMs) && clockNow < startMs
                  );
                  const formatShortDt = (ms: number) =>
                    new Date(ms).toLocaleString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                  return (
                    <div
                      key={ex.id}
                      className="rounded-2xl ios-glass-subtle p-4 sm:p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {ex.examType} · {ex.subjectName}
                        </p>
                        <h4 className="text-base font-bold text-slate-900 dark:text-white">{ex.title}</h4>
                        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            {ex.questionCount}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                            {ex.durationMinutes}m
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            KKM {ex.kkm}
                          </span>
                          {ex.useToken && (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-sans font-semibold">
                              <KeyRound className="w-3.5 h-3.5" />
                              Token
                            </span>
                          )}
                        </div>
                        {ex.autoSchedule && Number.isFinite(startMs) && Number.isFinite(endMs) && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Jadwal: {formatShortDt(startMs)} – {formatShortDt(endMs)}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isScheduledFuture}
                        onClick={() => {
                          setPreStartExam(ex);
                          setTokenInput('');
                          setAgreedToRules(false);
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-55 disabled:cursor-not-allowed dark:bg-sky-500 text-white ios-press"
                      >
                        {isScheduledFuture ? (
                          <>
                            <Clock className="w-4 h-4" />
                            <span>Dibuka {formatShortDt(startMs)}</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" />
                            <span>{ex.myAttempt?.status === 'in_progress' ? 'Lanjutkan' : 'Mulai'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <span className="font-bold">Tata Tertib Ujian:</span> Selama ujian berlangsung, fitur Copy/Cut/Paste dan klik kanan dinonaktifkan. Perpindahan tab atau keluar layar penuh dicatat otomatis (maksimal {MAX_TAB_LEAVE_STRIKES} kali sebelum ujian dikumpulkan paksa).
              </p>
            </div>
          </div>
        </>
      )}

      {activeTab === 'materials' && (
        <StudentMaterialsView
          materials={materials}
          initialSubjectId={initialMaterialSubjectId}
        />
      )}

      {(activeTab === 'overview' || activeTab === 'results') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 rounded-3xl ios-glass overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Award className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Riwayat Nilai</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Ujian</th>
                    <th className="px-4 py-3 font-semibold text-right">KKM</th>
                    <th className="px-4 py-3 font-semibold text-right">Nilai</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold text-right">Rincian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {results.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-500">
                        Belum ada riwayat.
                      </td>
                    </tr>
                  ) : (
                    results.map((r) => (
                      <tr key={r.attemptId} className="hover:bg-white/40 dark:hover:bg-white/5">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{r.examTitle}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{r.subjectName}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{r.kkm}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                          {r.isPublished && r.result ? r.result.percentageScore : '-'}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {!r.isPublished ? (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Proses</span>
                            </span>
                          ) : r.result?.passedKkm ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Tuntas</span>
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                                <AlertCircle className="w-3.5 h-3.5" />
                                <span>Remedial</span>
                              </span>
                              {onOpenMaterials &&
                                r.subjectId &&
                                materials.some((m) => m.subjectId === r.subjectId) && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenMaterials(r.subjectId)}
                                    className="block text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                                  >
                                    Pelajari Materi →
                                  </button>
                                )}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {r.isPublished && (
                            <button
                              type="button"
                              onClick={() => setSelectedResult(r)}
                              aria-label="Lihat Detail"
                              className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center hover:bg-white/80 dark:hover:bg-white/10 ios-press"
                            >
                              <Eye className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex items-center gap-2.5 mb-4">
              <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Grafik Nilai</h3>
            </div>
            <ChartCanvas
              type="bar"
              labels={publishedResults.length ? publishedResults.map((r) => r.subjectName) : ['Kosong']}
              datasets={[
                {
                  label: 'Nilai',
                  data: publishedResults.length ? publishedResults.map((r) => r.result?.percentageScore ?? 0) : [0],
                  backgroundColor: darkMode ? '#38bdf8' : '#0284c7',
                },
              ]}
              darkMode={darkMode}
              height={210}
              maxY={100}
            />
          </div>
        </div>
      )}

      {/* PRE-EXAM WARNING, RULES & TOKEN MODAL */}
      {preStartExam && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl ios-glass-bar p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    Peringatan Sebelum Mengerjakan Soal
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {preStartExam.title} · {preStartExam.subjectName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreStartExam(null)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>{preStartExam.questionCount} soal uraian</span>
              <span aria-hidden="true">·</span>
              <span>Durasi {preStartExam.durationMinutes} menit</span>
              <span aria-hidden="true">·</span>
              <span>KKM {preStartExam.kkm}</span>
            </div>

            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              <p className="font-bold text-amber-700 dark:text-amber-300">
                Harap perhatikan aturan pengawasan berikut sebelum masuk ke ruang ujian:
              </p>
              <ul className="space-y-2">
                <li>
                  <span className="font-bold text-slate-900 dark:text-white">1. Dilarang Copy, Cut, Paste &amp; Klik Kanan:</span>{' '}
                  Area soal dan kotak jawaban memblokir salin-tempel maupun pintasan (<span className="font-mono">Ctrl+C/V/X</span>, <span className="font-mono">F12</span>, <span className="font-mono">PrintScreen</span>). Setiap percobaan langsung tercatat sebagai pelanggaran.
                </li>
                <li>
                  <span className="font-bold text-slate-900 dark:text-white">2. Jangan Meninggalkan Halaman / Pindah Tab:</span>{' '}
                  Mode layar penuh akan diaktifkan. Berpindah tab, membuka aplikasi lain, atau keluar layar penuh akan dihitung sebagai pelanggaran. Pada pelanggaran ke-<span className="font-bold text-rose-600 dark:text-rose-400">{MAX_TAB_LEAVE_STRIKES}</span>, ujian <span className="font-bold text-rose-600 dark:text-rose-400">otomatis dikumpulkan paksa</span>.
                </li>
                <li>
                  <span className="font-bold text-slate-900 dark:text-white">3. Timer Berjalan &amp; Simpan Otomatis:</span>{' '}
                  Waktu terus berjalan begitu ujian dimulai dan jawaban tersimpan otomatis. Gunakan tombol <span className="font-semibold">Simbol (Σ)</span> untuk menulis rumus atau karakter khusus.
                </li>
              </ul>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!agreedToRules) return;
                const needsToken =
                  preStartExam.useToken && preStartExam.myAttempt?.status !== 'in_progress';
                void startOrResumeExam(preStartExam, needsToken ? tokenInput : undefined);
              }}
              className="space-y-3"
            >
              {preStartExam.useToken && preStartExam.myAttempt?.status !== 'in_progress' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 block">
                    Token Ujian dari Guru
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                    placeholder="Masukkan Token Ujian"
                    className="w-full min-h-[46px] px-4 py-2.5 text-center font-mono text-base font-bold tracking-widest uppercase rounded-2xl ios-input"
                  />
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-2xl ios-glass-subtle cursor-pointer text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={agreedToRules}
                  onChange={(e) => setAgreedToRules(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-sky-600 shrink-0"
                />
                <span>
                  Saya telah membaca seluruh peringatan di atas, memahami sanksi pelanggaran, dan siap mengerjakan ujian dengan jujur.
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setPreStartExam(null)}
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    !agreedToRules ||
                    (preStartExam.useToken &&
                      preStartExam.myAttempt?.status !== 'in_progress' &&
                      !tokenInput.trim())
                  }
                  className="min-h-[44px] px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white ios-press"
                >
                  {preStartExam.myAttempt?.status === 'in_progress'
                    ? 'Saya Mengerti & Lanjutkan'
                    : 'Saya Mengerti & Mulai'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FORCED AUTO-SUBMIT NOTICE MODAL */}
      {forcedSubmitNotice && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-md rounded-3xl ios-glass-bar p-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                Batas Pelanggaran Terlampaui
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Ujian Dikumpulkan Otomatis
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Ujian <span className="font-semibold">{forcedSubmitNotice.examTitle}</span> dihentikan otomatis karena Anda meninggalkan halaman/tab sebanyak{' '}
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  {forcedSubmitNotice.leaves}/{MAX_TAB_LEAVE_STRIKES}
                </span>{' '}
                kali (total {forcedSubmitNotice.totalViolations} pelanggaran tercatat). Jawaban terakhir Anda beserta catatan pelanggaran telah dikirim ke Guru.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setForcedSubmitNotice(null)}
              className="w-full min-h-[46px] py-2.5 px-4 text-sm font-semibold rounded-2xl bg-slate-900 dark:bg-sky-600 text-white ios-press"
            >
              Mengerti &amp; Tutup
            </button>
          </div>
        </div>
      )}

      {/* STUDENT PUBLISHED FEEDBACK MODAL */}
      {selectedResult && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-3xl ios-glass-bar p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200/60 dark:border-white/10">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedResult.examTitle}</h3>
                <p className="text-xs font-mono tabular-nums text-sky-600 dark:text-sky-400">
                  Nilai {selectedResult.result?.percentageScore}% · KKM {selectedResult.kkm}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResult(null)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {selectedResult.details.map((d) => (
                <div key={d.questionNumber} className="p-4 rounded-2xl ios-glass-subtle space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-sky-600 dark:text-sky-400">Soal #{d.questionNumber}</span>
                    <span className="font-mono font-bold tabular-nums">
                      {d.finalScore} / {d.maxScore}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{d.prompt}</p>
                  <div className="p-3 rounded-xl ios-input text-xs text-slate-700 dark:text-slate-300">
                    {d.answerText || '(Kosong)'}
                  </div>
                  {d.improvementFeedback && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-semibold">Saran: </span>
                      {d.improvementFeedback}
                    </p>
                  )}
                  {d.teacherNotes && (
                    <p className="text-xs text-sky-700 dark:text-sky-400">
                      <span className="font-semibold">Guru: </span>
                      {d.teacherNotes}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {onOpenMaterials &&
              selectedResult.subjectId &&
              materials.some((m) => m.subjectId === selectedResult.subjectId) && (
                <div className="mt-5 pt-4 border-t border-slate-200/60 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200">
                    <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">
                        {selectedResult.result?.passedKkm
                          ? 'Ingin memperdalam materi?'
                          : 'Rekomendasi Materi Remedial'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {materials.filter((m) => m.subjectId === selectedResult.subjectId).length} bab tersedia untuk {selectedResult.subjectName}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const targetSubject = selectedResult.subjectId;
                      setSelectedResult(null);
                      onOpenMaterials(targetSubject);
                    }}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold ios-press shrink-0"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Buka Materi {selectedResult.subjectName}</span>
                  </button>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
