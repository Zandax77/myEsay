export type RoleName = 'admin' | 'teacher' | 'student';

export type ExamType = 'Harian' | 'Sumatif' | 'PTS' | 'PAS' | 'Kompetensi';
export type ExamStatus = 'draft' | 'published' | 'ongoing' | 'finished' | 'results_published';
export type DifficultyLevel = 'mudah' | 'sedang' | 'sulit';
export type StrictnessLevel = 'fleksibel' | 'standar' | 'ketat';
export type AttemptStatus = 'in_progress' | 'submitted' | 'graded' | 'verified' | 'published';
export type CorrectionStatus =
  | 'belum_dikoreksi'
  | 'sedang_diproses_ai'
  | 'menunggu_verifikasi_guru'
  | 'sudah_diverifikasi_guru'
  | 'nilai_dipublikasikan';

export interface Role {
  id: string;
  name: RoleName;
  displayName: string;
  permissions: string[];
}

export interface Department {
  id: string;
  code: string;
  name: string;
  headName: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: string;
  departmentId: string;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  departmentId: string;
}

export interface AcademicYear {
  id: string;
  yearLabel: string;
  semester: 'Ganjil' | 'Genap';
  isActive: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  nisNip: string;
  passwordHash: string;
  roleId: string;
  departmentId: string | null;
  classId: string | null;
  isActive: boolean;
  createdAt: string;
}

export type PublicUser = Omit<User, 'passwordHash'> & {
  roleName: RoleName;
  roleDisplayName: string;
  departmentName?: string;
  className?: string;
};

export interface Exam {
  id: string;
  title: string;
  examType: ExamType;
  subjectId: string;
  classId: string;
  departmentId: string;
  academicYearId: string;
  teacherId: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  questionCount: number;
  tokenCode: string;
  useToken: boolean;
  kkm: number;
  status: ExamStatus;
  shuffleQuestions?: boolean;
  autoSchedule?: boolean;
  createdAt: string;
}

export interface Question {
  id: string;
  examId: string;
  number: number;
  prompt: string;
  weight: number;
  competencyIndicator: string;
  difficulty: DifficultyLevel;
  imageUrl?: string | null;
  imageCaption?: string;
}

export interface LearningMaterial {
  id: string;
  subjectId: string;
  classId: string | null;
  teacherId: string;
  chapterNumber: number;
  title: string;
  description: string;
  contentText: string;
  sourceFileName: string | null;
  sourceFileType: 'text' | 'txt' | 'md' | 'pdf' | 'docx';
  isPublishedToStudents: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedQuestionDraft {
  id: string;
  prompt: string;
  competencyIndicator: string;
  difficulty: DifficultyLevel;
  weight: number;
  keyText: string;
  mandatoryConcepts: string[];
  alternativeTolerance: string;
  allowSynonyms: boolean;
  strictnessLevel: StrictnessLevel;
  criteria: Array<{
    name: string;
    description: string;
    weightPercent: number;
  }>;
}

export interface AnswerKey {
  id: string;
  questionId: string;
  keyText: string;
  mandatoryConcepts: string[];
  alternativeTolerance: string;
  allowSynonyms: boolean;
}

export interface GradingRubric {
  id: string;
  questionId: string;
  title: string;
  maxScore: number;
  strictnessLevel: StrictnessLevel;
}

export interface RubricCriterion {
  id: string;
  rubricId: string;
  name: string;
  description: string;
  weightPercent: number;
}

export type IntegrityViolationType =
  | 'copy_attempt'
  | 'paste_attempt'
  | 'cut_attempt'
  | 'context_menu'
  | 'shortcut_blocked'
  | 'tab_leave'
  | 'fullscreen_exit';

export interface IntegrityEvent {
  type: IntegrityViolationType;
  detail: string;
  at: string;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  studentId: string;
  startedAt: string;
  submittedAt: string | null;
  status: AttemptStatus;
  autoSubmitted: boolean;
  lastSavedAt: string;
  violationCount?: number;
  tabLeaveCount?: number;
  lastViolationType?: IntegrityViolationType | null;
  lastViolationAt?: string | null;
  integrityEvents?: IntegrityEvent[];
  questionOrder?: string[];
}

export interface StudentAnswer {
  id: string;
  attemptId: string;
  questionId: string;
  answerText: string;
  wordCount: number;
  updatedAt: string;
  correctionStatus: CorrectionStatus;
}

export interface CriterionScore {
  criterionName: string;
  weightPercent: number;
  score: number; // 0-100
  weightedContribution: number;
  notes: string;
}

export interface AiEvaluation {
  id: string;
  studentAnswerId: string;
  modelUsed: string;
  aiScore: number;
  maxScore: number;
  substanceMatchPercent: number;
  conceptAccuracyAnalysis: string;
  correctParts: string[];
  missingParts: string[];
  reasoning: string;
  improvementFeedback: string;
  criteriaScores: CriterionScore[];
  needsManualReview: boolean;
  manualReviewReason: string | null;
  promptInjectionDetected: boolean;
  rawJsonValid: boolean;
  evaluatedAt: string;
}

export interface TeacherReview {
  id: string;
  studentAnswerId: string;
  aiEvaluationId: string | null;
  teacherId: string;
  initialAiScore: number;
  finalScore: number;
  teacherNotes: string;
  status: 'approved' | 'adjusted';
  reviewedAt: string;
}

export interface ExamResult {
  id: string;
  attemptId: string;
  examId: string;
  studentId: string;
  totalAiScore: number;
  totalFinalScore: number;
  maxPossibleScore: number;
  percentageScore: number;
  passedKkm: boolean;
  isPublished: boolean;
  publishedAt: string | null;
}

export interface AiUsageLog {
  id: string;
  examId: string;
  studentAnswerId: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  durationMs: number;
  status: 'success' | 'error' | 'rate_limited';
  errorMessage: string | null;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  userName: string;
  role: RoleName;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface AiSettings {
  activeModel: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
  dailyRequestLimit: number;
  rateLimitPerMinute: number;
  autoGradeOnSubmit: boolean;
  enablePromptInjectionGuard: boolean;
}

export interface SchoolProfile {
  schoolName: string;
  schoolTagline: string;
  schoolAddress: string;
  logoUrl: string | null;
  landingImageUrl: string | null;
}

export interface DatabaseSchema {
  portalBootstrapped: boolean;
  aiSettings: AiSettings;
  schoolProfile: SchoolProfile;
  roles: Role[];
  departments: Department[];
  classes: SchoolClass[];
  subjects: Subject[];
  academicYears: AcademicYear[];
  users: User[];
  exams: Exam[];
  questions: Question[];
  answerKeys: AnswerKey[];
  gradingRubrics: GradingRubric[];
  rubricCriteria: RubricCriterion[];
  learningMaterials: LearningMaterial[];
  examAttempts: ExamAttempt[];
  studentAnswers: StudentAnswer[];
  aiEvaluations: AiEvaluation[];
  teacherReviews: TeacherReview[];
  examResults: ExamResult[];
  aiUsageLogs: AiUsageLog[];
  activityLogs: ActivityLog[];
}

export interface EvaluationJobStatus {
  examId: string;
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  skipped: number;
  running: boolean;
  lastError: string | null;
  retried?: number;
  currentRetry?: number;
  maxRetries?: number;
  queuePosition?: number;
}
