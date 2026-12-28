import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Library,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Sigma,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.ts';
import { ChartCanvas } from './ChartCanvas.tsx';
import { SymbolKeyboard, insertTextAtCursor } from './SymbolKeyboard.tsx';
import { MaterialsManager, type EnrichedMaterial } from './MaterialsManager.tsx';
import { AiQuestionGeneratorModal } from './AiQuestionGeneratorModal.tsx';
import { QuestionBankModal } from './QuestionBankModal.tsx';
import { CloneExamModal } from './CloneExamModal.tsx';
import { ExamAnalysisPanel, type AnalysisReportShape } from './ExamAnalysisPanel.tsx';
import type { ConfirmDialogState } from './ToastAndModal.tsx';
import type {
  AcademicYear,
  AiEvaluation,
  AnswerKey,
  Department,
  EvaluationJobStatus,
  ExamAttempt,
  ExamStatus,
  ExamType,
  GradingRubric,
  PublicUser,
  Question,
  RubricCriterion,
  SchoolClass,
  StudentAnswer,
  Subject,
  TeacherReview,
} from '../../shared/types.ts';

interface TeacherExamItem {
  id: string;
  title: string;
  examType: ExamType;
  subjectId: string;
  classId: string;
  departmentId: string;
  academicYearId: string;
  subjectName: string;
  className: string;
  departmentName: string;
  academicYearLabel: string;
  durationMinutes: number;
  questionCount: number;
  tokenCode: string;
  useToken: boolean;
  kkm: number;
  status: ExamStatus;
  startAt: string;
  endAt: string;
  shuffleQuestions?: boolean;
  autoSchedule?: boolean;
  participantCount: number;
  submittedCount: number;
  ungradedCount: number;
  pendingVerifyCount: number;
}

interface QuestionDetail extends Question {
  answerKey: AnswerKey | null;
  rubric: GradingRubric | null;
  criteria: RubricCriterion[];
}

interface ReviewAttemptRow {
  attempt: ExamAttempt;
  student: PublicUser | null;
  result: {
    totalAiScore: number;
    totalFinalScore: number;
    maxPossibleScore: number;
    percentageScore: number;
    passedKkm: boolean;
    isPublished: boolean;
  } | null;
  items: Array<{
    question: Question & { answerKey: AnswerKey | null; rubric: GradingRubric | null };
    answer: StudentAnswer | null;
    aiEvaluation: AiEvaluation | null;
    teacherReview: TeacherReview | null;
  }>;
}

interface ReportData {
  exam: TeacherExamItem & { teacherName: string };
  summary: {
    participantCount: number;
    averageScore: number;
    highestScore: number;
    lowestScore: number;
    passCount: number;
    passRate: number;
  };
  comprehensionDistribution: AnalysisReportShape['comprehensionDistribution'];
  analysisInsights: AnalysisReportShape['analysisInsights'];
  studentRows: Array<{
    studentId: string;
    studentName: string;
    nisNip: string;
    totalAiScore: number;
    totalFinalScore: number;
    maxPossibleScore: number;
    percentageScore: number;
    passedKkm: boolean;
    submittedAt: string | null;
    comprehensionLevel: AnalysisReportShape['studentRows'][number]['comprehensionLevel'];
    comprehensionLabel: string;
    avgSubstancePercent: number | null;
    weakestQuestionNumber: number | null;
    weakestQuestionPercent: number | null;
    weakestIndicator: string;
    perQuestion: Array<{
      questionId: string;
      questionNumber: number;
      maxScore: number;
      aiScore: number;
      finalScore: number;
      percent: number;
      isBlank: boolean;
      substanceMatchPercent: number | null;
      needsManualReview: boolean;
    }>;
  }>;
  questionAnalysis: AnalysisReportShape['questionAnalysis'];
  remedialTopics: Array<{
    questionNumber: number;
    competencyIndicator: string;
    averagePercent: number;
  }>;
}

interface MastersData {
  departments: Department[];
  classes: SchoolClass[];
  subjects: Subject[];
  academicYears: AcademicYear[];
}

export function TeacherWorkspace({
  activeTab,
  darkMode,
  onNotify,
  onAskConfirm,
  initialExamId,
  onExamsChanged,
  onNavigateTab,
  pendingGeneratorMaterialId,
  onClearPendingGenerator,
}: {
  activeTab: string;
  darkMode: boolean;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onAskConfirm: (cfg: ConfirmDialogState) => void;
  initialExamId?: string;
  onExamsChanged?: () => void;
  onNavigateTab?: (tab: string, options?: { generatorMaterialId?: string }) => void;
  pendingGeneratorMaterialId?: string | null;
  onClearPendingGenerator?: () => void;
}) {
  const [exams, setExams] = useState<TeacherExamItem[]>([]);
  const [masters, setMasters] = useState<MastersData | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string>(initialExamId || '');
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [loading, setLoading] = useState(true);

  const [showExamModal, setShowExamModal] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [cloneSourceExam, setCloneSourceExam] = useState<TeacherExamItem | null>(null);
  const [showQuestionBankModal, setShowQuestionBankModal] = useState(false);
  const [examForm, setExamForm] = useState({
    title: '',
    examType: 'Sumatif' as ExamType,
    subjectId: '',
    classId: '',
    departmentId: '',
    academicYearId: '',
    durationMinutes: 60,
    tokenCode: 'ESSAI26',
    useToken: true,
    kkm: 75,
    status: 'ongoing' as ExamStatus,
    shuffleQuestions: false,
    autoSchedule: false,
    startLocal: '',
    endLocal: '',
  });

  const [questions, setQuestions] = useState<QuestionDetail[]>([]);
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [symbolTarget, setSymbolTarget] = useState<'prompt' | 'keyText' | null>(null);
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const keyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [qForm, setQForm] = useState({
    questionId: '',
    prompt: '',
    weight: 25,
    competencyIndicator: '',
    difficulty: 'sedang' as Question['difficulty'],
    imageUrl: '',
    imageCaption: '',
    keyText: '',
    mandatoryConceptsText: '',
    alternativeTolerance: '',
    allowSynonyms: true,
    strictnessLevel: 'standar' as 'fleksibel' | 'standar' | 'ketat',
    criteria: [
      { name: 'Ketepatan Konsep', description: 'Kebenaran konsep inti terhadap kunci jawaban.', weightPercent: 40 },
      { name: 'Kelengkapan Jawaban', description: 'Cakupan seluruh konsep wajib soal.', weightPercent: 30 },
      { name: 'Penjelasan & Pemahaman', description: 'Kemampuan menjelaskan dengan bahasa sendiri.', weightPercent: 20 },
      { name: 'Contoh atau Penerapan', description: 'Relevansi contoh penerapan nyata.', weightPercent: 10 },
    ],
  });

  const [monitorRows, setMonitorRows] = useState<
    Array<{
      studentId: string;
      name: string;
      nisNip: string;
      attemptStatus: string;
      answeredCount: number;
      totalQuestions: number;
      lastSavedAt: string | null;
      submittedAt: string | null;
      autoSubmitted: boolean;
      violationCount?: number;
      tabLeaveCount?: number;
      lastViolationType?: string | null;
      lastViolationAt?: string | null;
    }>
  >([]);

  const [reviewData, setReviewData] = useState<{
    exam: TeacherExamItem;
    attempts: ReviewAttemptRow[];
    job: EvaluationJobStatus;
  } | null>(null);
  const [verifyDrafts, setVerifyDrafts] = useState<Record<string, { score: string; notes: string }>>({});
  const [evaluatingSingleId, setEvaluatingSingleId] = useState<string | null>(null);

  const [report, setReport] = useState<ReportData | null>(null);

  interface ParsedImportRow {
    rowNumber: number;
    prompt: string;
    weight: number;
    difficulty: Question['difficulty'];
    competencyIndicator: string;
    keyText: string;
    mandatoryConcepts: string[];
    alternativeTolerance: string;
    allowSynonyms: boolean;
    strictnessLevel: 'fleksibel' | 'standar' | 'ketat';
    criteria: Array<{ name: string; description: string; weightPercent: number }>;
    error: string | null;
  }
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<ParsedImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [importing, setImporting] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [guideSection, setGuideSection] = useState<'workflow' | 'questions' | 'grading' | 'proctoring'>('workflow');
  const [materials, setMaterials] = useState<EnrichedMaterial[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  const [showAiGeneratorModal, setShowAiGeneratorModal] = useState(false);
  const [generatorMaterialId, setGeneratorMaterialId] = useState<string | null>(null);

  const loadMaterials = useCallback(async () => {
    setMaterialsLoading(true);
    try {
      const matRes = await apiRequest<{ materials: EnrichedMaterial[] }>('/api/materials');
      setMaterials(matRes.materials);
    } catch (err) {
      onNotify('error', 'Gagal memuat bahan belajar', err instanceof Error ? err.message : undefined);
    } finally {
      setMaterialsLoading(false);
    }
  }, [onNotify]);

  const loadExamsAndMasters = useCallback(async () => {
    setLoading(true);
    try {
      const [exRes, msRes, matRes] = await Promise.all([
        apiRequest<{ exams: TeacherExamItem[] }>('/api/exams'),
        apiRequest<MastersData>('/api/masters'),
        apiRequest<{ materials: EnrichedMaterial[] }>('/api/materials'),
      ]);
      setExams(exRes.exams);
      setMasters(msRes);
      setMaterials(matRes.materials);
      const validExamIds = new Set(exRes.exams.map((item) => item.id));
      setSelectedExamIds((prev) => prev.filter((id) => validExamIds.has(id)));

      if (!selectedExamId && exRes.exams[0]) {
        setSelectedExamId(exRes.exams[0].id);
      }

      const activeAy = msRes.academicYears.find((a) => a.isActive) || msRes.academicYears[0];
      setExamForm((prev) => ({
        ...prev,
        subjectId: prev.subjectId || msRes.subjects[0]?.id || '',
        classId: prev.classId || msRes.classes[0]?.id || '',
        departmentId: prev.departmentId || msRes.departments[0]?.id || '',
        academicYearId: prev.academicYearId || activeAy?.id || '',
      }));
    } catch (err) {
      onNotify('error', 'Gagal memuat ujian', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [onNotify, selectedExamId]);

  useEffect(() => {
    if (initialExamId) {
      setSelectedExamId(initialExamId);
    }
  }, [initialExamId]);

  useEffect(() => {
    void loadExamsAndMasters();
  }, [loadExamsAndMasters]);

  useEffect(() => {
    if (activeTab === 'builder' && pendingGeneratorMaterialId && selectedExamId) {
      setGeneratorMaterialId(pendingGeneratorMaterialId);
      setShowAiGeneratorModal(true);
      onClearPendingGenerator?.();
    }
  }, [activeTab, pendingGeneratorMaterialId, selectedExamId, onClearPendingGenerator]);

  const loadExamDetail = useCallback(async (examId: string) => {
    if (!examId) return;
    try {
      const [detailRes, monRes, revRes, repRes] = await Promise.all([
        apiRequest<{ questions: QuestionDetail[] }>(`/api/exams/${examId}/detail`),
        apiRequest<{ participants: typeof monitorRows }>(`/api/exams/${examId}/monitor`),
        apiRequest<{ exam: TeacherExamItem; attempts: ReviewAttemptRow[]; job: EvaluationJobStatus }>(
          `/api/exams/${examId}/reviews`
        ),
        apiRequest<ReportData>(`/api/exams/${examId}/report`),
      ]);
      setQuestions(detailRes.questions);
      const validQuestionIds = new Set(detailRes.questions.map((item) => item.id));
      setSelectedQuestionIds((prev) => prev.filter((id) => validQuestionIds.has(id)));
      setMonitorRows(monRes.participants);
      setReviewData(revRes);
      setReport(repRes);

      const drafts: Record<string, { score: string; notes: string }> = {};
      for (const att of revRes.attempts) {
        for (const item of att.items) {
          if (item.answer) {
            const currentScore =
              item.teacherReview?.finalScore ?? item.aiEvaluation?.aiScore ?? 0;
            drafts[item.answer.id] = {
              score: String(currentScore),
              notes: item.teacherReview?.teacherNotes ?? '',
            };
          }
        }
      }
      setVerifyDrafts(drafts);
    } catch {
      // Ignore transient selection errors
    }
  }, []);

  useEffect(() => {
    setSelectedQuestionIds([]);
    if (selectedExamId) {
      void loadExamDetail(selectedExamId);
    } else {
      setQuestions([]);
    }
  }, [selectedExamId, loadExamDetail]);

  useEffect(() => {
    if (!selectedExamId || !reviewData?.job.running) return;
    const interval = setInterval(async () => {
      try {
        const res = await apiRequest<{ job: EvaluationJobStatus }>(
          `/api/exams/${selectedExamId}/evaluate-status`
        );
        setReviewData((prev) => (prev ? { ...prev, job: res.job } : prev));
        if (!res.job.running) {
          void loadExamDetail(selectedExamId);
          void loadExamsAndMasters();
          if (res.job.lastError) {
            onNotify('error', 'Antrean AI berhenti', res.job.lastError);
          } else {
            onNotify('success', 'Koreksi AI selesai', `${res.job.succeeded} jawaban dinilai.`);
          }
        }
      } catch {
        // Ignore poll error
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [selectedExamId, reviewData?.job.running, loadExamDetail, loadExamsAndMasters, onNotify]);

  const toDatetimeLocalInput = (iso?: string, offsetHours = 0): string => {
    const dt =
      iso && !Number.isNaN(Date.parse(iso))
        ? new Date(iso)
        : new Date(Date.now() + offsetHours * 3600_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  };

  const openCreateExamModal = () => {
    const activeAy = masters?.academicYears.find((a) => a.isActive) || masters?.academicYears[0];
    setEditingExamId(null);
    setExamForm({
      title: '',
      examType: 'Sumatif',
      subjectId: masters?.subjects[0]?.id || '',
      classId: masters?.classes[0]?.id || '',
      departmentId: masters?.departments[0]?.id || '',
      academicYearId: activeAy?.id || '',
      durationMinutes: 60,
      tokenCode: 'ESSAI26',
      useToken: true,
      kkm: 75,
      status: 'ongoing',
      shuffleQuestions: false,
      autoSchedule: false,
      startLocal: toDatetimeLocalInput(undefined, 0),
      endLocal: toDatetimeLocalInput(undefined, 2),
    });
    setShowExamModal(true);
  };

  const openEditExamModal = (ex: TeacherExamItem) => {
    setEditingExamId(ex.id);
    setExamForm({
      title: ex.title,
      examType: ex.examType,
      subjectId: ex.subjectId,
      classId: ex.classId,
      departmentId: ex.departmentId,
      academicYearId: ex.academicYearId,
      durationMinutes: ex.durationMinutes,
      tokenCode: ex.tokenCode || 'ESSAI26',
      useToken: ex.useToken,
      kkm: ex.kkm,
      status: ex.status,
      shuffleQuestions: Boolean(ex.shuffleQuestions),
      autoSchedule: Boolean(ex.autoSchedule),
      startLocal: toDatetimeLocalInput(ex.startAt, 0),
      endLocal: toDatetimeLocalInput(ex.endAt, 2),
    });
    setShowExamModal(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const startAt = examForm.startLocal
      ? new Date(examForm.startLocal).toISOString()
      : new Date().toISOString();
    const endAt = examForm.endLocal
      ? new Date(examForm.endLocal).toISOString()
      : new Date(Date.now() + 2 * 3600_000).toISOString();

    if (examForm.autoSchedule && Date.parse(endAt) <= Date.parse(startAt)) {
      onNotify('error', 'Jadwal tidak valid', 'Waktu selesai harus setelah waktu mulai.');
      return;
    }

    const payload = {
      title: examForm.title,
      examType: examForm.examType,
      subjectId: examForm.subjectId,
      classId: examForm.classId,
      departmentId: examForm.departmentId,
      academicYearId: examForm.academicYearId,
      durationMinutes: examForm.durationMinutes,
      tokenCode: examForm.tokenCode,
      useToken: examForm.useToken,
      kkm: examForm.kkm,
      status: examForm.autoSchedule && !editingExamId ? 'published' : examForm.status,
      shuffleQuestions: examForm.shuffleQuestions,
      autoSchedule: examForm.autoSchedule,
      startAt,
      endAt,
    };

    try {
      if (editingExamId) {
        await apiRequest<{ exam: { id: string } }>(`/api/exams/${editingExamId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Ujian diperbarui', examForm.title);
        setShowExamModal(false);
        setEditingExamId(null);
        await loadExamsAndMasters();
        await loadExamDetail(editingExamId);
        onExamsChanged?.();
      } else {
        const res = await apiRequest<{ exam: { id: string } }>('/api/exams', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Ujian dibuat', examForm.title);
        setShowExamModal(false);
        setExamForm((p) => ({ ...p, title: '' }));
        setSelectedExamId(res.exam.id);
        await loadExamsAndMasters();
        onExamsChanged?.();
      }
    } catch (err) {
      onNotify('error', 'Gagal menyimpan ujian', err instanceof Error ? err.message : undefined);
    }
  };

  const toggleId = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    id: string
  ) => {
    setter((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleAllIds = (
    current: string[],
    allIds: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (allIds.length === 0) return;
    const allSelected = allIds.every((id) => current.includes(id));
    if (allSelected) {
      const removeSet = new Set(allIds);
      setter((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setter((prev) => Array.from(new Set([...prev, ...allIds])));
    }
  };

  const handleDeleteExam = async (examId: string) => {
    try {
      await apiRequest(`/api/exams/${examId}`, { method: 'DELETE' });
      onNotify('success', 'Ujian dihapus');
      setSelectedExamIds((prev) => prev.filter((id) => id !== examId));
      if (selectedExamId === examId) {
        setSelectedExamId('');
      }
      await loadExamsAndMasters();
      onExamsChanged?.();
    } catch (err) {
      onNotify('error', 'Gagal menghapus ujian', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteExams = async (idsToDelete: string[]) => {
    if (idsToDelete.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number; skippedUnauthorized?: number }>(
        '/api/exams/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: idsToDelete }),
        }
      );
      if (idsToDelete.includes(selectedExamId)) {
        setSelectedExamId('');
        setQuestions([]);
        setSelectedQuestionIds([]);
      }
      setSelectedExamIds([]);
      onNotify(
        'success',
        `${res.deletedCount} ujian berhasil dihapus`,
        res.skippedUnauthorized && res.skippedUnauthorized > 0
          ? `${res.skippedUnauthorized} ujian milik guru lain dilewati`
          : undefined
      );
      await loadExamsAndMasters();
      onExamsChanged?.();
    } catch (err) {
      onNotify('error', 'Gagal menghapus ujian', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleUpdateExamStatus = async (examId: string, status: ExamStatus) => {
    try {
      await apiRequest(`/api/exams/${examId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      onNotify('success', 'Status diperbarui');
      await loadExamsAndMasters();
      await loadExamDetail(examId);
      onExamsChanged?.();
    } catch (err) {
      onNotify('error', 'Gagal memperbarui status', err instanceof Error ? err.message : undefined);
    }
  };

  const handleQuestionImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      onNotify('error', 'Gambar maks 3 MB');
      e.target.value = '';
      return;
    }

    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
        reader.readAsDataURL(file);
      });

      const res = await apiRequest<{ imageUrl: string }>('/api/uploads/question-image', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setQForm((prev) => ({ ...prev, imageUrl: res.imageUrl }));
      onNotify('success', 'Gambar diunggah');
    } catch (err) {
      onNotify('error', 'Gagal unggah gambar', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId) return;
    const totalPct = qForm.criteria.reduce((sum, c) => sum + Number(c.weightPercent), 0);
    if (Math.round(totalPct) !== 100) {
      onNotify('error', 'Bobot rubrik harus 100%', `Saat ini ${totalPct}%`);
      return;
    }

    try {
      await apiRequest(`/api/exams/${selectedExamId}/questions`, {
        method: 'POST',
        body: JSON.stringify({
          questionId: qForm.questionId || undefined,
          prompt: qForm.prompt,
          weight: Number(qForm.weight),
          competencyIndicator: qForm.competencyIndicator,
          difficulty: qForm.difficulty,
          imageUrl: qForm.imageUrl || null,
          imageCaption: qForm.imageCaption,
          keyText: qForm.keyText,
          mandatoryConcepts: qForm.mandatoryConceptsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          alternativeTolerance: qForm.alternativeTolerance,
          allowSynonyms: qForm.allowSynonyms,
          strictnessLevel: qForm.strictnessLevel,
          criteria: qForm.criteria,
        }),
      });
      onNotify('success', 'Soal disimpan');
      setShowQuestionModal(false);
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan soal', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    try {
      await apiRequest(`/api/questions/${questionId}`, { method: 'DELETE' });
      setSelectedQuestionIds((prev) => prev.filter((id) => id !== questionId));
      onNotify('success', 'Soal dihapus');
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
    } catch (err) {
      onNotify('error', 'Gagal menghapus soal', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteQuestions = async () => {
    if (!selectedExamId || selectedQuestionIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number; remainingCount: number }>(
        `/api/exams/${selectedExamId}/questions/bulk-delete`,
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedQuestionIds }),
        }
      );
      setSelectedQuestionIds([]);
      onNotify(
        'success',
        `${res.deletedCount} soal berhasil dihapus`,
        `Sisa ${res.remainingCount} soal pada ujian ini`
      );
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
      onExamsChanged?.();
    } catch (err) {
      onNotify('error', 'Gagal menghapus soal terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleClearAllQuestions = async () => {
    if (!selectedExamId) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>(
        `/api/exams/${selectedExamId}/questions`,
        { method: 'DELETE' }
      );
      setSelectedQuestionIds([]);
      onNotify('success', `Bank soal dikosongkan (${res.deletedCount} soal dihapus)`);
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
      onExamsChanged?.();
    } catch (err) {
      onNotify('error', 'Gagal mengosongkan bank soal', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleRunBatchAi = async (forceRegrade: boolean) => {
    if (!selectedExamId) return;
    try {
      const res = await apiRequest<{ job: EvaluationJobStatus }>(
        `/api/exams/${selectedExamId}/evaluate-ai`,
        {
          method: 'POST',
          body: JSON.stringify({ forceRegrade }),
        }
      );
      setReviewData((prev) => (prev ? { ...prev, job: res.job } : prev));
      if (res.job.total === 0) {
        onNotify('info', 'Semua sudah dikoreksi');
      } else {
        onNotify('info', 'Koreksi AI dimulai', `${res.job.total} jawaban diproses.`);
      }
    } catch (err) {
      onNotify('error', 'Gagal memulai AI', err instanceof Error ? err.message : undefined);
    }
  };

  const handleRunSingleAi = async (answerId: string) => {
    setEvaluatingSingleId(answerId);
    try {
      await apiRequest(`/api/answers/${answerId}/evaluate-ai`, {
        method: 'POST',
        body: JSON.stringify({ forceRegrade: true }),
      });
      onNotify('success', 'Koreksi AI selesai');
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
    } catch (err) {
      onNotify('error', 'Koreksi AI gagal', err instanceof Error ? err.message : undefined);
    } finally {
      setEvaluatingSingleId(null);
    }
  };

  const handleVerifyAnswer = async (answerId: string) => {
    const draft = verifyDrafts[answerId];
    if (!draft) return;
    try {
      await apiRequest(`/api/answers/${answerId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          finalScore: Number(draft.score),
          teacherNotes: draft.notes,
        }),
      });
      onNotify('success', 'Nilai diverifikasi');
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
    } catch (err) {
      onNotify('error', 'Gagal memverifikasi', err instanceof Error ? err.message : undefined);
    }
  };

  const handlePublishResults = async () => {
    if (!selectedExamId) return;
    try {
      await apiRequest(`/api/exams/${selectedExamId}/publish-results`, {
        method: 'POST',
      });
      onNotify('success', 'Nilai dipublikasikan');
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
    } catch (err) {
      onNotify('error', 'Gagal mempublikasikan', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportExcel = () => {
    if (!report) return;
    const wb = XLSX.utils.book_new();

    const studentSheetData = report.studentRows.map((r, idx) => {
      const row: Record<string, string | number> = {
        No: idx + 1,
        NIS: r.nisNip,
        'Nama Siswa': r.studentName,
        'Skor AI Awal': r.totalAiScore,
        'Skor Akhir Guru': r.totalFinalScore,
        'Skor Maksimal': r.maxPossibleScore,
        'Nilai Akhir (%)': r.percentageScore,
        'Tingkat Pemahaman': r.comprehensionLabel,
        'Rata-rata Substansi AI (%)': r.avgSubstancePercent ?? '-',
        'Status KKM': r.passedKkm ? 'Tuntas' : 'Remedial',
        'Fokus Perbaikan': r.weakestQuestionNumber !== null ? `Soal #${r.weakestQuestionNumber} (${r.weakestQuestionPercent}%)` : '-',
      };
      r.perQuestion.forEach((pq) => {
        row[`Soal ${pq.questionNumber} (Maks ${pq.maxScore})`] = pq.finalScore;
      });
      return row;
    });

    const questionSheetData = report.questionAnalysis.map((q) => ({
      'No Soal': q.number,
      Pertanyaan: q.prompt,
      'Indikator Kompetensi': q.competencyIndicator,
      Bobot: q.weight,
      'Target Kesulitan Guru': q.difficulty,
      'Rata-rata Capaian (%)': q.averagePercent,
      'Indeks Kesukaran (P)': q.difficultyIndex,
      'Kesulitan Aktual': q.empiricalDifficultyLabel,
      'Kesesuaian Target': q.difficultyAlignment === 'sesuai' ? 'Sesuai' : q.difficultyAlignment === 'lebih_sulit' ? 'Lebih Sulit' : q.difficultyAlignment === 'lebih_mudah' ? 'Lebih Mudah' : '-',
      'Daya Pembeda (D)': q.discriminationIndex ?? '-',
      'Kategori Daya Pembeda': q.discriminationLabel,
      'Simpangan Baku (%)': q.stdDevPercent,
      'Jawaban Kosong': q.emptyCount,
      'Siswa di Bawah KKM': q.belowKkmCount,
      'Perlu Remedial': q.needsRemedial ? 'Ya' : 'Tidak',
      'Poin Terlewat Terbanyak': q.topMissingConcepts.map((m) => `${m.label} (${m.count}x)`).join('; ') || '-',
    }));

    const ws1 = XLSX.utils.json_to_sheet(studentSheetData);
    const ws2 = XLSX.utils.json_to_sheet(questionSheetData);
    XLSX.utils.book_append_sheet(wb, ws1, 'Rekap Nilai Siswa');
    XLSX.utils.book_append_sheet(wb, ws2, 'Analisis Per Soal');

    const safeName = report.exam.title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
    XLSX.writeFile(wb, `Rekap_Nilai_${safeName}.xlsx`);
    onNotify('success', 'Excel diunduh');
  };

  const handleDownloadQuestionTemplate = (format: 'xlsx' | 'csv') => {
    const sampleRows = [
      {
        pertanyaan: 'Jelaskan fungsi Foreign Key dalam database relasional beserta contoh penerapannya!',
        bobot: 25,
        kesulitan: 'sedang',
        indikator_kompetensi: 'Memahami relasi antar tabel dan integritas referensial',
        kunci_jawaban:
          'Foreign Key adalah kolom pada suatu tabel yang merujuk ke Primary Key pada tabel lain untuk menjaga konsistensi relasi data antar tabel.',
        konsep_wajib: 'merujuk ke Primary Key tabel lain; menjaga integritas referensial; menghubungkan dua tabel',
        toleransi_alternatif: 'Menerima contoh relasi siswa-kelas atau pesanan-pelanggan.',
        izinkan_sinonim: 'Ya',
        ketelitian_rubrik: 'standar',
        bobot_ketepatan_konsep: 40,
        bobot_kelengkapan: 30,
        bobot_pemahaman: 20,
        bobot_contoh: 10,
      },
      {
        pertanyaan: 'Mengapa indeks (index) pada tabel database dapat mempercepat query SELECT namun memperlambat INSERT/UPDATE?',
        bobot: 25,
        kesulitan: 'sulit',
        indikator_kompetensi: 'Menganalisis trade-off performa struktur indeks database',
        kunci_jawaban:
          'Index mempercepat pencarian SELECT karena menyediakan struktur pencarian terurut (seperti B-Tree), namun memperlambat INSERT/UPDATE karena database harus memperbarui struktur index setiap kali data berubah.',
        konsep_wajib: 'mempercepat pencarian SELECT; struktur B-Tree/pencarian terurut; overhead pembaruan index saat INSERT/UPDATE',
        toleransi_alternatif: 'Penjelasan tanpa menyebut B-Tree tetap diterima selama konsep trade-off baca vs tulis benar.',
        izinkan_sinonim: 'Ya',
        ketelitian_rubrik: 'standar',
        bobot_ketepatan_konsep: 40,
        bobot_kelengkapan: 30,
        bobot_pemahaman: 20,
        bobot_contoh: 10,
      },
    ];

    if (format === 'csv') {
      const ws = XLSX.utils.json_to_sheet(sampleRows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Template_Soal_Esai_EvaluaAI.csv';
      link.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Template CSV diunduh');
      return;
    }

    const wb = XLSX.utils.book_new();
    const wsTemplate = XLSX.utils.json_to_sheet(sampleRows);
    const guideRows = [
      { Kolom: 'pertanyaan', Wajib: 'Ya', Keterangan: 'Teks pertanyaan uraian/esai untuk siswa.' },
      { Kolom: 'bobot', Wajib: 'Ya', Keterangan: 'Angka skor maksimal soal (1 - 100).' },
      { Kolom: 'kesulitan', Wajib: 'Tidak', Keterangan: 'Pilih: mudah, sedang, atau sulit.' },
      { Kolom: 'indikator_kompetensi', Wajib: 'Tidak', Keterangan: 'Kompetensi dasar yang diukur soal.' },
      { Kolom: 'kunci_jawaban', Wajib: 'Ya', Keterangan: 'Kunci jawaban acuan guru untuk evaluasi semantik AI.' },
      { Kolom: 'konsep_wajib', Wajib: 'Tidak', Keterangan: 'Poin wajib dipisahkan titik koma (;) atau koma (,).' },
      { Kolom: 'toleransi_alternatif', Wajib: 'Tidak', Keterangan: 'Catatan variasi jawaban alternatif.' },
      { Kolom: 'izinkan_sinonim', Wajib: 'Tidak', Keterangan: 'Ya atau Tidak.' },
      { Kolom: 'ketelitian_rubrik', Wajib: 'Tidak', Keterangan: 'fleksibel, standar, atau ketat.' },
      {
        Kolom: 'bobot_ketepatan_konsep / kelengkapan / pemahaman / contoh',
        Wajib: 'Tidak',
        Keterangan: 'Persentase rubrik (40, 30, 20, 10). Total = 100.',
      },
    ];
    const wsGuide = XLSX.utils.json_to_sheet(guideRows);
    XLSX.utils.book_append_sheet(wb, wsTemplate, 'Template Soal');
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan Pengisian');
    XLSX.writeFile(wb, 'Template_Soal_Esai_EvaluaAI.xlsx');
    onNotify('success', 'Template Excel diunduh');
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = wb.SheetNames[0];
      if (!firstSheetName) {
        onNotify('error', 'File kosong');
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheetName], {
        defval: '',
      });

      if (rawRows.length === 0) {
        onNotify('error', 'Baris kosong');
        setImportRows([]);
        return;
      }

      const pick = (obj: Record<string, unknown>, keys: string[]): string => {
        for (const k of keys) {
          const found = Object.keys(obj).find((ok) => ok.toLowerCase().trim() === k.toLowerCase());
          if (found !== undefined && obj[found] !== null && obj[found] !== undefined) {
            return String(obj[found]).trim();
          }
        }
        return '';
      };

      const parsed = rawRows.map((raw, idx) => {
        const prompt = pick(raw, ['pertanyaan', 'soal', 'prompt']);
        const keyText = pick(raw, ['kunci_jawaban', 'kunci jawaban', 'kunci', 'keyText']);
        const weightStr = pick(raw, ['bobot', 'skor_maksimal', 'weight']);
        const weight = Number(weightStr || 0);
        const diffRaw = pick(raw, ['kesulitan', 'tingkat_kesulitan', 'difficulty']).toLowerCase();
        const difficulty: Question['difficulty'] =
          diffRaw === 'mudah' || diffRaw === 'sulit' ? diffRaw : 'sedang';
        const competencyIndicator = pick(raw, ['indikator_kompetensi', 'indikator', 'competencyIndicator']);
        const conceptsRaw = pick(raw, ['konsep_wajib', 'mandatoryConcepts']);
        const mandatoryConcepts = conceptsRaw
          ? conceptsRaw
              .split(/[;,]/)
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        const alternativeTolerance = pick(raw, ['toleransi_alternatif', 'toleransi', 'alternativeTolerance']);
        const synRaw = pick(raw, ['izinkan_sinonim', 'sinonim', 'allowSynonyms']).toLowerCase();
        const allowSynonyms = synRaw !== 'tidak' && synRaw !== 'false' && synRaw !== '0';
        const strictRaw = pick(raw, ['ketelitian_rubrik', 'ketelitian', 'strictnessLevel']).toLowerCase();
        const strictnessLevel: 'fleksibel' | 'standar' | 'ketat' =
          strictRaw === 'fleksibel' || strictRaw === 'ketat' ? strictRaw : 'standar';

        const wKonsep = Number(pick(raw, ['bobot_ketepatan_konsep']) || 40);
        const wKelengkapan = Number(pick(raw, ['bobot_kelengkapan']) || 30);
        const wPemahaman = Number(pick(raw, ['bobot_pemahaman']) || 20);
        const wContoh = Number(pick(raw, ['bobot_contoh']) || 10);

        const criteria = [
          { name: 'Ketepatan Konsep', description: 'Kebenaran konsep inti terhadap kunci jawaban.', weightPercent: wKonsep },
          { name: 'Kelengkapan Jawaban', description: 'Cakupan seluruh konsep wajib soal.', weightPercent: wKelengkapan },
          { name: 'Penjelasan & Pemahaman', description: 'Kemampuan menjelaskan dengan bahasa sendiri.', weightPercent: wPemahaman },
          { name: 'Contoh atau Penerapan', description: 'Relevansi contoh penerapan nyata.', weightPercent: wContoh },
        ];

        const totalCriteria = criteria.reduce((s, c) => s + c.weightPercent, 0);
        let error: string | null = null;
        if (!prompt) error = 'Pertanyaan kosong';
        else if (!keyText) error = 'Kunci kosong';
        else if (Number.isNaN(weight) || weight <= 0 || weight > 100) error = 'Bobot 1–100';
        else if (Math.round(totalCriteria) !== 100) error = `Rubrik ${totalCriteria}% (harus 100%)`;

        return {
          rowNumber: idx + 1,
          prompt,
          weight,
          difficulty,
          competencyIndicator,
          keyText,
          mandatoryConcepts,
          alternativeTolerance,
          allowSynonyms,
          strictnessLevel,
          criteria,
          error,
        };
      });

      setImportRows(parsed);
    } catch {
      onNotify('error', 'Gagal membaca file');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmBulkImport = async () => {
    if (!selectedExamId) return;
    const validRows = importRows.filter((r) => !r.error);
    if (validRows.length === 0) {
      onNotify('error', 'Tidak ada baris valid');
      return;
    }

    setImporting(true);
    try {
      const res = await apiRequest<{ importedCount: number; totalQuestions: number }>(
        `/api/exams/${selectedExamId}/questions/bulk`,
        {
          method: 'POST',
          body: JSON.stringify({
            mode: importMode,
            items: validRows.map((r) => ({
              prompt: r.prompt,
              weight: r.weight,
              competencyIndicator: r.competencyIndicator,
              difficulty: r.difficulty,
              keyText: r.keyText,
              mandatoryConcepts: r.mandatoryConcepts,
              alternativeTolerance: r.alternativeTolerance,
              allowSynonyms: r.allowSynonyms,
              strictnessLevel: r.strictnessLevel,
              criteria: r.criteria,
            })),
          }),
        }
      );
      onNotify('success', `${res.importedCount} soal diimpor`, `Total ${res.totalQuestions} soal.`);
      setShowImportModal(false);
      setImportRows([]);
      setImportFileName('');
      await loadExamDetail(selectedExamId);
      await loadExamsAndMasters();
    } catch (err) {
      onNotify('error', 'Gagal mengimpor', err instanceof Error ? err.message : undefined);
    } finally {
      setImporting(false);
    }
  };

  const selectedExam = exams.find((e) => e.id === selectedExamId) ?? exams[0];
  const totalActiveExams = exams.filter((e) => e.status === 'ongoing' || e.status === 'published').length;
  const totalParticipants = exams.reduce((sum, e) => sum + e.participantCount, 0);
  const totalUngraded = exams.reduce((sum, e) => sum + e.ungradedCount, 0);
  const totalPendingVerify = exams.reduce((sum, e) => sum + e.pendingVerifyCount, 0);

  if (loading && exams.length === 0) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-3xl ios-glass animate-pulse" />
        ))}
      </div>
    );
  }

  const teacherKpis = [
    {
      label: 'Ujian Aktif',
      value: totalActiveExams,
      icon: FileText,
      tint: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Peserta',
      value: totalParticipants,
      icon: Users,
      tint: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Antre AI',
      value: totalUngraded,
      icon: Bot,
      tint: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Verifikasi',
      value: totalPendingVerify,
      icon: ClipboardCheck,
      tint: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Glass Exam Selector Strip */}
      <div className="no-print rounded-3xl ios-glass p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <select
          value={selectedExamId}
          onChange={(e) => setSelectedExamId(e.target.value)}
          aria-label="Pilih Ujian"
          className="flex-1 min-h-[44px] px-3.5 py-2 text-sm font-semibold rounded-2xl ios-input text-slate-900 dark:text-slate-100"
        >
          {exams.map((ex) => (
            <option key={ex.id} value={ex.id}>
              [{ex.examType}] {ex.title} · {ex.className} ({ex.questionCount} soal)
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-2">
          {selectedExam && (
            <>
              <select
                value={selectedExam.status}
                onChange={(e) => handleUpdateExamStatus(selectedExam.id, e.target.value as ExamStatus)}
                aria-label="Status Ujian"
                className="min-h-[42px] px-3 py-2 text-xs font-semibold rounded-2xl ios-input"
              >
                <option value="draft">Draf</option>
                <option value="published">Terjadwal</option>
                <option value="ongoing">Berlangsung</option>
                <option value="finished">Selesai</option>
                <option value="results_published">Rilis Nilai</option>
              </select>
              <button
                type="button"
                onClick={() => setCloneSourceExam(selectedExam)}
                title="Salin Ujian"
                aria-label="Salin Ujian"
                className="w-[42px] h-[42px] rounded-2xl ios-glass-subtle inline-flex items-center justify-center text-sky-600 dark:text-sky-400 ios-press"
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openEditExamModal(selectedExam)}
                title="Ubah Ujian"
                aria-label="Ubah Ujian"
                className="w-[42px] h-[42px] rounded-2xl ios-glass-subtle inline-flex items-center justify-center text-sky-600 dark:text-sky-400 ios-press"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onAskConfirm({
                    open: true,
                    title: `Hapus Ujian "${selectedExam.title}"?`,
                    description: 'Seluruh soal, kunci jawaban, rubrik, dan riwayat pengerjaan siswa pada ujian ini akan dihapus permanen.',
                    variant: 'danger',
                    confirmLabel: 'Hapus Ujian',
                    onConfirm: () => handleDeleteExam(selectedExam.id),
                  })
                }
                title="Hapus Ujian"
                aria-label="Hapus Ujian"
                className="w-[42px] h-[42px] rounded-2xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 ios-press"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setGuideSection('workflow');
              setShowGuideModal(true);
            }}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10 ios-press whitespace-nowrap shrink-0"
          >
            <HelpCircle className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Panduan</span>
          </button>
          <button
            type="button"
            onClick={openCreateExamModal}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 text-white ios-press whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Ujian</span>
          </button>
        </div>
      </div>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {teacherKpis.map((k) => {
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

          <div className="rounded-3xl ios-glass overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Manajemen Ujian</h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {exams.length} ujian
                </span>
                {exams.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() =>
                      onAskConfirm({
                        open: true,
                        title: `Hapus semua ${exams.length} ujian?`,
                        description:
                          'Seluruh ujian, bank soal, gambar soal, kunci jawaban, rubrik, dan riwayat pengerjaan siswa terkait akan dihapus permanen.',
                        variant: 'danger',
                        confirmLabel: 'Hapus Semua',
                        onConfirm: () => handleBulkDeleteExams(exams.map((ex) => ex.id)),
                      })
                    }
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600/12 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20 ios-press disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Semua</span>
                  </button>
                )}
              </div>
            </div>
            {selectedExamIds.length > 0 && (
              <div className="px-5 py-2.5 bg-rose-500/8 dark:bg-rose-500/12 border-b border-rose-500/20 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {selectedExamIds.length} ujian dipilih
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedExamIds([])}
                    className="min-h-[34px] px-3 py-1 text-xs font-semibold rounded-xl ios-glass-subtle hover:bg-white/80 dark:hover:bg-white/10 ios-press"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() =>
                      onAskConfirm({
                        open: true,
                        title: `Hapus ${selectedExamIds.length} ujian terpilih?`,
                        description:
                          'Seluruh soal, gambar soal, kunci jawaban, rubrik, dan riwayat pengerjaan siswa pada ujian terpilih akan dihapus permanen.',
                        variant: 'danger',
                        confirmLabel: 'Hapus Terpilih',
                        onConfirm: () => handleBulkDeleteExams(selectedExamIds),
                      })
                    }
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Terpilih ({selectedExamIds.length})</span>
                  </button>
                </div>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="pl-5 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua ujian"
                        checked={
                          exams.length > 0 && exams.every((ex) => selectedExamIds.includes(ex.id))
                        }
                        onChange={() =>
                          toggleAllIds(
                            selectedExamIds,
                            exams.map((ex) => ex.id),
                            setSelectedExamIds
                          )
                        }
                        className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-3 font-semibold">Ujian</th>
                    <th className="px-4 py-3 font-semibold">Kelas · Token</th>
                    <th className="px-4 py-3 font-semibold text-right">Soal</th>
                    <th className="px-4 py-3 font-semibold text-right">Peserta</th>
                    <th className="px-4 py-3 font-semibold text-right">Antre AI</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {exams.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                        Belum ada ujian. Klik Buat Ujian untuk mulai menyusun soal.
                      </td>
                    </tr>
                  ) : (
                    exams.map((ex) => {
                      const isChecked = selectedExamIds.includes(ex.id);
                      return (
                        <tr
                          key={ex.id}
                          onClick={() => setSelectedExamId(ex.id)}
                          className={`cursor-pointer ${
                            isChecked
                              ? 'bg-rose-500/8 dark:bg-rose-500/12'
                              : ex.id === selectedExamId
                              ? 'bg-sky-500/10'
                              : 'hover:bg-white/40 dark:hover:bg-white/5'
                          }`}
                        >
                          <td className="pl-5 pr-2 py-3" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Pilih ujian ${ex.title}`}
                              checked={isChecked}
                              onChange={() => toggleId(setSelectedExamIds, ex.id)}
                              className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">{ex.title}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {ex.examType} · {ex.subjectName} · {ex.durationMinutes}m · KKM {ex.kkm}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {ex.className} ·{' '}
                            <span className="font-mono font-bold">{ex.useToken ? ex.tokenCode : '-'}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">{ex.questionCount}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{ex.participantCount}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{ex.ungradedCount}</td>
                          <td className="px-4 py-3 text-xs font-semibold text-sky-600 dark:text-sky-400">
                            <div>
                              {ex.status === 'ongoing' && 'Berlangsung'}
                              {ex.status === 'finished' && 'Selesai'}
                              {ex.status === 'results_published' && 'Rilis'}
                              {ex.status === 'draft' && 'Draf'}
                              {ex.status === 'published' && 'Terjadwal'}
                            </div>
                            {(ex.shuffleQuestions || ex.autoSchedule) && (
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                {ex.shuffleQuestions && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Shuffle className="w-3 h-3" />
                                    Acak
                                  </span>
                                )}
                                {ex.autoSchedule && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Clock className="w-3 h-3" />
                                    Otomatis
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div
                              className="inline-flex items-center gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => setCloneSourceExam(ex)}
                                aria-label="Salin Ujian"
                                title="Salin Ujian ke kelas/semester lain"
                                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-sky-600 dark:text-sky-400 ios-press"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditExamModal(ex)}
                                aria-label="Ubah Ujian"
                                title="Ubah Ujian"
                                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-sky-600 dark:text-sky-400 ios-press"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onAskConfirm({
                                    open: true,
                                    title: `Hapus Ujian "${ex.title}"?`,
                                    description: 'Soal, kunci jawaban, dan data peserta pada ujian ini akan ikut terhapus.',
                                    variant: 'danger',
                                    confirmLabel: 'Hapus',
                                    onConfirm: () => handleDeleteExam(ex.id),
                                  })
                                }
                                aria-label="Hapus Ujian"
                                title="Hapus Ujian"
                                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-3xl ios-glass p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Petunjuk Penggunaan Guru</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Alur lengkap penyusunan soal esai, pengawasan siswa, hingga rilis nilai AI.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGuideSection('workflow');
                  setShowGuideModal(true);
                }}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle text-sky-600 dark:text-sky-400 hover:bg-white/80 dark:hover:bg-white/10 ios-press whitespace-nowrap shrink-0"
              >
                <HelpCircle className="w-4 h-4" />
                <span>Buka Panduan Lengkap</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  step: '01. Buat Jadwal',
                  text: 'Klik Buat Ujian, tentukan kelas, KKM, durasi, token masuk, lalu aktifkan status Berlangsung.',
                  section: 'workflow' as const,
                },
                {
                  step: '02. Soal & Rubrik',
                  text: 'Susun 5–10 soal uraian, tulis ketentuan & rumus di teks soal/kunci, tambahkan gambar pendukung, lalu atur rubrik 100%.',
                  section: 'questions' as const,
                },
                {
                  step: '03. Pantau Siswa',
                  text: 'Awasi progres jawaban & log pelanggaran (copy-paste / pindah tab) secara langsung di tab Bank Soal.',
                  section: 'proctoring' as const,
                },
                {
                  step: '04. Koreksi & Rilis',
                  text: 'Jalankan Koreksi AI, periksa/ubah skor bila perlu, lalu Publikasikan Nilai & unduh laporan Excel.',
                  section: 'grading' as const,
                },
              ].map((card) => (
                <button
                  key={card.step}
                  type="button"
                  onClick={() => {
                    setGuideSection(card.section);
                    setShowGuideModal(true);
                  }}
                  className="text-left p-4 rounded-2xl ios-glass-subtle hover:bg-white/80 dark:hover:bg-white/10 transition-colors space-y-1.5 ios-press"
                >
                  <p className="text-xs font-bold text-sky-600 dark:text-sky-400">{card.step}</p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{card.text}</p>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* LEARNING MATERIALS PER CHAPTER TAB */}
      {activeTab === 'materials' && (
        <MaterialsManager
          materials={materials}
          subjects={masters?.subjects ?? []}
          classes={masters?.classes ?? []}
          defaultSubjectId={selectedExam?.subjectId}
          loading={materialsLoading || loading}
          onReload={loadMaterials}
          onNotify={onNotify}
          onAskConfirm={onAskConfirm}
          onGenerateFromMaterial={(materialId) => {
            if (!selectedExam) {
              onNotify('info', 'Buat ujian terlebih dahulu', 'Tambahkan ujian di Beranda agar soal AI bisa disimpan ke Bank Soal.');
              return;
            }
            if (onNavigateTab) {
              onNavigateTab('builder', { generatorMaterialId: materialId });
            } else {
              setGeneratorMaterialId(materialId);
              setShowAiGeneratorModal(true);
            }
          }}
        />
      )}

      {/* EXAM & QUESTION BUILDER + LIVE MONITOR TAB */}
      {activeTab === 'builder' && selectedExam && (
        <div className="space-y-6">
          <div className="rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    Bank Soal &amp; Rubrik
                  </h3>
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {questions.reduce((s, q) => s + q.weight, 0)} poin ·{' '}
                    {selectedExam.useToken ? selectedExam.tokenCode : 'No Token'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {questions.length > 0 && (
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() =>
                      onAskConfirm({
                        open: true,
                        title: `Kosongkan semua ${questions.length} soal?`,
                        description:
                          'Seluruh soal, gambar soal, kunci jawaban, rubrik, serta jawaban siswa pada ujian ini akan dihapus permanen. Ujian tetap tersimpan.',
                        variant: 'danger',
                        confirmLabel: 'Hapus Semua Soal',
                        onConfirm: () => handleClearAllQuestions(),
                      })
                    }
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-rose-600/12 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20 ios-press whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Hapus Semua Soal</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowQuestionBankModal(true)}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10 ios-press whitespace-nowrap shrink-0"
                >
                  <Library className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>Bank Soal</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGeneratorMaterialId(null);
                    setShowAiGeneratorModal(true);
                  }}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-sky-600/12 text-sky-700 dark:text-sky-300 hover:bg-sky-600/20 ios-press whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Buat Soal AI</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportRows([]);
                    setImportFileName('');
                    setImportMode('append');
                    setShowImportModal(true);
                  }}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press whitespace-nowrap shrink-0"
                >
                  <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>Template</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQForm({
                      questionId: '',
                      prompt: '',
                      weight: 25,
                      competencyIndicator: '',
                      difficulty: 'sedang',
                      imageUrl: '',
                      imageCaption: '',
                      keyText: '',
                      mandatoryConceptsText: '',
                      alternativeTolerance: '',
                      allowSynonyms: true,
                      strictnessLevel: 'standar',
                      criteria: [
                        { name: 'Ketepatan Konsep', description: 'Kebenaran konsep inti terhadap kunci jawaban.', weightPercent: 40 },
                        { name: 'Kelengkapan Jawaban', description: 'Cakupan seluruh konsep wajib soal.', weightPercent: 30 },
                        { name: 'Penjelasan & Pemahaman', description: 'Kemampuan menjelaskan dengan bahasa sendiri.', weightPercent: 20 },
                        { name: 'Contoh atau Penerapan', description: 'Relevansi contoh penerapan nyata.', weightPercent: 10 },
                      ],
                    });
                    setShowQuestionModal(true);
                  }}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Soal Baru</span>
                </button>
              </div>
            </div>

            {questions.length > 0 && (
              <div
                className={`mt-4 px-4 py-2.5 rounded-2xl flex flex-wrap items-center justify-between gap-2 border ${
                  selectedQuestionIds.length > 0
                    ? 'bg-rose-500/8 dark:bg-rose-500/12 border-rose-500/20'
                    : 'ios-glass-subtle border-transparent'
                }`}
              >
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua soal"
                    checked={
                      questions.length > 0 &&
                      questions.every((q) => selectedQuestionIds.includes(q.id))
                    }
                    onChange={() =>
                      toggleAllIds(
                        selectedQuestionIds,
                        questions.map((q) => q.id),
                        setSelectedQuestionIds
                      )
                    }
                    className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                  />
                  <span>
                    {selectedQuestionIds.length > 0
                      ? `${selectedQuestionIds.length} dari ${questions.length} soal dipilih`
                      : `Pilih semua (${questions.length} soal)`}
                  </span>
                </label>
                {selectedQuestionIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedQuestionIds([])}
                      className="min-h-[34px] px-3 py-1 text-xs font-semibold rounded-xl ios-glass-subtle hover:bg-white/80 dark:hover:bg-white/10 ios-press"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus ${selectedQuestionIds.length} soal terpilih?`,
                          description:
                            'Soal yang dipilih beserta gambar, kunci jawaban, rubrik, dan jawaban siswa terkait akan dihapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus Terpilih',
                          onConfirm: () => handleBulkDeleteQuestions(),
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Terpilih ({selectedQuestionIds.length})</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 space-y-3.5">
              {questions.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">Belum ada soal.</p>
              ) : (
                questions.map((q) => {
                  const isSelected = selectedQuestionIds.includes(q.id);
                  return (
                    <div
                      key={q.id}
                      className={`p-4 sm:p-5 rounded-2xl space-y-3 ${
                        isSelected
                          ? 'bg-rose-500/8 dark:bg-rose-500/12 border border-rose-500/25'
                          : 'ios-glass-subtle'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            aria-label={`Pilih soal #${q.number}`}
                            checked={isSelected}
                            onChange={() => toggleId(setSelectedQuestionIds, q.id)}
                            className="w-4 h-4 rounded accent-rose-600 mt-0.5 shrink-0 cursor-pointer"
                          />
                          <div className="space-y-2 min-w-0 flex-1">
                            <p className="text-xs font-bold text-sky-600 dark:text-sky-400">
                              #{q.number} · {q.weight} poin · {q.difficulty}
                              {q.imageUrl ? ' · Bergambar' : ''}
                            </p>
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{q.prompt}</p>
                            {q.imageUrl && (
                              <div className="inline-block rounded-2xl ios-input p-2">
                                <img
                                  src={q.imageUrl}
                                  alt={q.imageCaption || `Gambar Soal ${q.number}`}
                                  referrerPolicy="no-referrer"
                                  className="max-h-40 w-auto rounded-xl object-contain"
                                />
                                {q.imageCaption && (
                                  <p className="mt-1 text-[11px] text-slate-500">{q.imageCaption}</p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            aria-label="Ubah Soal"
                            title="Ubah Soal"
                            onClick={() => {
                              setQForm({
                                questionId: q.id,
                                prompt: q.prompt,
                                weight: q.weight,
                                competencyIndicator: q.competencyIndicator,
                                difficulty: q.difficulty,
                                imageUrl: q.imageUrl || '',
                                imageCaption: q.imageCaption || '',
                                keyText: q.answerKey?.keyText ?? '',
                                mandatoryConceptsText: (q.answerKey?.mandatoryConcepts ?? []).join(', '),
                                alternativeTolerance: q.answerKey?.alternativeTolerance ?? '',
                                allowSynonyms: q.answerKey?.allowSynonyms !== false,
                                strictnessLevel: q.rubric?.strictnessLevel ?? 'standar',
                                criteria:
                                  q.criteria.length > 0
                                    ? q.criteria.map((c) => ({
                                        name: c.name,
                                        description: c.description,
                                        weightPercent: c.weightPercent,
                                      }))
                                    : [
                                        { name: 'Ketepatan Konsep', description: '', weightPercent: 40 },
                                        { name: 'Kelengkapan Jawaban', description: '', weightPercent: 30 },
                                        { name: 'Penjelasan & Pemahaman', description: '', weightPercent: 20 },
                                        { name: 'Contoh atau Penerapan', description: '', weightPercent: 10 },
                                      ],
                              });
                              setShowQuestionModal(true);
                            }}
                            className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center ios-press"
                          >
                            <Edit3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus Soal"
                            title="Hapus Soal"
                            onClick={() =>
                              onAskConfirm({
                                open: true,
                                title: `Hapus Soal #${q.number}?`,
                                description: 'Kunci dan rubrik ikut terhapus.',
                                variant: 'danger',
                                confirmLabel: 'Hapus',
                                onConfirm: () => handleDeleteQuestion(q.id),
                              })
                            }
                            className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-200/60 dark:border-white/10 text-xs">
                        <div>
                          <p className="font-semibold text-slate-500">Kunci Jawaban</p>
                          <p className="mt-1 text-slate-700 dark:text-slate-300 leading-relaxed">
                            {q.answerKey?.keyText || '-'}
                          </p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-500">Rubrik ({q.rubric?.strictnessLevel ?? 'standar'})</p>
                          <div className="mt-1 grid grid-cols-2 gap-1.5 text-slate-700 dark:text-slate-300">
                            {q.criteria.map((c) => (
                              <div key={c.id} className="flex items-center justify-between gap-1">
                                <span className="truncate">{c.name}</span>
                                <span className="font-mono tabular-nums font-bold">{c.weightPercent}%</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Live Student Monitor */}
          <div className="rounded-3xl ios-glass overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  <Eye className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pantau ({selectedExam.className})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => loadExamDetail(selectedExam.id)}
                aria-label="Segarkan"
                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center ios-press"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Siswa</th>
                    <th className="px-4 py-3 font-semibold">NIS</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Progres</th>
                    <th className="px-4 py-3 font-semibold">Integritas</th>
                    <th className="px-5 py-3 font-semibold">Autosave</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {monitorRows.map((m) => (
                    <tr key={m.studentId} className="hover:bg-white/40 dark:hover:bg-white/5">
                      <td className="px-5 py-3 font-semibold">{m.name}</td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">{m.nisNip}</td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {m.attemptStatus === 'not_started' && <span className="text-slate-400">Belum</span>}
                        {m.attemptStatus === 'in_progress' && (
                          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                            <Eye className="w-3.5 h-3.5" /> Aktif
                          </span>
                        )}
                        {m.attemptStatus !== 'not_started' && m.attemptStatus !== 'in_progress' && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Selesai{m.autoSubmitted ? ' (Auto)' : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                        {m.answeredCount}/{m.totalQuestions}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono tabular-nums">
                        {(m.violationCount ?? 0) === 0 ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                            <ShieldCheck className="w-3.5 h-3.5" /> 0
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Keluar {m.tabLeaveCount ?? 0}x · Blokir {m.violationCount ?? 0}x
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">
                        {m.lastSavedAt ? new Date(m.lastSavedAt).toLocaleTimeString('id-ID') : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* AI GRADING & TEACHER VERIFICATION TAB */}
      {activeTab === 'verify' && reviewData && (
        <div className="space-y-6">
          <div className="rounded-3xl ios-glass p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Koreksi AI &amp; Verifikasi
                </h3>
                {reviewData.job.running ? (
                  <p className="text-xs font-mono tabular-nums text-sky-600 dark:text-sky-400">
                    {(reviewData.job.queuePosition ?? 0) > 0
                      ? `Antrean #${reviewData.job.queuePosition} · Menunggu giliran kelas lain`
                      : `Memproses ${reviewData.job.processed}/${reviewData.job.total}`}
                    {(reviewData.job.currentRetry ?? 0) > 0
                      ? ` · Retry ${reviewData.job.currentRetry}/${reviewData.job.maxRetries ?? 3}`
                      : ''}
                    {(reviewData.job.retried ?? 0) > 0 && (reviewData.job.currentRetry ?? 0) === 0
                      ? ` · ${reviewData.job.retried}x retry otomatis`
                      : ''}
                  </p>
                ) : (
                  <div className="space-y-0.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {reviewData.attempts.length} peserta terkumpul
                      {(reviewData.job.failed ?? 0) > 0
                        ? ` · ${reviewData.job.failed} gagal dikoreksi`
                        : ''}
                      {(reviewData.job.retried ?? 0) > 0
                        ? ` · ${reviewData.job.retried}x retry otomatis`
                        : ''}
                    </p>
                    {reviewData.job.lastError && (reviewData.job.failed ?? 0) > 0 && (
                      <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        Kendala terakhir: {reviewData.job.lastError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={reviewData.job.running}
                onClick={() => handleRunBatchAi(false)}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-50 ios-press whitespace-nowrap shrink-0"
              >
                <Bot className="w-4 h-4" />
                <span>Koreksi AI</span>
              </button>
              <button
                type="button"
                disabled={reviewData.job.running}
                onClick={() =>
                  onAskConfirm({
                    open: true,
                    title: 'Koreksi Ulang Semua?',
                    description: 'Mengevaluasi ulang seluruh jawaban dengan AI.',
                    confirmLabel: 'Ulangi',
                    onConfirm: () => handleRunBatchAi(true),
                  })
                }
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle disabled:opacity-50 ios-press whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Ulang</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onAskConfirm({
                    open: true,
                    title: 'Publikasikan Nilai?',
                    description: 'Siswa dapat melihat nilai akhir dan umpan balik.',
                    confirmLabel: 'Rilis',
                    onConfirm: handlePublishResults,
                  })
                }
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white ios-press whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Rilis Nilai</span>
              </button>
            </div>
          </div>

          {reviewData.attempts.length === 0 ? (
            <div className="rounded-3xl ios-glass p-10 text-center text-xs text-slate-500">
              Belum ada jawaban terkumpul.
            </div>
          ) : (
            <div className="space-y-5">
              {reviewData.attempts.map((attRow) => (
                <div key={attRow.attempt.id} className="rounded-3xl ios-glass overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        {attRow.student?.name || 'Siswa'} · {attRow.student?.nisNip || '-'}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {attRow.attempt.submittedAt
                          ? new Date(attRow.attempt.submittedAt).toLocaleString('id-ID')
                          : '-'}
                      </p>
                    </div>
                    {attRow.result && (
                      <div className="text-right font-mono tabular-nums">
                        <p className="text-sm font-bold text-sky-600 dark:text-sky-400">
                          {attRow.result.totalFinalScore}/{attRow.result.maxPossibleScore} (
                          {attRow.result.percentageScore}%)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          AI: {attRow.result.totalAiScore} · {attRow.result.passedKkm ? 'Tuntas' : 'Remedial'}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="divide-y divide-slate-200/50 dark:divide-white/10">
                    {attRow.items.map((item) => {
                      const ans = item.answer;
                      const ev = item.aiEvaluation;
                      const rev = item.teacherReview;
                      const draft = ans ? verifyDrafts[ans.id] : undefined;

                      return (
                        <div key={item.question.id} className="p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-bold text-sky-600 dark:text-sky-400">
                                Soal #{item.question.number} ({item.question.weight})
                              </span>
                              {ev?.needsManualReview && (
                                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                                  <AlertTriangle className="w-3.5 h-3.5" /> Tinjau
                                </span>
                              )}
                              {ev?.promptInjectionDetected && (
                                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                                  <ShieldAlert className="w-3.5 h-3.5" /> Manipulasi
                                </span>
                              )}
                            </div>

                            {ans && (
                              <button
                                type="button"
                                disabled={evaluatingSingleId === ans.id}
                                onClick={() => handleRunSingleAi(ans.id)}
                                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl ios-glass-subtle disabled:opacity-50 ios-press"
                              >
                                <Bot className="w-3.5 h-3.5 text-sky-600" />
                                <span>{evaluatingSingleId === ans.id ? 'Menilai...' : 'Nilai AI'}</span>
                              </button>
                            )}
                          </div>

                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.question.prompt}
                          </p>
                          {item.question.imageUrl && (
                            <div className="inline-block rounded-2xl ios-input p-2">
                              <img
                                src={item.question.imageUrl}
                                alt={item.question.imageCaption || `Gambar Soal ${item.question.number}`}
                                referrerPolicy="no-referrer"
                                className="max-h-44 w-auto rounded-xl object-contain"
                              />
                            </div>
                          )}

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            <div className="p-3.5 rounded-2xl ios-glass-subtle">
                              <p className="text-[11px] font-semibold text-slate-500 mb-1">
                                Jawaban ({ans?.wordCount ?? 0} kata)
                              </p>
                              <p className="text-sm leading-relaxed whitespace-pre-wrap">
                                {ans?.answerText || '(Kosong)'}
                              </p>
                            </div>
                            <div className="p-3.5 rounded-2xl ios-glass-subtle">
                              <p className="text-[11px] font-semibold text-slate-500 mb-1">Kunci Guru</p>
                              <p className="text-sm leading-relaxed">{item.question.answerKey?.keyText || '-'}</p>
                            </div>
                          </div>

                          {ev && (
                            <div className="p-4 rounded-2xl ios-glass-subtle space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-white/10 text-xs">
                                <span className="font-semibold">
                                  Substansi:{' '}
                                  <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                                    {ev.substanceMatchPercent}%
                                  </span>
                                </span>
                                <span className="font-mono font-bold tabular-nums">
                                  Skor AI: {ev.aiScore}/{ev.maxScore}
                                </span>
                              </div>
                              <p className="text-xs leading-relaxed">{ev.reasoning}</p>
                              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                                {ev.criteriaScores.map((cs, i) => (
                                  <div key={i} className="p-2.5 rounded-xl ios-input text-xs">
                                    <div className="flex items-center justify-between font-semibold">
                                      <span className="truncate">{cs.criterionName}</span>
                                      <span className="font-mono tabular-nums ml-1">{cs.score}</span>
                                    </div>
                                    <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                                      {cs.weightPercent}%
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {ans && draft && (
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
                              <div className="w-full sm:w-28">
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Skor (0-{item.question.weight})
                                </label>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={item.question.weight}
                                  value={draft.score}
                                  onChange={(e) =>
                                    setVerifyDrafts((prev) => ({
                                      ...prev,
                                      [ans.id]: { ...draft, score: e.target.value },
                                    }))
                                  }
                                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                                />
                              </div>
                              <div className="flex-1">
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Catatan</label>
                                <input
                                  type="text"
                                  value={draft.notes}
                                  onChange={(e) =>
                                    setVerifyDrafts((prev) => ({
                                      ...prev,
                                      [ans.id]: { ...draft, notes: e.target.value },
                                    }))
                                  }
                                  placeholder="Catatan guru..."
                                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleVerifyAnswer(ans.id)}
                                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press whitespace-nowrap shrink-0"
                              >
                                <ClipboardCheck className="w-4 h-4" />
                                <span>{rev ? 'Perbarui' : 'Verifikasi'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* REPORTS & EXPORT TAB */}
      {activeTab === 'reports' && report && (
        <div className="space-y-6">
          <div className="print-only pb-4 mb-4 border-b-2 border-slate-900">
            <h1 className="text-xl font-bold">LAPORAN HASIL UJIAN ESAI BERBASIS AI</h1>
            <p className="text-sm mt-1">
              {report.exam.title} · {report.exam.subjectName} · {report.exam.className}
            </p>
          </div>

          <div className="no-print rounded-3xl ios-glass p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <BarChart3 className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {report.exam.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {report.exam.className} · KKM {report.exam.kkm}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white ios-press"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
              >
                <Printer className="w-4 h-4" />
                <span>PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            {[
              { label: 'Peserta', val: report.summary.participantCount, icon: Users, tint: 'bg-sky-500/15 text-sky-600' },
              { label: 'Rata-rata', val: report.summary.averageScore, icon: BarChart3, tint: 'bg-teal-500/15 text-teal-600' },
              { label: 'Tertinggi', val: report.summary.highestScore, icon: TrendingUp, tint: 'bg-emerald-500/15 text-emerald-600' },
              { label: 'Terendah', val: report.summary.lowestScore, icon: TrendingDown, tint: 'bg-rose-500/15 text-rose-600' },
              { label: 'Tuntas', val: `${report.summary.passRate}%`, icon: Award, tint: 'bg-indigo-500/15 text-indigo-600' },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="rounded-3xl ios-glass p-4 space-y-2.5">
                  <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${k.tint}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums">{k.val}</p>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{k.label}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 print-break-inside-avoid">
            <div className="rounded-3xl ios-glass p-5">
              <h4 className="text-sm font-bold mb-3">Nilai Siswa (%)</h4>
              <ChartCanvas
                type="bar"
                labels={report.studentRows.length ? report.studentRows.map((s) => s.studentName.split(' ')[0]) : ['-']}
                datasets={[
                  {
                    label: 'Nilai (%)',
                    data: report.studentRows.length ? report.studentRows.map((s) => s.percentageScore) : [0],
                    backgroundColor: report.studentRows.map((s) =>
                      s.passedKkm ? (darkMode ? '#38bdf8' : '#0284c7') : '#e11d48'
                    ),
                  },
                ]}
                darkMode={darkMode}
                height={210}
                maxY={100}
              />
            </div>

            <div className="rounded-3xl ios-glass p-5">
              <h4 className="text-sm font-bold mb-3">Capaian Per Soal (%)</h4>
              <ChartCanvas
                type="bar"
                labels={report.questionAnalysis.map((q) => `#${q.number}`)}
                datasets={[
                  {
                    label: 'Rata-rata (%)',
                    data: report.questionAnalysis.map((q) => q.averagePercent),
                    backgroundColor: report.questionAnalysis.map((q) => (q.needsRemedial ? '#d97706' : '#0d9488')),
                  },
                ]}
                darkMode={darkMode}
                height={210}
                maxY={100}
              />
            </div>
          </div>

          <ExamAnalysisPanel report={report} darkMode={darkMode} />

          <div className="rounded-3xl ios-glass overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10">
              <h4 className="text-sm font-bold">Rekap Nilai</h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Siswa</th>
                    <th className="px-4 py-3 font-semibold text-right">AI</th>
                    <th className="px-4 py-3 font-semibold text-right">Guru</th>
                    <th className="px-4 py-3 font-semibold text-right">%</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {report.studentRows.map((r) => (
                    <tr key={r.studentId}>
                      <td className="px-5 py-3">
                        <span className="font-mono text-xs text-slate-500 mr-2">{r.nisNip}</span>
                        <span className="font-semibold">{r.studentName}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{r.totalAiScore}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">{r.totalFinalScore}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">{r.percentageScore}</td>
                      <td className="px-5 py-3 text-xs font-semibold">
                        {r.passedKkm ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Tuntas</span>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-400">Remedial</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT EXAM MODAL */}
      {showExamModal && masters && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-xl rounded-3xl ios-glass-bar p-5 sm:p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/60 dark:border-white/10">
              <h3 className="text-base font-bold">{editingExamId ? 'Ubah Ujian' : 'Ujian Baru'}</h3>
              <button
                type="button"
                onClick={() => {
                  setShowExamModal(false);
                  setEditingExamId(null);
                }}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveExam} className="mt-4 space-y-3">
              <input
                type="text"
                required
                placeholder="Nama Ujian"
                value={examForm.title}
                onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={examForm.examType}
                  onChange={(e) => setExamForm({ ...examForm, examType: e.target.value as ExamType })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="Harian">Harian</option>
                  <option value="Sumatif">Sumatif</option>
                  <option value="PTS">PTS</option>
                  <option value="PAS">PAS</option>
                  <option value="Kompetensi">Kompetensi</option>
                </select>
                <select
                  value={examForm.subjectId}
                  onChange={(e) => setExamForm({ ...examForm, subjectId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  {masters.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <select
                  value={examForm.departmentId}
                  onChange={(e) => setExamForm({ ...examForm, departmentId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  {masters.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code}
                    </option>
                  ))}
                </select>
                <select
                  value={examForm.classId}
                  onChange={(e) => setExamForm({ ...examForm, classId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  {masters.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={examForm.academicYearId}
                  onChange={(e) => setExamForm({ ...examForm, academicYearId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  {masters.academicYears.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.yearLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="number"
                  min={5}
                  max={240}
                  placeholder="Menit"
                  value={examForm.durationMinutes}
                  onChange={(e) => setExamForm({ ...examForm, durationMinutes: Number(e.target.value) })}
                  className="min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="KKM"
                  value={examForm.kkm}
                  onChange={(e) => setExamForm({ ...examForm, kkm: Number(e.target.value) })}
                  className="min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                />
                <input
                  type="text"
                  placeholder="Token"
                  value={examForm.tokenCode}
                  onChange={(e) => setExamForm({ ...examForm, tokenCode: e.target.value.toUpperCase() })}
                  className="min-h-[42px] px-3 py-2 text-sm font-mono uppercase rounded-2xl ios-input"
                />
              </div>
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={examForm.useToken}
                    onChange={(e) => setExamForm({ ...examForm, useToken: e.target.checked })}
                  />
                  <span>Wajibkan Token</span>
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={examForm.shuffleQuestions}
                    onChange={(e) => setExamForm({ ...examForm, shuffleQuestions: e.target.checked })}
                  />
                  <span>Acak Urutan Soal per Siswa (terkunci selama ujian)</span>
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={examForm.autoSchedule}
                    onChange={(e) => setExamForm({ ...examForm, autoSchedule: e.target.checked })}
                  />
                  <span>Jadwal Buka &amp; Tutup Otomatis sesuai jam</span>
                </label>
              </div>
              {examForm.autoSchedule && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Waktu Buka (Mulai)
                    </span>
                    <input
                      type="datetime-local"
                      required
                      value={examForm.startLocal}
                      onChange={(e) => setExamForm({ ...examForm, startLocal: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 text-xs rounded-2xl ios-input"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Waktu Tutup (Selesai)
                    </span>
                    <input
                      type="datetime-local"
                      required
                      value={examForm.endLocal}
                      onChange={(e) => setExamForm({ ...examForm, endLocal: e.target.value })}
                      className="w-full min-h-[42px] px-3 py-2 text-xs rounded-2xl ios-input"
                    />
                  </label>
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowExamModal(false)}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-2xl bg-sky-600 text-white ios-press"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUESTION + PICTURE UPLOAD + RUBRIC MODAL */}
      {showQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl ios-glass-bar p-5 sm:p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/60 dark:border-white/10">
              <h3 className="text-base font-bold">{qForm.questionId ? 'Ubah Soal' : 'Soal Baru'}</h3>
              <button
                type="button"
                onClick={() => setShowQuestionModal(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveQuestion} className="mt-4 space-y-3.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Pertanyaan Uraian
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSymbolTarget((prev) => (prev === 'prompt' ? null : 'prompt'))}
                    className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-xl ios-press ${
                      symbolTarget === 'prompt'
                        ? 'bg-sky-600 text-white'
                        : 'ios-glass-subtle text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Sigma className="w-3.5 h-3.5" />
                    <span>Simbol</span>
                  </button>
                </div>
                <SymbolKeyboard
                  open={symbolTarget === 'prompt'}
                  onClose={() => setSymbolTarget(null)}
                  onInsert={(sym) =>
                    insertTextAtCursor(promptTextareaRef.current, qForm.prompt, sym, (next) =>
                      setQForm((prev) => ({ ...prev, prompt: next }))
                    )
                  }
                />
                <textarea
                  ref={promptTextareaRef}
                  rows={3}
                  required
                  placeholder="Pertanyaan uraian..."
                  value={qForm.prompt}
                  onChange={(e) => setQForm({ ...qForm, prompt: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-2xl ios-input"
                />
              </div>

              <div className="p-3.5 rounded-2xl ios-glass-subtle space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold inline-flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-sky-600" />
                    <span>Gambar Soal (Opsional, maks 3 MB)</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-sky-600 text-white cursor-pointer ios-press">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'Mengunggah...' : qForm.imageUrl ? 'Ganti' : 'Unggah'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        disabled={uploadingImage}
                        onChange={handleQuestionImageUpload}
                        className="hidden"
                      />
                    </label>
                    {qForm.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setQForm({ ...qForm, imageUrl: '', imageCaption: '' })}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold rounded-xl text-rose-600 ios-glass-subtle"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Gambar hanya sebagai ilustrasi pendukung bagi siswa dan tidak dibaca oleh AI. Tuliskan ketentuan soal dan rumus yang diperlukan di kolom Pertanyaan serta Kunci Jawaban.
                </p>
                {qForm.imageUrl && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center pt-2 border-t border-slate-200/60 dark:border-white/10">
                    <div className="sm:col-span-5 rounded-xl ios-input p-1.5 flex justify-center">
                      <img
                        src={qForm.imageUrl}
                        alt={qForm.imageCaption || 'Pratinjau'}
                        referrerPolicy="no-referrer"
                        className="max-h-32 w-auto rounded-lg object-contain"
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <input
                        type="text"
                        value={qForm.imageCaption}
                        onChange={(e) => setQForm({ ...qForm, imageCaption: e.target.value })}
                        placeholder="Keterangan gambar..."
                        className="w-full min-h-[40px] px-3 py-2 text-xs rounded-2xl ios-input"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <input
                  type="number"
                  min={1}
                  max={100}
                  required
                  placeholder="Bobot"
                  value={qForm.weight}
                  onChange={(e) => setQForm({ ...qForm, weight: Number(e.target.value) })}
                  className="min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                />
                <select
                  value={qForm.difficulty}
                  onChange={(e) =>
                    setQForm({ ...qForm, difficulty: e.target.value as Question['difficulty'] })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="mudah">Mudah</option>
                  <option value="sedang">Sedang</option>
                  <option value="sulit">Sulit</option>
                </select>
                <select
                  value={qForm.strictnessLevel}
                  onChange={(e) =>
                    setQForm({
                      ...qForm,
                      strictnessLevel: e.target.value as 'fleksibel' | 'standar' | 'ketat',
                    })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="fleksibel">Fleksibel</option>
                  <option value="standar">Standar</option>
                  <option value="ketat">Ketat</option>
                </select>
              </div>

              <input
                type="text"
                value={qForm.competencyIndicator}
                onChange={(e) => setQForm({ ...qForm, competencyIndicator: e.target.value })}
                placeholder="Indikator kompetensi..."
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Kunci Jawaban Guru
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSymbolTarget((prev) => (prev === 'keyText' ? null : 'keyText'))}
                    className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-xl ios-press ${
                      symbolTarget === 'keyText'
                        ? 'bg-sky-600 text-white'
                        : 'ios-glass-subtle text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Sigma className="w-3.5 h-3.5" />
                    <span>Simbol</span>
                  </button>
                </div>
                <SymbolKeyboard
                  open={symbolTarget === 'keyText'}
                  onClose={() => setSymbolTarget(null)}
                  onInsert={(sym) =>
                    insertTextAtCursor(keyTextareaRef.current, qForm.keyText, sym, (next) =>
                      setQForm((prev) => ({ ...prev, keyText: next }))
                    )
                  }
                />
                <textarea
                  ref={keyTextareaRef}
                  rows={3}
                  required
                  placeholder="Kunci jawaban guru..."
                  value={qForm.keyText}
                  onChange={(e) => setQForm({ ...qForm, keyText: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-2xl ios-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={qForm.mandatoryConceptsText}
                  onChange={(e) => setQForm({ ...qForm, mandatoryConceptsText: e.target.value })}
                  placeholder="Konsep wajib (pisah koma)"
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
                <input
                  type="text"
                  value={qForm.alternativeTolerance}
                  onChange={(e) => setQForm({ ...qForm, alternativeTolerance: e.target.value })}
                  placeholder="Toleransi sinonim/alternatif"
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Rubrik (Total 100%)</span>
                  <span className="font-mono tabular-nums">
                    {qForm.criteria.reduce((s, c) => s + Number(c.weightPercent), 0)}%
                  </span>
                </div>
                {qForm.criteria.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      required
                      value={c.name}
                      onChange={(e) => {
                        const next = [...qForm.criteria];
                        next[idx] = { ...c, name: e.target.value };
                        setQForm({ ...qForm, criteria: next });
                      }}
                      className="col-span-5 px-2.5 py-1.5 text-xs rounded-xl ios-input"
                    />
                    <input
                      type="text"
                      value={c.description}
                      onChange={(e) => {
                        const next = [...qForm.criteria];
                        next[idx] = { ...c, description: e.target.value };
                        setQForm({ ...qForm, criteria: next });
                      }}
                      className="col-span-5 px-2.5 py-1.5 text-xs rounded-xl ios-input"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={c.weightPercent}
                      onChange={(e) => {
                        const next = [...qForm.criteria];
                        next[idx] = { ...c, weightPercent: Number(e.target.value) };
                        setQForm({ ...qForm, criteria: next });
                      }}
                      className="col-span-2 px-2 py-1.5 text-xs font-mono tabular-nums rounded-xl ios-input"
                    />
                  </div>
                ))}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuestionModal(false)}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-2xl bg-sky-600 text-white ios-press"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK TEMPLATE UPLOAD MODAL */}
      {showImportModal && selectedExam && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl ios-glass-bar p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/60 dark:border-white/10">
              <div>
                <h3 className="text-base font-bold">Impor Template Soal</h3>
                <p className="text-xs text-slate-500">{selectedExam.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl ios-glass-subtle flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold">01. Unduh Template</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadQuestionTemplate('xlsx')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-emerald-600 text-white ios-press"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>XLSX</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadQuestionTemplate('csv')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <div className="p-5 rounded-2xl ios-glass-subtle text-center space-y-3">
              <p className="text-xs font-semibold">
                02. {importFileName || 'Pilih File Template (.xlsx / .csv)'}
              </p>
              <label className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 text-white cursor-pointer ios-press">
                <Upload className="w-4 h-4" />
                <span>Pilih File</span>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFileChange} className="hidden" />
              </label>
            </div>

            {importRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold tabular-nums">
                    Valid: {importRows.filter((r) => !r.error).length} · Error: {importRows.filter((r) => r.error).length}
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="importMode"
                        checked={importMode === 'append'}
                        onChange={() => setImportMode('append')}
                      />
                      <span>Tambahkan</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="importMode"
                        checked={importMode === 'replace'}
                        onChange={() => setImportMode('replace')}
                      />
                      <span>Ganti Semua</span>
                    </label>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-2xl ios-input max-h-60 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-slate-200/60 dark:border-white/10">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Pertanyaan</th>
                        <th className="px-3 py-2 text-right">Bobot</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                      {importRows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-3 py-2 font-mono">{row.rowNumber}</td>
                          <td className="px-3 py-2 max-w-xs truncate">{row.prompt || '-'}</td>
                          <td className="px-3 py-2 text-right font-mono">{row.weight}</td>
                          <td className="px-3 py-2 font-semibold">
                            {row.error ? (
                              <span className="text-rose-600">{row.error}</span>
                            ) : (
                              <span className="text-emerald-600">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing || importRows.filter((r) => !r.error).length === 0}
                onClick={handleConfirmBulkImport}
                className="min-h-[42px] px-5 py-2 text-xs font-semibold rounded-2xl bg-sky-600 text-white disabled:opacity-50 ios-press"
              >
                {importing ? 'Mengimpor...' : `Impor (${importRows.filter((r) => !r.error).length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TEACHER USER GUIDE MODAL */}
      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-md p-3 sm:p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl ios-glass-bar p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    Petunjuk Penggunaan Guru
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    Panduan lengkap pengelolaan ujian esai, koreksi AI, dan pengawasan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Tutup Panduan"
                className="w-10 h-10 rounded-2xl ios-glass-subtle flex items-center justify-center shrink-0 ios-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl ios-glass-subtle">
              {[
                { id: 'workflow' as const, label: '01. Alur Ujian' },
                { id: 'questions' as const, label: '02. Soal & Simbol' },
                { id: 'grading' as const, label: '03. Koreksi AI & Laporan' },
                { id: 'proctoring' as const, label: '04. Pengawasan Siswa' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGuideSection(tab.id)}
                  className={`flex-1 min-w-[130px] min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
                    guideSection === tab.id
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {guideSection === 'workflow' && (
              <div className="space-y-3 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">01. Membuat &amp; Mengatur Ujian</h4>
                  <p>
                    Klik tombol <span className="font-semibold">Buat Ujian</span> di bilah atas, lalu lengkapi Judul Ujian,
                    Jenis (Harian/PTS/PAS/Sumatif), Mata Pelajaran, Kelas, Durasi (menit), dan KKM.
                  </p>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                    <li><span className="font-semibold text-slate-900 dark:text-white">Wajib Token:</span> Bagikan kode token sesaat sebelum sesi dimulai agar siswa tidak mengakses soal terlalu dini.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Acak Urutan Soal:</span> Nomor soal diacak per siswa dan dikunci otomatis selama ujian berlangsung untuk meminimalkan kecurangan.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Jadwal Buka &amp; Tutup Otomatis:</span> Tetapkan jam mulai dan jam selesai agar status ujian terbuka dan berakhir sendiri tanpa klik manual. Sisa waktu siswa otomatis dibatasi hingga jam tutup ujian.</li>
                  </ul>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">02. Memahami Status Ujian</h4>
                  <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                    <li><span className="font-semibold text-slate-900 dark:text-white">Draf:</span> Ujian masih disusun dan belum terlihat oleh siswa.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Terjadwal / Berlangsung:</span> Ujian aktif dan dapat dikerjakan oleh siswa di kelas terkait (menunggu jam buka bila jadwal otomatis aktif).</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Selesai:</span> Sesi ditutup otomatis atau manual; siswa tidak bisa memulai lagi, guru siap menjalankan koreksi AI.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Rilis Nilai:</span> Skor akhir, saran perbaikan, dan tautan materi remedial tampil di portal nilai siswa.</li>
                  </ul>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">03. Salin, Ubah &amp; Menghapus Ujian</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Klik ikon <span className="font-semibold text-slate-900 dark:text-white">Salin</span> untuk menduplikasi ujian beserta seluruh soal, gambar, kunci jawaban, dan rubriknya ke kelas atau semester lain tanpa input ulang (status awal otomatis Draf dengan token baru). Gunakan ikon pensil untuk memperbarui detail ujian.
                  </p>
                  <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                    <li><span className="font-semibold text-slate-900 dark:text-white">Hapus satuan:</span> Klik ikon tempat sampah pada kartu ujian terkait.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Hapus beberapa:</span> Centang beberapa ujian lalu klik <span className="font-semibold text-slate-900 dark:text-white">Hapus Terpilih</span>.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Hapus sekaligus:</span> Klik <span className="font-semibold text-slate-900 dark:text-white">Hapus Semua</span> untuk membersihkan daftar ujian milik Anda.</li>
                  </ul>
                  <p className="text-slate-500 dark:text-slate-400">
                    Guru hanya dapat mengubah atau menghapus ujian buatannya sendiri. Menghapus ujian akan ikut menghapus seluruh soal, file gambar soal, jawaban, serta hasil koreksi terkait secara permanen.
                  </p>
                </div>
              </div>
            )}

            {guideSection === 'questions' && (
              <div className="space-y-3 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">01. Jumlah Soal Ideal &amp; Bobot Nilai</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Disarankan menyusun <span className="font-semibold text-slate-900 dark:text-white">5–10 soal uraian</span> per sesi (maksimal 15 soal untuk uraian pendek) agar siswa fokus dan pemrosesan koreksi AI berlangsung cepat. Atur total bobot poin seluruh soal menjadi 100 agar mudah dibaca.
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">02. Soal Bergambar &amp; Keyboard Simbol (Σ)</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Pada form tambah/edit soal, Anda dapat mengunggah gambar grafik, diagram, atau ilustrasi (PNG/JPG/WEBP/GIF maks. 3 MB) untuk <span className="font-semibold text-slate-900 dark:text-white">memperjelas tampilan soal bagi siswa</span>. Klik tombol <span className="font-semibold text-slate-900 dark:text-white">Simbol (Σ)</span> pada kolom Pertanyaan maupun Kunci Jawaban untuk menyisipkan simbol Matematika, Fisika, Kimia, atau operator Pemrograman.
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Penting: Gambar soal tidak dikirim ke AI saat koreksi. Pastikan seluruh ketentuan soal, data, maupun rumus yang diperlukan sudah ditulis lengkap di teks Pertanyaan dan Kunci Jawaban. File gambar otomatis dibersihkan saat soal atau ujian dihapus.
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">03. Kunci Jawaban, Rubrik &amp; Impor Template</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Lengkapi Kunci Jawaban, Konsep Wajib (pisahkan dengan koma), Toleransi Alternatif, serta pilih ketelitian rubrik (<span className="italic">Fleksibel / Standar / Ketat</span>). Pastikan jumlah persentase 4 kriteria rubrik tepat <span className="font-semibold">100%</span>. Untuk unggah banyak soal sekaligus, gunakan tombol <span className="font-semibold">Template</span> (.xlsx/.csv).
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">04. Bahan Belajar per Bab &amp; Buat Soal AI</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Unggah bahan belajar per bab (PDF teks, DOCX, TXT/MD/CSV maks. 5 MB atau tempel teks) di menu <span className="font-semibold text-slate-900 dark:text-white">Bahan Belajar</span>. Dari <span className="font-semibold text-slate-900 dark:text-white">Bank Soal</span>, klik <span className="font-semibold text-slate-900 dark:text-white">Buat Soal AI</span> untuk menyusun draf soal, kunci jawaban, dan 4 kriteria rubrik (100%) otomatis—wajib Anda tinjau dan dapat diedit sebelum disimpan. Aktifkan opsi <span className="font-semibold">Bagikan ke Siswa</span> agar bab tersebut tampil di tab Materi siswa dan tautan remedial nilai.
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">05. Bank Soal Lintas Ujian (Pakai Ulang Soal)</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Di toolbar penyusunan soal ujian, klik <span className="font-semibold text-slate-900 dark:text-white">Bank Soal</span> untuk mencari soal dari ujian lain milik Anda (atau seluruh ujian bagi Admin) berdasarkan mata pelajaran, tingkat kesulitan, atau kata kunci. Centang soal yang diinginkan lalu impor sekali klik lengkap dengan kunci jawaban, gambar, dan rubriknya.
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">06. Menghapus Soal (Satuan, Terpilih, atau Semua)</h4>
                  <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                    <li><span className="font-semibold text-slate-900 dark:text-white">Hapus satuan:</span> Klik ikon tempat sampah pada kartu soal yang ingin dihapus.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Hapus beberapa:</span> Centang beberapa soal lalu klik <span className="font-semibold text-slate-900 dark:text-white">Hapus Terpilih</span>.</li>
                    <li><span className="font-semibold text-slate-900 dark:text-white">Kosongkan bank soal:</span> Klik <span className="font-semibold text-slate-900 dark:text-white">Hapus Semua Soal</span> untuk menghapus seluruh soal tanpa menghapus ujiannya.</li>
                  </ul>
                  <p className="text-slate-500 dark:text-slate-400">
                    Nomor urut soal yang tersisa otomatis disesuaikan kembali, dan gambar soal yang sudah tidak terpakai akan dibersihkan otomatis.
                  </p>
                </div>
              </div>
            )}

            {guideSection === 'grading' && (
              <div className="space-y-3 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">01. Antrean Koreksi AI &amp; Retry Otomatis</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Buka menu <span className="font-semibold text-slate-900 dark:text-white">Koreksi AI</span>, pilih ujian, lalu klik <span className="font-semibold">Koreksi AI</span>. Jika beberapa kelas diproses bersamaan, sistem menata pekerjaan dalam <span className="font-semibold text-slate-900 dark:text-white">antrean berurutan</span> dan menampilkan posisi antrean. Saat model AI sibuk atau terjadi gangguan sementara (batas laju/timeout), sistem otomatis mencoba ulang hingga <span className="font-semibold text-slate-900 dark:text-white">3 kali</span> dengan jeda bertahap.
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    AI menilai murni berdasarkan teks pertanyaan, <span className="font-semibold">kunci jawaban guru</span>, dan bobot rubrik (tidak membaca gambar soal). Jika muncul peringatan kendala kuota harian atau konfigurasi kunci API, proses berhenti otomatis dan pesan kendala tampil di bagian atas halaman. Admin dapat mengganti model AI di menu <span className="font-semibold">Mesin AI &amp; Kuota</span>.
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">02. Verifikasi &amp; Penyesuaian Nilai Guru</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Guru tetap memegang kendali akhir. Prioritaskan pemeriksaan pada jawaban yang ditandai perlu tinjauan manual (termasuk indikasi manipulasi teks atau <span className="italic">prompt injection</span>). Anda dapat mengubah skor per nomor pada kotak skor final, menambahkan catatan guru, menekan <span className="font-semibold">Simpan</span>, lalu klik <span className="font-semibold">Publikasikan Nilai</span>.
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">03. Analisis Butir Soal, Remedial &amp; Ekspor</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Di menu <span className="font-semibold text-slate-900 dark:text-white">Laporan</span>, pantau rata-rata kelas, tingkat ketuntasan KKM, indikator soal yang paling banyak gagal (rekomendasi remedial), serta unduh rekap nilai ke <span className="font-semibold">Excel (.xlsx)</span>, <span className="font-semibold">CSV</span>, atau cetak langsung.
                  </p>
                </div>
              </div>
            )}

            {guideSection === 'proctoring' && (
              <div className="space-y-3 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">01. Proteksi Otomatis di Ruang Ujian Siswa</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Saat siswa memulai ujian, sistem mewajibkan persetujuan tata tertib, mengaktifkan mode layar penuh, serta memblokir fungsi Copy, Cut, Paste, Klik Kanan, Seret-Lepas teks, dan pintasan keyboard (<span className="font-mono">Ctrl+C/V/X</span>, <span className="font-mono">F12</span>, <span className="font-mono">PrintScreen</span>).
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">02. Batas Keluar Halaman &amp; Submit Otomatis</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Setiap perpindahan tab browser, berpindah aplikasi, atau keluar dari layar penuh memunculkan peringatan langsung kepada siswa. Jika siswa keluar halaman mencapai <span className="font-semibold text-rose-600 dark:text-rose-400">5 kali</span>, ujian otomatis dikumpulkan.
                  </p>
                </div>
                <div className="p-4 rounded-2xl ios-glass-subtle space-y-1.5">
                  <h4 className="font-bold text-slate-900 dark:text-white">03. Membaca Log Pantau Pengawas</h4>
                  <p className="text-slate-600 dark:text-slate-300">
                    Di bagian bawah tab <span className="font-semibold text-slate-900 dark:text-white">Bank Soal</span> (panel Pantau Peserta), guru dapat melihat status pengerjaan, jumlah soal terjawab, serta total pelanggaran integritas dan keterangan pelanggaran terakhir setiap siswa.
                  </p>
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  setShowGuideModal(false);
                  openCreateExamModal();
                }}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle text-sky-600 dark:text-sky-400 ios-press"
              >
                <Plus className="w-4 h-4" />
                <span>Mulai Buat Ujian</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[42px] px-5 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
              >
                Mengerti &amp; Tutup
              </button>
            </div>
          </div>
        </div>
      )}
      {selectedExam && (
        <AiQuestionGeneratorModal
          open={showAiGeneratorModal}
          examId={selectedExam.id}
          examTitle={selectedExam.title}
          examSubjectId={selectedExam.subjectId}
          materials={materials}
          preselectedMaterialId={generatorMaterialId}
          onClose={() => {
            setShowAiGeneratorModal(false);
            setGeneratorMaterialId(null);
          }}
          onSaved={async () => {
            await loadExamDetail(selectedExam.id);
            await loadExamsAndMasters();
            onExamsChanged?.();
          }}
          onNotify={onNotify}
        />
      )}
      {selectedExam && (
        <QuestionBankModal
          open={showQuestionBankModal}
          targetExamId={selectedExam.id}
          targetExamTitle={selectedExam.title}
          targetSubjectId={selectedExam.subjectId}
          subjects={masters?.subjects ?? []}
          onClose={() => setShowQuestionBankModal(false)}
          onImported={async () => {
            await loadExamDetail(selectedExam.id);
            await loadExamsAndMasters();
            onExamsChanged?.();
          }}
          onNotify={onNotify}
        />
      )}
      <CloneExamModal
        source={cloneSourceExam}
        classes={masters?.classes ?? []}
        academicYears={masters?.academicYears ?? []}
        onClose={() => setCloneSourceExam(null)}
        onCloned={async (newExamId) => {
          setSelectedExamId(newExamId);
          await loadExamsAndMasters();
          await loadExamDetail(newExamId);
          onExamsChanged?.();
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
