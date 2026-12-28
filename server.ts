import { APP_ROOT } from './src/server/env.ts';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {
  closeDb,
  getDb,
  getUploadDir,
  hashPassword,
  logActivity,
  newId,
  saveDb,
  toPublicUser,
  verifyPassword,
  wipeAllData,
} from './src/server/db.ts';
import {
  requireAuth,
  requireRole,
  signSessionToken,
  type AuthedRequest,
} from './src/server/auth.ts';
import {
  enqueueExamAiEvaluation,
  evaluateSingleAnswer,
  generateQuestionsFromMaterials,
  getJobStatus,
  recalculateAttemptResult,
} from './src/server/aiGrader.ts';
import { extractMaterialTextFromBase64 } from './src/server/materialExtractor.ts';
import type {
  AcademicYear,
  Department,
  DifficultyLevel,
  Exam,
  IntegrityViolationType,
  LearningMaterial,
  Question,
  RoleName,
  SchoolClass,
  StrictnessLevel,
  Subject,
} from './src/shared/types.ts';

async function startServer() {
  const app = express();
  const rawPort = process.env.PORT?.trim();
  const isNumericPort = Boolean(rawPort && /^\d+$/.test(rawPort));
  const PORT: number | string = isNumericPort
    ? Number(rawPort)
    : rawPort || 3000;

  const verifyEnvAdminPasscode = (candidate: string): boolean => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (!envPasscode || !candidate) return false;
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    return crypto.timingSafeEqual(a, b);
  };

  const sanitizeIdList = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) {
        seen.add(item.trim());
      }
    }
    return Array.from(seen).slice(0, 500);
  };

  const deleteExamsCascade = (db: ReturnType<typeof getDb>, examIds: Set<string>): number => {
    if (examIds.size === 0) return 0;
    const qIds = new Set(db.questions.filter((q) => examIds.has(q.examId)).map((q) => q.id));
    const rubIds = new Set(db.gradingRubrics.filter((r) => qIds.has(r.questionId)).map((r) => r.id));
    const attIds = new Set(db.examAttempts.filter((a) => examIds.has(a.examId)).map((a) => a.id));
    const ansIds = new Set(db.studentAnswers.filter((a) => attIds.has(a.attemptId)).map((a) => a.id));

    const candidateImgFiles = new Set<string>();
    for (const q of db.questions) {
      if (qIds.has(q.id) && q.imageUrl && q.imageUrl.startsWith('/api/uploads/')) {
        candidateImgFiles.add(q.imageUrl.slice('/api/uploads/'.length));
      }
    }

    const beforeCount = db.exams.length;
    db.exams = db.exams.filter((e) => !examIds.has(e.id));
    db.questions = db.questions.filter((q) => !examIds.has(q.examId));
    db.answerKeys = db.answerKeys.filter((k) => !qIds.has(k.questionId));
    db.gradingRubrics = db.gradingRubrics.filter((r) => !qIds.has(r.questionId));
    db.rubricCriteria = db.rubricCriteria.filter((c) => !rubIds.has(c.rubricId));
    db.examAttempts = db.examAttempts.filter((a) => !examIds.has(a.examId));
    db.studentAnswers = db.studentAnswers.filter((a) => !attIds.has(a.attemptId));
    db.aiEvaluations = db.aiEvaluations.filter((ev) => !ansIds.has(ev.studentAnswerId));
    db.teacherReviews = db.teacherReviews.filter((rev) => !ansIds.has(rev.studentAnswerId));
    db.examResults = db.examResults.filter((resRow) => !examIds.has(resRow.examId));
    db.aiUsageLogs = db.aiUsageLogs.filter((l) => !examIds.has(l.examId));

    // Delete orphaned question images safely inside UPLOAD_DIR
    if (candidateImgFiles.size > 0 && fs.existsSync(UPLOAD_DIR)) {
      const stillReferenced = new Set<string>();
      for (const q of db.questions) {
        if (q.imageUrl && q.imageUrl.startsWith('/api/uploads/')) {
          stillReferenced.add(q.imageUrl.slice('/api/uploads/'.length));
        }
      }
      for (const file of candidateImgFiles) {
        if (stillReferenced.has(file)) continue;
        if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/i.test(file)) continue;
        const resolved = path.resolve(UPLOAD_DIR, file);
        if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
          try {
            fs.unlinkSync(resolved);
          } catch {
            // Ignore unlink failure
          }
        }
      }
    }
    return beforeCount - db.exams.length;
  };

  const deleteQuestionsCascade = (
    db: ReturnType<typeof getDb>,
    exam: ReturnType<typeof getDb>['exams'][number] | undefined,
    questionIds: Set<string>
  ): { deletedCount: number; remainingCount: number } => {
    if (questionIds.size === 0) {
      return {
        deletedCount: 0,
        remainingCount: exam ? db.questions.filter((q) => q.examId === exam.id).length : 0,
      };
    }

    const candidateImgFiles = new Set<string>();
    const targetQuestions = db.questions.filter((q) => questionIds.has(q.id));
    for (const q of targetQuestions) {
      if (q.imageUrl && q.imageUrl.startsWith('/api/uploads/')) {
        candidateImgFiles.add(q.imageUrl.slice('/api/uploads/'.length));
      }
    }

    const rubIds = new Set(db.gradingRubrics.filter((r) => questionIds.has(r.questionId)).map((r) => r.id));
    const ansIds = new Set(db.studentAnswers.filter((a) => questionIds.has(a.questionId)).map((a) => a.id));

    const beforeCount = db.questions.length;
    db.questions = db.questions.filter((q) => !questionIds.has(q.id));
    db.answerKeys = db.answerKeys.filter((k) => !questionIds.has(k.questionId));
    db.gradingRubrics = db.gradingRubrics.filter((r) => !questionIds.has(r.questionId));
    db.rubricCriteria = db.rubricCriteria.filter((c) => !rubIds.has(c.rubricId));
    db.studentAnswers = db.studentAnswers.filter((a) => !questionIds.has(a.questionId));
    db.aiEvaluations = db.aiEvaluations.filter((ev) => !ansIds.has(ev.studentAnswerId));
    db.teacherReviews = db.teacherReviews.filter((rev) => !ansIds.has(rev.studentAnswerId));

    // Delete orphaned question images safely inside UPLOAD_DIR
    if (candidateImgFiles.size > 0 && fs.existsSync(UPLOAD_DIR)) {
      const stillReferenced = new Set<string>();
      for (const q of db.questions) {
        if (q.imageUrl && q.imageUrl.startsWith('/api/uploads/')) {
          stillReferenced.add(q.imageUrl.slice('/api/uploads/'.length));
        }
      }
      for (const file of candidateImgFiles) {
        if (stillReferenced.has(file)) continue;
        if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/i.test(file)) continue;
        const resolved = path.resolve(UPLOAD_DIR, file);
        if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
          try {
            fs.unlinkSync(resolved);
          } catch {
            // Ignore unlink failure
          }
        }
      }
    }

    let remainingCount = 0;
    if (exam) {
      const remaining = db.questions
        .filter((q) => q.examId === exam.id)
        .sort((a, b) => a.number - b.number);
      remaining.forEach((q, idx) => {
        q.number = idx + 1;
      });
      exam.questionCount = remaining.length;
      remainingCount = remaining.length;
    }

    return { deletedCount: beforeCount - db.questions.length, remainingCount };
  };

  const deleteUsersCascade = (
    db: ReturnType<typeof getDb>,
    targetIds: string[],
    currentAdminId: string
  ): { deletedCount: number; skippedSelf: boolean; skippedLastAdmin: boolean } => {
    const adminRole = db.roles.find((r) => r.name === 'admin');
    const idSet = new Set(targetIds);
    let skippedSelf = false;
    let skippedLastAdmin = false;

    if (idSet.has(currentAdminId)) {
      idSet.delete(currentAdminId);
      skippedSelf = true;
    }

    if (adminRole) {
      const remainingAdmins = db.users.filter((u) => u.roleId === adminRole.id && !idSet.has(u.id));
      if (remainingAdmins.length === 0) {
        for (const u of db.users) {
          if (u.roleId === adminRole.id && idSet.has(u.id)) {
            idSet.delete(u.id);
            skippedLastAdmin = true;
            break;
          }
        }
      }
    }

    if (idSet.size === 0) {
      return { deletedCount: 0, skippedSelf, skippedLastAdmin };
    }

    const attIds = new Set(db.examAttempts.filter((a) => idSet.has(a.studentId)).map((a) => a.id));
    const ansIds = new Set(db.studentAnswers.filter((a) => attIds.has(a.attemptId)).map((a) => a.id));

    const beforeCount = db.users.length;
    db.users = db.users.filter((u) => !idSet.has(u.id));
    db.examAttempts = db.examAttempts.filter((a) => !idSet.has(a.studentId));
    db.studentAnswers = db.studentAnswers.filter((a) => !attIds.has(a.attemptId));
    db.aiEvaluations = db.aiEvaluations.filter((ev) => !ansIds.has(ev.studentAnswerId));
    db.teacherReviews = db.teacherReviews.filter((rev) => !ansIds.has(rev.studentAnswerId));
    db.examResults = db.examResults.filter((r) => !idSet.has(r.studentId));

    return { deletedCount: beforeCount - db.users.length, skippedSelf, skippedLastAdmin };
  };

  const deleteDepartmentsCascade = (
    db: ReturnType<typeof getDb>,
    deptIds: Set<string>
  ): { deletedDepartments: number; deletedClasses: number; deletedSubjects: number; deletedExams: number } => {
    const classIds = new Set(db.classes.filter((c) => deptIds.has(c.departmentId)).map((c) => c.id));
    const subjectIds = new Set(db.subjects.filter((s) => deptIds.has(s.departmentId)).map((s) => s.id));
    const examIds = new Set(
      db.exams
        .filter((e) => deptIds.has(e.departmentId) || classIds.has(e.classId) || subjectIds.has(e.subjectId))
        .map((e) => e.id)
    );

    const beforeDepts = db.departments.length;
    const beforeClasses = db.classes.length;
    const beforeSubjects = db.subjects.length;

    const deletedExams = deleteExamsCascade(db, examIds);
    db.classes = db.classes.filter((c) => !deptIds.has(c.departmentId));
    db.subjects = db.subjects.filter((s) => !deptIds.has(s.departmentId));
    db.departments = db.departments.filter((d) => !deptIds.has(d.id));
    for (const u of db.users) {
      if (u.departmentId && deptIds.has(u.departmentId)) u.departmentId = null;
      if (u.classId && classIds.has(u.classId)) u.classId = null;
    }

    return {
      deletedDepartments: beforeDepts - db.departments.length,
      deletedClasses: beforeClasses - db.classes.length,
      deletedSubjects: beforeSubjects - db.subjects.length,
      deletedExams,
    };
  };

  const deleteClassesCascade = (
    db: ReturnType<typeof getDb>,
    classIds: Set<string>
  ): { deletedClasses: number; deletedExams: number } => {
    const examIds = new Set(db.exams.filter((e) => classIds.has(e.classId)).map((e) => e.id));
    const beforeClasses = db.classes.length;
    const deletedExams = deleteExamsCascade(db, examIds);
    db.classes = db.classes.filter((c) => !classIds.has(c.id));
    for (const u of db.users) {
      if (u.classId && classIds.has(u.classId)) u.classId = null;
    }
    for (const m of db.learningMaterials) {
      if (m.classId && classIds.has(m.classId)) m.classId = null;
    }
    return { deletedClasses: beforeClasses - db.classes.length, deletedExams };
  };

  const deleteSubjectsCascade = (
    db: ReturnType<typeof getDb>,
    subjectIds: Set<string>
  ): { deletedSubjects: number; deletedExams: number } => {
    const examIds = new Set(db.exams.filter((e) => subjectIds.has(e.subjectId)).map((e) => e.id));
    const beforeSubjects = db.subjects.length;
    const deletedExams = deleteExamsCascade(db, examIds);
    db.subjects = db.subjects.filter((s) => !subjectIds.has(s.id));
    db.learningMaterials = db.learningMaterials.filter((m) => !subjectIds.has(m.subjectId));
    return { deletedSubjects: beforeSubjects - db.subjects.length, deletedExams };
  };

  const deleteAcademicYearsCascade = (
    db: ReturnType<typeof getDb>,
    ayIds: Set<string>
  ): { deletedYears: number; deletedExams: number } => {
    const examIds = new Set(db.exams.filter((e) => ayIds.has(e.academicYearId)).map((e) => e.id));
    const beforeYears = db.academicYears.length;
    const deletedExams = deleteExamsCascade(db, examIds);
    db.academicYears = db.academicYears.filter((a) => !ayIds.has(a.id));
    if (db.academicYears.length > 0 && !db.academicYears.some((a) => a.isActive)) {
      db.academicYears[0].isActive = true;
    }
    return { deletedYears: beforeYears - db.academicYears.length, deletedExams };
  };

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '8mb' }));

  const UPLOAD_DIR = getUploadDir();
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'healthy', database: 'sqlite' });
  });

  // Serve uploaded question images safely (allowlisted raster extensions only, nosniff)
  app.get('/api/uploads/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/i.test(filename)) {
      res.status(400).json({ error: 'Nama file tidak valid.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Gambar tidak ditemukan.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(resolved);
  });

  // Upload question image (teacher/admin only, raster MIME allowlist, max 3MB)
  app.post('/api/uploads/question-image', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Data gambar wajib dikirim.' });
      return;
    }
    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'Format gambar harus PNG, JPG, WEBP, atau GIF.' });
      return;
    }
    const rawExt = match[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran gambar maksimal 3 MB.' });
      return;
    }

    const safeName = `qimg-${crypto.randomUUID()}.${ext}`;
    const targetPath = path.resolve(UPLOAD_DIR, safeName);
    if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Lokasi penyimpanan tidak valid.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ imageUrl: `/api/uploads/${safeName}` });
  });

  // Upload school logo or landing hero image (admin only, raster MIME allowlist, max 3MB)
  app.post('/api/uploads/school-asset', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Data gambar wajib dikirim.' });
      return;
    }
    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
    if (!match) {
      res.status(400).json({ error: 'Format gambar harus PNG, JPG, WEBP, atau GIF.' });
      return;
    }
    const rawExt = match[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran gambar maksimal 3 MB.' });
      return;
    }

    const safeName = `school-${crypto.randomUUID()}.${ext}`;
    const targetPath = path.resolve(UPLOAD_DIR, safeName);
    if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Lokasi penyimpanan tidak valid.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ imageUrl: `/api/uploads/${safeName}` });
  });

  function validateSchoolAssetUrl(input: unknown): { valid: boolean; value: string | null } {
    if (input === null || input === undefined) {
      return { valid: true, value: null };
    }
    if (typeof input !== 'string') {
      return { valid: false, value: null };
    }
    const trimmed = input.trim();
    if (!trimmed) {
      return { valid: true, value: null };
    }
    if (trimmed === '/src/assets/images/school_exam_hero_1796698730484.jpg') {
      return { valid: true, value: trimmed };
    }
    if (/^\/api\/uploads\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/i.test(trimmed)) {
      return { valid: true, value: trimmed };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return { valid: true, value: trimmed };
      }
    } catch {
      // invalid URL
    }
    return { valid: false, value: null };
  }

  app.get('/api/school-profile', (_req, res) => {
    const db = getDb();
    res.json({ schoolProfile: db.schoolProfile });
  });

  // =========================================================================
  // 1. AUTHENTICATION & FIRST-RUN BOOTSTRAP
  // =========================================================================
  app.get('/api/auth/status', (_req, res) => {
    const db = getDb();
    const adminUser = db.users.find((u) => u.roleId === 'role-admin');
    const isClaimed = Boolean(db.portalBootstrapped && adminUser?.passwordHash);
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());

    res.json({
      bootstrapped: isClaimed || hasEnvAdminPasscode,
      claimed: isClaimed,
      hasEnvAdminPasscode,
      schoolProfile: db.schoolProfile,
    });
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    const db = getDb();
    const adminUser = db.users.find((u) => u.roleId === 'role-admin');
    if (db.portalBootstrapped && adminUser?.passwordHash) {
      res.status(409).json({ error: 'Portal sudah diaktivasi sebelumnya. Silakan masuk menggunakan kata sandi Anda.' });
      return;
    }

    const { password } = req.body as { password?: string };
    if (!password || typeof password !== 'string' || password.trim().length < 6) {
      res.status(400).json({ error: 'Kata sandi awal wajib minimal 6 karakter.' });
      return;
    }

    const hashed = hashPassword(password.trim());
    // Set password hash for initial Admin and seeded demo Guru/Siswa accounts so user can test all 3 roles seamlessly
    for (const u of db.users) {
      if (!u.passwordHash) {
        u.passwordHash = hashed;
      }
    }
    db.portalBootstrapped = true;
    saveDb(db);

    if (!adminUser) {
      res.status(500).json({ error: 'Akun Admin utama tidak ditemukan.' });
      return;
    }

    const pubAdmin = toPublicUser(db, adminUser);
    logActivity(db, pubAdmin, 'PORTAL_BOOTSTRAP', 'system', 'portal', 'Aktivasi awal kata sandi portal sekolah');
    saveDb(db);

    const token = signSessionToken(pubAdmin.id, pubAdmin.roleName);
    res.json({ token, user: pubAdmin });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Email/NIS/NIP dan kata sandi wajib diisi.' });
      return;
    }

    const db = getDb();
    const normalized = identifier.trim().toLowerCase();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === normalized || u.nisNip.toLowerCase() === normalized
    );

    if (!user) {
      res.status(401).json({ error: 'Akun tidak ditemukan. Periksa kembali Email atau NIS/NIP Anda.' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh Administrator.' });
      return;
    }

    const role = db.roles.find((r) => r.id === user.roleId);
    const isAdminEnvMatch = role?.name === 'admin' && verifyEnvAdminPasscode(password);
    const isHashMatch = Boolean(user.passwordHash) && verifyPassword(password, user.passwordHash);

    if (!isAdminEnvMatch && !isHashMatch) {
      res.status(401).json({ error: 'Kata sandi salah.' });
      return;
    }

    const pubUser = toPublicUser(db, user);
    const token = signSessionToken(pubUser.id, pubUser.roleName);
    logActivity(db, pubUser, 'LOGIN', 'user', pubUser.id, `${pubUser.name} masuk ke sistem`);
    saveDb(db);

    res.json({ token, user: pubUser });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.currentUser });
  });

  // =========================================================================
  // 2. MASTER DATA & ADMIN ENDPOINTS
  // =========================================================================
  app.get('/api/masters', requireAuth, (_req, res) => {
    const db = getDb();
    res.json({
      roles: db.roles,
      departments: db.departments,
      classes: db.classes,
      subjects: db.subjects,
      academicYears: db.academicYears,
    });
  });

  app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
    const db = getDb();
    const teachers = db.users.filter((u) => u.roleId === 'role-teacher');
    const students = db.users.filter((u) => u.roleId === 'role-student');
    const totalTokens = db.aiUsageLogs.reduce((sum, l) => sum + l.totalTokens, 0);
    const totalCostUsd = Number(
      db.aiUsageLogs.reduce((sum, l) => sum + l.estimatedCostUsd, 0).toFixed(5)
    );
    const todayStr = new Date().toISOString().slice(0, 10);
    const requestsToday = db.aiUsageLogs.filter(
      (l) => l.createdAt.startsWith(todayStr) && l.status === 'success'
    ).length;

    res.json({
      stats: {
        totalStudents: students.length,
        totalTeachers: teachers.length,
        totalExams: db.exams.length,
        totalSubjects: db.subjects.length,
        totalAiEvaluations: db.aiEvaluations.length,
        totalTokens,
        totalCostUsd,
        requestsToday,
      },
      aiSettings: db.aiSettings,
      schoolProfile: db.schoolProfile,
      aiUsageLogs: db.aiUsageLogs.slice(0, 40),
      activityLogs: db.activityLogs.slice(0, 50),
      users: db.users.map((u) => toPublicUser(db, u)),
    });
  });

  app.put('/api/admin/ai-settings', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const {
      activeModel,
      dailyRequestLimit,
      rateLimitPerMinute,
      autoGradeOnSubmit,
      enablePromptInjectionGuard,
    } = req.body as Partial<typeof db.aiSettings>;

    if (activeModel && activeModel !== 'gemini-4-hydrogen' && activeModel !== 'gemini-3.1-flash-lite') {
      res.status(400).json({ error: 'Model AI tidak didukung.' });
      return;
    }

    if (activeModel) db.aiSettings.activeModel = activeModel;
    if (typeof dailyRequestLimit === 'number' && dailyRequestLimit >= 10 && dailyRequestLimit <= 10000) {
      db.aiSettings.dailyRequestLimit = dailyRequestLimit;
    }
    if (typeof rateLimitPerMinute === 'number' && rateLimitPerMinute >= 1 && rateLimitPerMinute <= 120) {
      db.aiSettings.rateLimitPerMinute = rateLimitPerMinute;
    }
    if (typeof autoGradeOnSubmit === 'boolean') {
      db.aiSettings.autoGradeOnSubmit = autoGradeOnSubmit;
    }
    if (typeof enablePromptInjectionGuard === 'boolean') {
      db.aiSettings.enablePromptInjectionGuard = enablePromptInjectionGuard;
    }

    logActivity(
      db,
      req.currentUser!,
      'UPDATE_AI_SETTINGS',
      'aiSettings',
      'global',
      `Mengubah konfigurasi AI (Model: ${db.aiSettings.activeModel}, Limit: ${db.aiSettings.dailyRequestLimit}/hari)`
    );
    saveDb(db);
    res.json({ aiSettings: db.aiSettings });
  });

  app.put('/api/admin/school-profile', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { schoolName, schoolTagline, schoolAddress, logoUrl, landingImageUrl } = req.body as {
      schoolName?: string;
      schoolTagline?: string;
      schoolAddress?: string;
      logoUrl?: string | null;
      landingImageUrl?: string | null;
    };

    if (typeof schoolName !== 'string' || schoolName.trim().length < 2 || schoolName.trim().length > 80) {
      res.status(400).json({ error: 'Nama sekolah wajib 2–80 karakter.' });
      return;
    }
    if (typeof schoolTagline === 'string' && schoolTagline.trim().length > 100) {
      res.status(400).json({ error: 'Tagline sekolah maksimal 100 karakter.' });
      return;
    }
    if (typeof schoolAddress === 'string' && schoolAddress.trim().length > 220) {
      res.status(400).json({ error: 'Alamat sekolah maksimal 220 karakter.' });
      return;
    }

    const validatedLogo =
      logoUrl === undefined ? { valid: true, value: db.schoolProfile.logoUrl } : validateSchoolAssetUrl(logoUrl);
    if (!validatedLogo.valid) {
      res.status(400).json({ error: 'URL atau file logo sekolah tidak valid.' });
      return;
    }

    const validatedLanding =
      landingImageUrl === undefined
        ? { valid: true, value: db.schoolProfile.landingImageUrl }
        : validateSchoolAssetUrl(landingImageUrl);
    if (!validatedLanding.valid) {
      res.status(400).json({ error: 'URL atau file gambar landing page tidak valid.' });
      return;
    }

    db.schoolProfile = {
      schoolName: schoolName.trim(),
      schoolTagline:
        typeof schoolTagline === 'string' ? schoolTagline.trim() : db.schoolProfile.schoolTagline,
      schoolAddress:
        typeof schoolAddress === 'string' ? schoolAddress.trim() : db.schoolProfile.schoolAddress,
      logoUrl: validatedLogo.value,
      landingImageUrl: validatedLanding.value,
    };

    logActivity(
      db,
      req.currentUser!,
      'UPDATE_SCHOOL_PROFILE',
      'schoolProfile',
      'global',
      `Memperbarui identitas sekolah (${db.schoolProfile.schoolName})`
    );
    saveDb(db);
    res.json({ schoolProfile: db.schoolProfile });
  });

  // Users CRUD (Admin)
  app.post('/api/admin/users', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { name, email, nisNip, password, roleName, departmentId, classId } = req.body as {
      name?: string;
      email?: string;
      nisNip?: string;
      password?: string;
      roleName?: RoleName;
      departmentId?: string | null;
      classId?: string | null;
    };

    if (!name || !email || !nisNip || !password || !roleName) {
      res.status(400).json({ error: 'Nama, email, NIS/NIP, peran, dan kata sandi wajib diisi.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }
    if (db.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
      res.status(409).json({ error: 'Email sudah terdaftar.' });
      return;
    }
    const role = db.roles.find((r) => r.name === roleName);
    if (!role) {
      res.status(400).json({ error: 'Peran tidak valid.' });
      return;
    }

    const user = {
      id: newId('usr'),
      name: name.trim(),
      email: email.trim().toLowerCase(),
      nisNip: nisNip.trim(),
      passwordHash: hashPassword(password),
      roleId: role.id,
      departmentId: departmentId || null,
      classId: roleName === 'student' ? classId || null : null,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    const pub = toPublicUser(db, user);
    logActivity(db, req.currentUser!, 'CREATE_USER', 'user', user.id, `Menambahkan akun ${pub.roleDisplayName}: ${pub.name}`);
    saveDb(db);
    res.status(201).json({ user: pub });
  });

  app.put('/api/admin/users/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const { name, nisNip, departmentId, classId, isActive, newPassword } = req.body as {
      name?: string;
      nisNip?: string;
      departmentId?: string | null;
      classId?: string | null;
      isActive?: boolean;
      newPassword?: string;
    };
    if (name) user.name = name.trim();
    if (nisNip) user.nisNip = nisNip.trim();
    if (departmentId !== undefined) user.departmentId = departmentId || null;
    if (classId !== undefined) user.classId = classId || null;
    if (typeof isActive === 'boolean') user.isActive = isActive;
    if (newPassword !== undefined && newPassword !== '') {
      const trimmedPwd = typeof newPassword === 'string' ? newPassword.trim() : '';
      if (trimmedPwd.length < 6 || trimmedPwd.length > 128) {
        res.status(400).json({ error: 'Kata sandi baru wajib 6–128 karakter.' });
        return;
      }
      user.passwordHash = hashPassword(trimmedPwd);
      if (user.roleId === 'role-admin') {
        db.portalBootstrapped = true;
      }
    }

    const pub = toPublicUser(db, user);
    logActivity(db, req.currentUser!, 'UPDATE_USER', 'user', user.id, `Memperbarui akun ${pub.name}`);
    saveDb(db);
    res.json({ user: pub });
  });

  // Change password for a specific account (Admin only)
  app.post('/api/admin/users/:id/password', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const { newPassword, confirmPassword } = req.body as {
      newPassword?: string;
      confirmPassword?: string;
    };

    const trimmed = typeof newPassword === 'string' ? newPassword.trim() : '';
    if (trimmed.length < 6 || trimmed.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru wajib 6–128 karakter.' });
      return;
    }
    if (confirmPassword !== undefined && trimmed !== String(confirmPassword).trim()) {
      res.status(400).json({ error: 'Konfirmasi kata sandi tidak cocok.' });
      return;
    }

    user.passwordHash = hashPassword(trimmed);
    const role = db.roles.find((r) => r.id === user.roleId);
    if (role?.name === 'admin') {
      db.portalBootstrapped = true;
    }

    const pub = toPublicUser(db, user);
    logActivity(
      db,
      req.currentUser!,
      'CHANGE_USER_PASSWORD',
      'user',
      user.id,
      `Mengganti kata sandi akun ${pub.name} (${pub.roleDisplayName})`
    );
    saveDb(db);
    res.json({ ok: true, user: pub });
  });

  // Reset a specific account (reactivate, reset password, and optionally clear student exam attempts)
  app.post('/api/admin/users/:id/reset', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const { newPassword, useServerDefault, clearAttempts } = req.body as {
      newPassword?: string;
      useServerDefault?: boolean;
      clearAttempts?: boolean;
    };

    const role = db.roles.find((r) => r.id === user.roleId);
    const isTargetAdmin = role?.name === 'admin';
    const trimmed = typeof newPassword === 'string' ? newPassword.trim() : '';
    let usedEnvDefault = false;

    if (trimmed) {
      if (trimmed.length < 6 || trimmed.length > 128) {
        res.status(400).json({ error: 'Kata sandi baru wajib 6–128 karakter.' });
        return;
      }
      user.passwordHash = hashPassword(trimmed);
      if (isTargetAdmin) {
        db.portalBootstrapped = true;
      }
    } else if (isTargetAdmin && useServerDefault) {
      const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
      if (envPasscode) {
        user.passwordHash = hashPassword(envPasscode);
        db.portalBootstrapped = true;
        usedEnvDefault = true;
      } else {
        user.passwordHash = '';
        db.portalBootstrapped = false;
      }
    } else {
      res.status(400).json({
        error: 'Masukkan kata sandi baru minimal 6 karakter atau gunakan tombol Buat Acak.',
      });
      return;
    }

    user.isActive = true;

    let clearedAttemptsCount = 0;
    if (role?.name === 'student' && clearAttempts) {
      const attIds = new Set(db.examAttempts.filter((a) => a.studentId === user.id).map((a) => a.id));
      clearedAttemptsCount = attIds.size;
      if (attIds.size > 0) {
        const ansIds = new Set(db.studentAnswers.filter((a) => attIds.has(a.attemptId)).map((a) => a.id));
        db.examAttempts = db.examAttempts.filter((a) => a.studentId !== user.id);
        db.studentAnswers = db.studentAnswers.filter((a) => !attIds.has(a.attemptId));
        db.aiEvaluations = db.aiEvaluations.filter((ev) => !ansIds.has(ev.studentAnswerId));
        db.teacherReviews = db.teacherReviews.filter((rev) => !ansIds.has(rev.studentAnswerId));
        db.examResults = db.examResults.filter((r) => !attIds.has(r.attemptId));
      }
    }

    const pub = toPublicUser(db, user);
    const notes = [
      `Mereset akun ${pub.name} (${pub.roleDisplayName})`,
      usedEnvDefault ? 'kata sandi bawaan server' : trimmed ? 'kata sandi diperbarui' : 'aktivasi ulang',
      clearedAttemptsCount > 0 ? `${clearedAttemptsCount} riwayat ujian dihapus` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    logActivity(db, req.currentUser!, 'RESET_USER_ACCOUNT', 'user', user.id, notes);
    saveDb(db);

    res.json({
      ok: true,
      user: pub,
      usedEnvDefault,
      clearedAttemptsCount,
      requiresReclaim: isTargetAdmin && !db.portalBootstrapped,
    });
  });

  // Delete single user (Admin only; blocks self-delete & deleting last admin)
  app.delete('/api/admin/users/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const result = deleteUsersCascade(db, [target.id], req.currentUser!.id);
    if (result.skippedSelf) {
      res.status(400).json({ error: 'Anda tidak dapat menghapus akun yang sedang digunakan.' });
      return;
    }
    if (result.skippedLastAdmin) {
      res.status(400).json({ error: 'Tidak dapat menghapus satu-satunya akun Administrator.' });
      return;
    }
    logActivity(db, req.currentUser!, 'DELETE_USER', 'user', target.id, `Menghapus akun ${target.name} (${target.email})`);
    saveDb(db);
    res.json({ ok: true, deletedCount: result.deletedCount });
  });

  // Bulk delete selected users (Admin only)
  app.post('/api/admin/users/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu akun untuk dihapus.' });
      return;
    }
    const result = deleteUsersCascade(db, ids, req.currentUser!.id);
    if (result.deletedCount === 0) {
      res.status(400).json({
        error: result.skippedSelf
          ? 'Akun Anda sendiri tidak dapat dihapus.'
          : result.skippedLastAdmin
          ? 'Tidak dapat menghapus satu-satunya akun Administrator.'
          : 'Tidak ada akun valid yang dapat dihapus.',
      });
      return;
    }
    logActivity(
      db,
      req.currentUser!,
      'BULK_DELETE_USERS',
      'user',
      'bulk',
      `Menghapus ${result.deletedCount} akun pengguna terpilih`
    );
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  // Bulk Import Teachers & Students (Admin only)
  app.post('/api/admin/users/bulk', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { items, defaultPassword, createMissingMasters } = req.body as {
      items?: Array<{
        name?: string;
        email?: string;
        nisNip?: string;
        roleName?: string;
        departmentCode?: string;
        departmentName?: string;
        className?: string;
        password?: string;
      }>;
      defaultPassword?: string;
      createMissingMasters?: boolean;
    };

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Tidak ada baris data guru/siswa untuk diimpor.' });
      return;
    }
    if (items.length > 500) {
      res.status(400).json({ error: 'Maksimal 500 akun per unggahan file.' });
      return;
    }

    const fallbackPwd = typeof defaultPassword === 'string' ? defaultPassword.trim() : '';
    if (fallbackPwd && fallbackPwd.length < 6) {
      res.status(400).json({ error: 'Kata sandi bawaan minimal 6 karakter.' });
      return;
    }

    const existingEmails = new Set(db.users.map((u) => u.email.toLowerCase()));
    const existingNisNips = new Set(db.users.map((u) => u.nisNip.toLowerCase()));
    const batchEmails = new Set<string>();
    const batchNisNips = new Set<string>();

    const teacherRole = db.roles.find((r) => r.name === 'teacher');
    const studentRole = db.roles.find((r) => r.name === 'student');
    if (!teacherRole || !studentRole) {
      res.status(500).json({ error: 'Master peran Guru/Siswa tidak tersedia.' });
      return;
    }

    type ValidatedUserRow = {
      name: string;
      email: string;
      nisNip: string;
      roleName: 'teacher' | 'student';
      departmentCode: string;
      departmentName: string;
      className: string;
      password: string;
    };

    const validatedRows: ValidatedUserRow[] = [];
    for (let i = 0; i < items.length; i++) {
      const rowNum = i + 1;
      const raw = items[i] ?? {};
      const name = typeof raw.name === 'string' ? raw.name.trim() : '';
      const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
      const nisNip = typeof raw.nisNip === 'string' ? raw.nisNip.trim() : '';
      const roleRaw = typeof raw.roleName === 'string' ? raw.roleName.trim().toLowerCase() : '';
      const roleName: 'teacher' | 'student' | null =
        roleRaw === 'teacher' || roleRaw === 'guru'
          ? 'teacher'
          : roleRaw === 'student' || roleRaw === 'siswa'
          ? 'student'
          : null;

      if (name.length < 2 || name.length > 100) {
        res.status(400).json({ error: `Baris #${rowNum}: Nama wajib 2–100 karakter.` });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: `Baris #${rowNum}: Format email tidak valid (${email || 'kosong'}).` });
        return;
      }
      if (!nisNip || nisNip.length > 40) {
        res.status(400).json({ error: `Baris #${rowNum}: NIS/NIP wajib diisi.` });
        return;
      }
      if (!roleName) {
        res.status(400).json({ error: `Baris #${rowNum}: Peran harus Guru atau Siswa.` });
        return;
      }
      if (existingEmails.has(email) || batchEmails.has(email)) {
        res.status(409).json({ error: `Baris #${rowNum}: Email ${email} sudah terdaftar atau duplikat.` });
        return;
      }
      if (existingNisNips.has(nisNip.toLowerCase()) || batchNisNips.has(nisNip.toLowerCase())) {
        res.status(409).json({ error: `Baris #${rowNum}: NIS/NIP ${nisNip} sudah terdaftar atau duplikat.` });
        return;
      }

      const rowPwd = typeof raw.password === 'string' && raw.password.trim() ? raw.password.trim() : fallbackPwd;
      if (rowPwd.length < 6) {
        res.status(400).json({
          error: `Baris #${rowNum}: Kata sandi minimal 6 karakter (atau isi Kata Sandi Bawaan).`,
        });
        return;
      }

      batchEmails.add(email);
      batchNisNips.add(nisNip.toLowerCase());
      validatedRows.push({
        name,
        email,
        nisNip,
        roleName,
        departmentCode: typeof raw.departmentCode === 'string' ? raw.departmentCode.trim().toUpperCase() : '',
        departmentName: typeof raw.departmentName === 'string' ? raw.departmentName.trim() : '',
        className: typeof raw.className === 'string' ? raw.className.trim() : '',
        password: rowPwd,
      });
    }

    const allowAutoCreate = createMissingMasters !== false;
    let createdDepartments = 0;
    let createdClasses = 0;
    let teachersCount = 0;
    let studentsCount = 0;

    const ensureDepartment = (codeInput: string, nameInput: string): string | null => {
      const code = codeInput.trim().toUpperCase();
      const name = nameInput.trim();
      if (!code && !name) return null;
      const found = db.departments.find(
        (d) =>
          (code && d.code.toUpperCase() === code) ||
          (name && d.name.toLowerCase() === name.toLowerCase())
      );
      if (found) return found.id;
      if (!allowAutoCreate) return null;
      const derivedCode = code || name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'UMUM';
      const newDept: Department = {
        id: newId('dept'),
        code: derivedCode,
        name: name || derivedCode,
        headName: '-',
      };
      db.departments.push(newDept);
      createdDepartments += 1;
      return newDept.id;
    };

    const ensureClass = (className: string, deptId: string | null): string | null => {
      if (!className) return null;
      const found = db.classes.find((c) => c.name.toLowerCase() === className.toLowerCase());
      if (found) return found.id;
      if (!allowAutoCreate) return null;

      let resolvedDeptId = deptId || db.departments[0]?.id || null;
      if (!resolvedDeptId) {
        resolvedDeptId = ensureDepartment('UMUM', 'Umum');
      }
      if (!resolvedDeptId) return null;

      const upper = className.toUpperCase();
      const gradeLevel = upper.startsWith('XII') ? 'XII' : upper.startsWith('XI') ? 'XI' : upper.startsWith('X') ? 'X' : 'XI';
      const newCls: SchoolClass = {
        id: newId('cls'),
        name: className,
        gradeLevel,
        departmentId: resolvedDeptId,
      };
      db.classes.push(newCls);
      createdClasses += 1;
      return newCls.id;
    };

    const now = new Date().toISOString();
    for (const row of validatedRows) {
      const deptId = ensureDepartment(row.departmentCode, row.departmentName);
      const classId = row.roleName === 'student' ? ensureClass(row.className, deptId) : null;
      const resolvedDeptId =
        deptId || (classId ? db.classes.find((c) => c.id === classId)?.departmentId ?? null : null);

      db.users.push({
        id: newId('usr'),
        name: row.name,
        email: row.email,
        nisNip: row.nisNip,
        passwordHash: hashPassword(row.password),
        roleId: row.roleName === 'teacher' ? teacherRole.id : studentRole.id,
        departmentId: resolvedDeptId,
        classId,
        isActive: true,
        createdAt: now,
      });

      if (row.roleName === 'teacher') teachersCount += 1;
      else studentsCount += 1;
    }

    logActivity(
      db,
      req.currentUser!,
      'BULK_IMPORT_USERS',
      'user',
      'bulk',
      `Mengimpor ${teachersCount} guru dan ${studentsCount} siswa via template`
    );
    saveDb(db);
    res.status(201).json({
      importedCount: validatedRows.length,
      teachersCount,
      studentsCount,
      createdDepartments,
      createdClasses,
    });
  });

  // Wipe All Application Data (Admin only, requires phrase + password)
  app.post('/api/admin/wipe-all', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { confirmText, password, mode } = req.body as {
      confirmText?: string;
      password?: string;
      mode?: 'keep_admin' | 'factory_reset';
    };

    if (typeof confirmText !== 'string' || confirmText.trim().toUpperCase() !== 'HAPUS SEMUA') {
      res.status(400).json({ error: 'Ketik persis "HAPUS SEMUA" untuk mengonfirmasi penghapusan.' });
      return;
    }

    if (typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Kata sandi Administrator wajib diisi.' });
      return;
    }

    const currentAdmin = db.users.find((u) => u.id === req.currentUser!.id);
    const isEnvMatch = verifyEnvAdminPasscode(password);
    const isHashMatch = Boolean(currentAdmin?.passwordHash) && verifyPassword(password, currentAdmin!.passwordHash);

    if (!isEnvMatch && !isHashMatch) {
      res.status(401).json({ error: 'Kata sandi Administrator salah.' });
      return;
    }

    const resetMode = mode === 'factory_reset' ? 'factory_reset' : 'keep_admin';

    // Remove uploaded question images (and school assets on factory_reset)
    if (fs.existsSync(UPLOAD_DIR)) {
      const keepFiles = new Set<string>();
      if (resetMode === 'keep_admin') {
        for (const assetUrl of [db.schoolProfile.logoUrl, db.schoolProfile.landingImageUrl]) {
          if (assetUrl && assetUrl.startsWith('/api/uploads/')) {
            keepFiles.add(assetUrl.slice('/api/uploads/'.length));
          }
        }
      }
      for (const file of fs.readdirSync(UPLOAD_DIR)) {
        if (keepFiles.has(file)) continue;
        const resolved = path.resolve(UPLOAD_DIR, file);
        if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
          try {
            fs.unlinkSync(resolved);
          } catch {
            // Ignore unlink failure
          }
        }
      }
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const wiped = wipeAllData({
      keepAdminUser: resetMode === 'factory_reset' ? null : currentAdmin ?? null,
      resetSchoolProfile: resetMode === 'factory_reset',
      defaultAdminPassword: resetMode === 'factory_reset' ? envPasscode : undefined,
    });

    if (resetMode === 'keep_admin') {
      logActivity(
        wiped,
        req.currentUser!,
        'WIPE_ALL_DATA',
        'system',
        'all',
        'Menghapus seluruh data akademik, soal, ujian, nilai, guru, dan siswa'
      );
      saveDb(wiped);
    }

    res.json({
      ok: true,
      loggedOut: resetMode === 'factory_reset',
      usedDefaultPassword: resetMode === 'factory_reset' && Boolean(envPasscode),
      schoolProfile: wiped.schoolProfile,
    });
  });

  // Reset Primary Admin Account back to default profile & default password (ADMIN_PASSCODE or re-claim)
  app.post('/api/admin/reset-admin-account', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { confirmText, password } = req.body as {
      confirmText?: string;
      password?: string;
    };

    if (typeof confirmText !== 'string' || confirmText.trim().toUpperCase() !== 'RESET ADMIN') {
      res.status(400).json({ error: 'Ketik persis "RESET ADMIN" untuk mengonfirmasi.' });
      return;
    }

    if (typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Kata sandi Administrator saat ini wajib diisi.' });
      return;
    }

    const currentAdmin = db.users.find((u) => u.id === req.currentUser!.id);
    const isEnvMatch = verifyEnvAdminPasscode(password);
    const isHashMatch = Boolean(currentAdmin?.passwordHash) && verifyPassword(password, currentAdmin!.passwordHash);

    if (!isEnvMatch && !isHashMatch) {
      res.status(401).json({ error: 'Kata sandi Administrator salah.' });
      return;
    }

    const adminRole = db.roles.find((r) => r.name === 'admin');
    if (!adminRole) {
      res.status(500).json({ error: 'Peran Administrator tidak ditemukan.' });
      return;
    }

    const primaryAdmin = db.users.find((u) => u.roleId === adminRole.id) ?? currentAdmin;
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
    const hasEnvDefault = Boolean(envPasscode);

    if (primaryAdmin) {
      primaryAdmin.name = 'Administrator Sekolah';
      primaryAdmin.email = 'admin@sekolah.sch.id';
      primaryAdmin.nisNip = 'ADM-001';
      primaryAdmin.departmentId = null;
      primaryAdmin.classId = null;
      primaryAdmin.isActive = true;
      primaryAdmin.passwordHash = hasEnvDefault ? hashPassword(envPasscode) : '';
    } else {
      db.users.unshift({
        id: 'usr-admin',
        name: 'Administrator Sekolah',
        email: 'admin@sekolah.sch.id',
        nisNip: 'ADM-001',
        passwordHash: hasEnvDefault ? hashPassword(envPasscode) : '',
        roleId: adminRole.id,
        departmentId: null,
        classId: null,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
    }

    db.portalBootstrapped = hasEnvDefault;
    logActivity(
      db,
      req.currentUser!,
      'RESET_ADMIN_ACCOUNT',
      'user',
      primaryAdmin?.id ?? 'usr-admin',
      hasEnvDefault
        ? 'Mengatur ulang akun Admin ke identitas & kata sandi bawaan server (ADMIN_PASSCODE)'
        : 'Mengatur ulang akun Admin ke identitas awal untuk aktivasi ulang kata sandi'
    );
    saveDb(db);

    res.json({
      ok: true,
      usedEnvDefault: hasEnvDefault,
      loggedOut: true,
      defaultIdentifier: 'admin@sekolah.sch.id',
      defaultNisNip: 'ADM-001',
    });
  });

  // Master Data CRUD (Departments, Classes, Subjects, Academic Years)
  app.post('/api/admin/departments', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { code, name, headName } = req.body as Partial<Department>;
    if (!code || !name) {
      res.status(400).json({ error: 'Kode dan nama jurusan wajib diisi.' });
      return;
    }
    const item: Department = {
      id: newId('dept'),
      code: code.trim().toUpperCase(),
      name: name.trim(),
      headName: headName?.trim() || '-',
    };
    db.departments.push(item);
    logActivity(db, req.currentUser!, 'CREATE_DEPARTMENT', 'department', item.id, `Menambah jurusan ${item.code} - ${item.name}`);
    saveDb(db);
    res.status(201).json({ department: item });
  });

  app.post('/api/admin/classes', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { name, gradeLevel, departmentId } = req.body as Partial<SchoolClass>;
    if (!name || !gradeLevel || !departmentId) {
      res.status(400).json({ error: 'Nama kelas, tingkat, dan jurusan wajib diisi.' });
      return;
    }
    const item: SchoolClass = {
      id: newId('cls'),
      name: name.trim(),
      gradeLevel: gradeLevel.trim(),
      departmentId,
    };
    db.classes.push(item);
    logActivity(db, req.currentUser!, 'CREATE_CLASS', 'class', item.id, `Menambah kelas ${item.name}`);
    saveDb(db);
    res.status(201).json({ schoolClass: item });
  });

  app.post('/api/admin/subjects', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { code, name, departmentId } = req.body as Partial<Subject>;
    if (!code || !name || !departmentId) {
      res.status(400).json({ error: 'Kode, nama mata pelajaran, dan jurusan wajib diisi.' });
      return;
    }
    const item: Subject = {
      id: newId('subj'),
      code: code.trim().toUpperCase(),
      name: name.trim(),
      departmentId,
    };
    db.subjects.push(item);
    logActivity(db, req.currentUser!, 'CREATE_SUBJECT', 'subject', item.id, `Menambah mapel ${item.name}`);
    saveDb(db);
    res.status(201).json({ subject: item });
  });

  app.post('/api/admin/academic-years', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { yearLabel, semester, isActive } = req.body as Partial<AcademicYear>;
    if (!yearLabel || !semester) {
      res.status(400).json({ error: 'Tahun pelajaran dan semester wajib diisi.' });
      return;
    }
    if (isActive) {
      for (const ay of db.academicYears) ay.isActive = false;
    }
    const item: AcademicYear = {
      id: newId('ay'),
      yearLabel: yearLabel.trim(),
      semester,
      isActive: Boolean(isActive),
    };
    db.academicYears.push(item);
    logActivity(db, req.currentUser!, 'CREATE_ACADEMIC_YEAR', 'academicYear', item.id, `Menambah tahun pelajaran ${item.yearLabel} (${item.semester})`);
    saveDb(db);
    res.status(201).json({ academicYear: item });
  });

  app.put('/api/admin/academic-years/:id/activate', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.academicYears.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Tahun pelajaran tidak ditemukan.' });
      return;
    }
    for (const ay of db.academicYears) ay.isActive = ay.id === target.id;
    logActivity(db, req.currentUser!, 'ACTIVATE_ACADEMIC_YEAR', 'academicYear', target.id, `Mengaktifkan ${target.yearLabel} Semester ${target.semester}`);
    saveDb(db);
    res.json({ academicYears: db.academicYears });
  });

  // Single & Bulk Deletes for Master Data, Exams, and Logs (Admin only)
  app.delete('/api/admin/departments/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.departments.find((d) => d.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Jurusan tidak ditemukan.' });
      return;
    }
    const result = deleteDepartmentsCascade(db, new Set([target.id]));
    logActivity(db, req.currentUser!, 'DELETE_DEPARTMENT', 'department', target.id, `Menghapus jurusan ${target.code} - ${target.name}`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/departments/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu jurusan untuk dihapus.' });
      return;
    }
    const result = deleteDepartmentsCascade(db, new Set(ids));
    logActivity(db, req.currentUser!, 'BULK_DELETE_DEPARTMENTS', 'department', 'bulk', `Menghapus ${result.deletedDepartments} jurusan terpilih`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.delete('/api/admin/classes/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.classes.find((c) => c.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return;
    }
    const result = deleteClassesCascade(db, new Set([target.id]));
    logActivity(db, req.currentUser!, 'DELETE_CLASS', 'class', target.id, `Menghapus kelas ${target.name}`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/classes/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu kelas untuk dihapus.' });
      return;
    }
    const result = deleteClassesCascade(db, new Set(ids));
    logActivity(db, req.currentUser!, 'BULK_DELETE_CLASSES', 'class', 'bulk', `Menghapus ${result.deletedClasses} kelas terpilih`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.delete('/api/admin/subjects/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.subjects.find((s) => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
      return;
    }
    const result = deleteSubjectsCascade(db, new Set([target.id]));
    logActivity(db, req.currentUser!, 'DELETE_SUBJECT', 'subject', target.id, `Menghapus mata pelajaran ${target.name}`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/subjects/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu mata pelajaran untuk dihapus.' });
      return;
    }
    const result = deleteSubjectsCascade(db, new Set(ids));
    logActivity(db, req.currentUser!, 'BULK_DELETE_SUBJECTS', 'subject', 'bulk', `Menghapus ${result.deletedSubjects} mata pelajaran terpilih`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.delete('/api/admin/academic-years/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.academicYears.find((a) => a.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Tahun pelajaran tidak ditemukan.' });
      return;
    }
    const result = deleteAcademicYearsCascade(db, new Set([target.id]));
    logActivity(db, req.currentUser!, 'DELETE_ACADEMIC_YEAR', 'academicYear', target.id, `Menghapus tahun pelajaran ${target.yearLabel} (${target.semester})`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/academic-years/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu tahun pelajaran untuk dihapus.' });
      return;
    }
    const result = deleteAcademicYearsCascade(db, new Set(ids));
    logActivity(db, req.currentUser!, 'BULK_DELETE_ACADEMIC_YEARS', 'academicYear', 'bulk', `Menghapus ${result.deletedYears} tahun pelajaran terpilih`);
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.post('/api/admin/exams/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu ujian untuk dihapus.' });
      return;
    }
    const deletedCount = deleteExamsCascade(db, new Set(ids));
    logActivity(db, req.currentUser!, 'BULK_DELETE_EXAMS', 'exam', 'bulk', `Menghapus ${deletedCount} ujian terpilih`);
    saveDb(db);
    res.json({ ok: true, deletedCount });
  });

  app.delete('/api/admin/activity-logs/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const before = db.activityLogs.length;
    db.activityLogs = db.activityLogs.filter((l) => l.id !== req.params.id);
    if (db.activityLogs.length === before) {
      res.status(404).json({ error: 'Log aktivitas tidak ditemukan.' });
      return;
    }
    saveDb(db);
    res.json({ ok: true, deletedCount: 1 });
  });

  app.post('/api/admin/activity-logs/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu log aktivitas untuk dihapus.' });
      return;
    }
    const idSet = new Set(ids);
    const before = db.activityLogs.length;
    db.activityLogs = db.activityLogs.filter((l) => !idSet.has(l.id));
    const deletedCount = before - db.activityLogs.length;
    saveDb(db);
    res.json({ ok: true, deletedCount });
  });

  app.delete('/api/admin/activity-logs', requireAuth, requireRole('admin'), (_req: AuthedRequest, res) => {
    const db = getDb();
    const deletedCount = db.activityLogs.length;
    db.activityLogs = [];
    saveDb(db);
    res.json({ ok: true, deletedCount });
  });

  app.delete('/api/admin/ai-usage-logs/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const before = db.aiUsageLogs.length;
    db.aiUsageLogs = db.aiUsageLogs.filter((l) => l.id !== req.params.id);
    if (db.aiUsageLogs.length === before) {
      res.status(404).json({ error: 'Log pemakaian AI tidak ditemukan.' });
      return;
    }
    saveDb(db);
    res.json({ ok: true, deletedCount: 1 });
  });

  app.post('/api/admin/ai-usage-logs/bulk-delete', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu log AI untuk dihapus.' });
      return;
    }
    const idSet = new Set(ids);
    const before = db.aiUsageLogs.length;
    db.aiUsageLogs = db.aiUsageLogs.filter((l) => !idSet.has(l.id));
    const deletedCount = before - db.aiUsageLogs.length;
    saveDb(db);
    res.json({ ok: true, deletedCount });
  });

  app.delete('/api/admin/ai-usage-logs', requireAuth, requireRole('admin'), (_req: AuthedRequest, res) => {
    const db = getDb();
    const deletedCount = db.aiUsageLogs.length;
    db.aiUsageLogs = [];
    saveDb(db);
    res.json({ ok: true, deletedCount });
  });

  // =========================================================================
  // 3. EXAMS, QUESTIONS & RUBRICS (TEACHER & ADMIN + SCOPED STUDENT)
  // =========================================================================
  const shuffleIds = (ids: string[]): string[] => {
    const arr = [...ids];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const generateExamToken = (): string => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    return code;
  };

  const syncExamSchedules = (dbArg?: ReturnType<typeof getDb>): boolean => {
    const db = dbArg ?? getDb();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let changed = false;
    const autoClosedExamIds: string[] = [];

    for (const ex of db.exams) {
      if (!ex.autoSchedule) continue;
      if (ex.status === 'draft' || ex.status === 'results_published') continue;
      const startMs = Date.parse(ex.startAt);
      const endMs = Date.parse(ex.endAt);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

      if (nowMs >= startMs && nowMs < endMs && ex.status === 'published') {
        ex.status = 'ongoing';
        changed = true;
      } else if (nowMs >= endMs && (ex.status === 'published' || ex.status === 'ongoing')) {
        ex.status = 'finished';
        changed = true;
        autoClosedExamIds.push(ex.id);

        // Auto-submit any lingering in-progress attempts for this closed exam
        const examQuestions = db.questions.filter((q) => q.examId === ex.id);
        const lingeringAttempts = db.examAttempts.filter(
          (a) => a.examId === ex.id && a.status === 'in_progress'
        );
        for (const att of lingeringAttempts) {
          for (const q of examQuestions) {
            const existing = db.studentAnswers.find(
              (a) => a.attemptId === att.id && a.questionId === q.id
            );
            if (!existing) {
              db.studentAnswers.push({
                id: newId('ans'),
                attemptId: att.id,
                questionId: q.id,
                answerText: '',
                wordCount: 0,
                updatedAt: nowIso,
                correctionStatus: 'belum_dikoreksi',
              });
            }
          }
          att.status = 'submitted';
          att.autoSubmitted = true;
          att.submittedAt = nowIso;
          att.lastSavedAt = nowIso;
        }
      }
    }

    if (changed) {
      saveDb(db);
      if (db.aiSettings.autoGradeOnSubmit && autoClosedExamIds.length > 0) {
        for (const closedId of autoClosedExamIds) {
          enqueueExamAiEvaluation(closedId, false);
        }
      }
    }
    return changed;
  };

  app.get('/api/exams', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    syncExamSchedules(db);
    const user = req.currentUser!;

    let list = db.exams;
    if (user.roleName === 'student') {
      list = list.filter(
        (ex) =>
          ex.status !== 'draft' &&
          (!user.classId || ex.classId === user.classId) &&
          (!user.departmentId || ex.departmentId === user.departmentId)
      );
    } else if (user.roleName === 'teacher') {
      list = list.filter((ex) => ex.teacherId === user.id);
    }

    const enriched = list.map((ex) => {
      const subject = db.subjects.find((s) => s.id === ex.subjectId);
      const cls = db.classes.find((c) => c.id === ex.classId);
      const dept = db.departments.find((d) => d.id === ex.departmentId);
      const ay = db.academicYears.find((a) => a.id === ex.academicYearId);
      const teacher = db.users.find((u) => u.id === ex.teacherId);
      const qCount = db.questions.filter((q) => q.examId === ex.id).length;
      const attempts = db.examAttempts.filter((a) => a.examId === ex.id);
      const attemptIds = new Set(attempts.map((a) => a.id));
      const answers = db.studentAnswers.filter((a) => attemptIds.has(a.attemptId));
      const ungradedCount = answers.filter((a) => a.correctionStatus === 'belum_dikoreksi').length;
      const pendingVerifyCount = answers.filter((a) => a.correctionStatus === 'menunggu_verifikasi_guru').length;
      const myAttempt =
        user.roleName === 'student'
          ? attempts.find((a) => a.studentId === user.id) ?? null
          : null;
      const myResult =
        user.roleName === 'student'
          ? db.examResults.find((r) => r.examId === ex.id && r.studentId === user.id && r.isPublished) ?? null
          : null;

      return {
        ...ex,
        tokenCode: user.roleName === 'student' ? undefined : ex.tokenCode,
        questionCount: qCount,
        subjectName: subject?.name ?? '-',
        className: cls?.name ?? '-',
        departmentName: dept?.name ?? '-',
        academicYearLabel: ay ? `${ay.yearLabel} (${ay.semester})` : '-',
        teacherName: teacher?.name ?? '-',
        participantCount: attempts.length,
        submittedCount: attempts.filter((a) => a.status !== 'in_progress').length,
        ungradedCount,
        pendingVerifyCount,
        myAttempt,
        myResult,
      };
    });

    res.json({ exams: enriched });
  });

  app.post('/api/exams', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const body = req.body as Partial<Exam>;
    if (!body.title || !body.subjectId || !body.classId || !body.departmentId || !body.academicYearId) {
      res.status(400).json({ error: 'Judul ujian, mata pelajaran, kelas, jurusan, dan tahun pelajaran wajib diisi.' });
      return;
    }

    const startAt = typeof body.startAt === 'string' && body.startAt.trim() ? body.startAt.trim() : new Date().toISOString();
    const endAt = typeof body.endAt === 'string' && body.endAt.trim() ? body.endAt.trim() : new Date(Date.now() + 24 * 3600_000).toISOString();
    const autoSchedule = Boolean(body.autoSchedule);
    if (autoSchedule) {
      const sMs = Date.parse(startAt);
      const eMs = Date.parse(endAt);
      if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= sMs) {
        res.status(400).json({ error: 'Untuk jadwal otomatis, waktu selesai harus setelah waktu mulai.' });
        return;
      }
    }

    const exam: Exam = {
      id: newId('exam'),
      title: body.title.trim(),
      examType: body.examType || 'Sumatif',
      subjectId: body.subjectId,
      classId: body.classId,
      departmentId: body.departmentId,
      academicYearId: body.academicYearId,
      teacherId: req.currentUser!.roleName === 'teacher' ? req.currentUser!.id : body.teacherId || req.currentUser!.id,
      startAt,
      endAt,
      durationMinutes: Number(body.durationMinutes) || 60,
      questionCount: 0,
      tokenCode: (body.tokenCode || generateExamToken()).trim().toUpperCase(),
      useToken: body.useToken !== undefined ? Boolean(body.useToken) : true,
      kkm: Number(body.kkm) || 75,
      status: body.status || (autoSchedule ? 'published' : 'ongoing'),
      shuffleQuestions: Boolean(body.shuffleQuestions),
      autoSchedule,
      createdAt: new Date().toISOString(),
    };

    db.exams.unshift(exam);
    syncExamSchedules(db);
    logActivity(db, req.currentUser!, 'CREATE_EXAM', 'exam', exam.id, `Membuat ujian: ${exam.title}`);
    saveDb(db);
    res.status(201).json({ exam });
  });

  app.put('/api/exams/:id', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Anda hanya dapat mengubah ujian yang Anda buat.' });
      return;
    }

    const patch = req.body as Partial<Exam>;
    const nextStartAt = typeof patch.startAt === 'string' && patch.startAt.trim() ? patch.startAt.trim() : exam.startAt;
    const nextEndAt = typeof patch.endAt === 'string' && patch.endAt.trim() ? patch.endAt.trim() : exam.endAt;
    const nextAutoSchedule = patch.autoSchedule !== undefined ? Boolean(patch.autoSchedule) : Boolean(exam.autoSchedule);
    if (nextAutoSchedule) {
      const sMs = Date.parse(nextStartAt);
      const eMs = Date.parse(nextEndAt);
      if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= sMs) {
        res.status(400).json({ error: 'Untuk jadwal otomatis, waktu selesai harus setelah waktu mulai.' });
        return;
      }
    }

    if (patch.title) exam.title = patch.title.trim();
    if (patch.examType) exam.examType = patch.examType;
    if (patch.subjectId && db.subjects.some((s) => s.id === patch.subjectId)) {
      exam.subjectId = patch.subjectId;
    }
    if (patch.classId && db.classes.some((c) => c.id === patch.classId)) {
      exam.classId = patch.classId;
    }
    if (patch.departmentId && db.departments.some((d) => d.id === patch.departmentId)) {
      exam.departmentId = patch.departmentId;
    }
    if (patch.academicYearId && db.academicYears.some((a) => a.id === patch.academicYearId)) {
      exam.academicYearId = patch.academicYearId;
    }
    if (
      req.currentUser!.roleName === 'admin' &&
      patch.teacherId &&
      db.users.some((u) => u.id === patch.teacherId && (u.roleId === 'role-teacher' || u.roleId === 'role-admin'))
    ) {
      exam.teacherId = patch.teacherId;
    }
    if (patch.durationMinutes) exam.durationMinutes = Number(patch.durationMinutes);
    if (patch.kkm !== undefined) exam.kkm = Number(patch.kkm);
    if (patch.tokenCode !== undefined) exam.tokenCode = patch.tokenCode.trim().toUpperCase();
    if (patch.useToken !== undefined) exam.useToken = Boolean(patch.useToken);
    if (patch.shuffleQuestions !== undefined) exam.shuffleQuestions = Boolean(patch.shuffleQuestions);
    exam.autoSchedule = nextAutoSchedule;
    exam.startAt = nextStartAt;
    exam.endAt = nextEndAt;
    if (
      patch.status &&
      ['draft', 'published', 'ongoing', 'finished', 'results_published'].includes(patch.status)
    ) {
      exam.status = patch.status;
    }

    syncExamSchedules(db);
    logActivity(db, req.currentUser!, 'UPDATE_EXAM', 'exam', exam.id, `Memperbarui ujian ${exam.title} (Status: ${exam.status})`);
    saveDb(db);
    res.json({ exam });
  });

  // One-click clone exam (with all questions, answer keys, rubrics, criteria & optional image reuse)
  app.post('/api/exams/:id/clone', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.currentUser!;
    const source = db.exams.find((e) => e.id === req.params.id);
    if (!source) {
      res.status(404).json({ error: 'Ujian sumber tidak ditemukan.' });
      return;
    }
    if (user.roleName === 'teacher' && source.teacherId !== user.id) {
      res.status(403).json({ error: 'Anda hanya dapat menyalin ujian yang Anda buat.' });
      return;
    }

    const body = (req.body ?? {}) as Partial<Exam>;
    const targetClassId =
      body.classId && db.classes.some((c) => c.id === body.classId) ? body.classId : source.classId;
    const targetClass = db.classes.find((c) => c.id === targetClassId);
    const targetDeptId =
      body.departmentId && db.departments.some((d) => d.id === body.departmentId)
        ? body.departmentId
        : targetClass?.departmentId ?? source.departmentId;
    const targetSubjectId =
      body.subjectId && db.subjects.some((s) => s.id === body.subjectId)
        ? body.subjectId
        : source.subjectId;
    const targetAyId =
      body.academicYearId && db.academicYears.some((a) => a.id === body.academicYearId)
        ? body.academicYearId
        : source.academicYearId;

    const startAt =
      typeof body.startAt === 'string' && body.startAt.trim()
        ? body.startAt.trim()
        : new Date().toISOString();
    const endAt =
      typeof body.endAt === 'string' && body.endAt.trim()
        ? body.endAt.trim()
        : new Date(Date.now() + 24 * 3600_000).toISOString();
    const autoSchedule = body.autoSchedule !== undefined ? Boolean(body.autoSchedule) : Boolean(source.autoSchedule);
    if (autoSchedule) {
      const sMs = Date.parse(startAt);
      const eMs = Date.parse(endAt);
      if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= sMs) {
        res.status(400).json({ error: 'Untuk jadwal otomatis, waktu selesai harus setelah waktu mulai.' });
        return;
      }
    }

    const allowedStatus: Exam['status'][] = ['draft', 'published', 'ongoing'];
    const targetStatus: Exam['status'] =
      body.status && allowedStatus.includes(body.status) ? body.status : 'draft';

    const newExam: Exam = {
      id: newId('exam'),
      title: (typeof body.title === 'string' && body.title.trim()) || `${source.title} (Salinan)`,
      examType: body.examType || source.examType,
      subjectId: targetSubjectId,
      classId: targetClassId,
      departmentId: targetDeptId,
      academicYearId: targetAyId,
      teacherId: user.roleName === 'teacher' ? user.id : body.teacherId || source.teacherId,
      startAt,
      endAt,
      durationMinutes: Number(body.durationMinutes) || source.durationMinutes,
      questionCount: 0,
      tokenCode: (typeof body.tokenCode === 'string' && body.tokenCode.trim()
        ? body.tokenCode.trim()
        : generateExamToken()
      ).toUpperCase(),
      useToken: body.useToken !== undefined ? Boolean(body.useToken) : source.useToken,
      kkm: body.kkm !== undefined ? Number(body.kkm) : source.kkm,
      status: targetStatus,
      shuffleQuestions:
        body.shuffleQuestions !== undefined
          ? Boolean(body.shuffleQuestions)
          : Boolean(source.shuffleQuestions),
      autoSchedule,
      createdAt: new Date().toISOString(),
    };

    const sourceQuestions = db.questions
      .filter((q) => q.examId === source.id)
      .sort((a, b) => a.number - b.number);

    let copiedCount = 0;
    for (const sq of sourceQuestions) {
      copiedCount += 1;
      const nqId = newId('q');
      db.questions.push({
        id: nqId,
        examId: newExam.id,
        number: copiedCount,
        prompt: sq.prompt,
        weight: sq.weight,
        competencyIndicator: sq.competencyIndicator,
        difficulty: sq.difficulty,
        imageUrl: sq.imageUrl ?? null,
        imageCaption: sq.imageCaption ?? '',
      });

      const sak = db.answerKeys.find((k) => k.questionId === sq.id);
      if (sak) {
        db.answerKeys.push({
          id: newId('ak'),
          questionId: nqId,
          keyText: sak.keyText,
          mandatoryConcepts: [...(sak.mandatoryConcepts ?? [])],
          alternativeTolerance: sak.alternativeTolerance ?? '',
          allowSynonyms: sak.allowSynonyms !== false,
        });
      }

      const srub = db.gradingRubrics.find((r) => r.questionId === sq.id);
      if (srub) {
        const nrubId = newId('rub');
        db.gradingRubrics.push({
          id: nrubId,
          questionId: nqId,
          title: `Rubrik Soal ${copiedCount}`,
          maxScore: sq.weight,
          strictnessLevel: srub.strictnessLevel,
        });
        const scrit = db.rubricCriteria.filter((c) => c.rubricId === srub.id);
        for (const c of scrit) {
          db.rubricCriteria.push({
            id: newId('crit'),
            rubricId: nrubId,
            name: c.name,
            description: c.description,
            weightPercent: c.weightPercent,
          });
        }
      }
    }

    newExam.questionCount = copiedCount;
    db.exams.unshift(newExam);
    syncExamSchedules(db);
    logActivity(
      db,
      user,
      'CLONE_EXAM',
      'exam',
      newExam.id,
      `Menyalin ujian "${source.title}" ke "${newExam.title}" (${copiedCount} soal)`
    );
    saveDb(db);
    res.status(201).json({ exam: newExam, copiedQuestions: copiedCount });
  });

  // Cross-exam reusable Question Bank
  app.get('/api/question-bank', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.currentUser!;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';
    const excludeExamId =
      typeof req.query.excludeExamId === 'string' ? req.query.excludeExamId.trim() : '';
    const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    const allowedExams = db.exams.filter((e) =>
      user.roleName === 'admin' ? true : e.teacherId === user.id
    );
    const examMap = new Map(allowedExams.map((e) => [e.id, e]));

    const items = db.questions
      .filter((q) => {
        const ex = examMap.get(q.examId);
        if (!ex) return false;
        if (excludeExamId && ex.id === excludeExamId) return false;
        if (subjectId && ex.subjectId !== subjectId) return false;
        if (difficulty && q.difficulty !== difficulty) return false;
        if (search) {
          const hay = `${q.prompt} ${q.competencyIndicator} ${ex.title}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .map((q) => {
        const ex = examMap.get(q.examId)!;
        const subj = db.subjects.find((s) => s.id === ex.subjectId);
        const cls = db.classes.find((c) => c.id === ex.classId);
        const ay = db.academicYears.find((a) => a.id === ex.academicYearId);
        const ak = db.answerKeys.find((k) => k.questionId === q.id);
        const rub = db.gradingRubrics.find((r) => r.questionId === q.id);
        const critCount = rub
          ? db.rubricCriteria.filter((c) => c.rubricId === rub.id).length
          : 0;
        return {
          id: q.id,
          examId: ex.id,
          examTitle: ex.title,
          subjectId: ex.subjectId,
          subjectName: subj?.name ?? '-',
          className: cls?.name ?? '-',
          academicYearLabel: ay ? `${ay.yearLabel} (${ay.semester})` : '-',
          number: q.number,
          prompt: q.prompt,
          weight: q.weight,
          competencyIndicator: q.competencyIndicator,
          difficulty: q.difficulty,
          hasImage: Boolean(q.imageUrl),
          keyPreview: ak ? ak.keyText.slice(0, 140) : '',
          strictnessLevel: rub?.strictnessLevel ?? 'standar',
          criteriaCount: critCount,
        };
      });

    res.json({ items });
  });

  app.post(
    '/api/exams/:id/questions/import-from-bank',
    requireAuth,
    requireRole('teacher', 'admin'),
    (req: AuthedRequest, res) => {
      const db = getDb();
      const user = req.currentUser!;
      const targetExam = db.exams.find((e) => e.id === req.params.id);
      if (!targetExam) {
        res.status(404).json({ error: 'Ujian tujuan tidak ditemukan.' });
        return;
      }
      if (user.roleName === 'teacher' && targetExam.teacherId !== user.id) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      const ids = sanitizeIdList((req.body as { questionIds?: unknown }).questionIds).slice(0, 50);
      if (ids.length === 0) {
        res.status(400).json({ error: 'Pilih minimal satu soal dari Bank Soal.' });
        return;
      }

      const allowedExamIds = new Set(
        db.exams
          .filter((e) => (user.roleName === 'admin' ? true : e.teacherId === user.id))
          .map((e) => e.id)
      );

      let nextNum = db.questions.filter((q) => q.examId === targetExam.id).length;
      let importedCount = 0;

      for (const qid of ids) {
        const sq = db.questions.find((q) => q.id === qid && allowedExamIds.has(q.examId));
        if (!sq) continue;
        nextNum += 1;
        importedCount += 1;
        const nqId = newId('q');
        db.questions.push({
          id: nqId,
          examId: targetExam.id,
          number: nextNum,
          prompt: sq.prompt,
          weight: sq.weight,
          competencyIndicator: sq.competencyIndicator,
          difficulty: sq.difficulty,
          imageUrl: sq.imageUrl ?? null,
          imageCaption: sq.imageCaption ?? '',
        });

        const sak = db.answerKeys.find((k) => k.questionId === sq.id);
        if (sak) {
          db.answerKeys.push({
            id: newId('ak'),
            questionId: nqId,
            keyText: sak.keyText,
            mandatoryConcepts: [...(sak.mandatoryConcepts ?? [])],
            alternativeTolerance: sak.alternativeTolerance ?? '',
            allowSynonyms: sak.allowSynonyms !== false,
          });
        }

        const srub = db.gradingRubrics.find((r) => r.questionId === sq.id);
        if (srub) {
          const nrubId = newId('rub');
          db.gradingRubrics.push({
            id: nrubId,
            questionId: nqId,
            title: `Rubrik Soal ${nextNum}`,
            maxScore: sq.weight,
            strictnessLevel: srub.strictnessLevel,
          });
          const scrit = db.rubricCriteria.filter((c) => c.rubricId === srub.id);
          for (const c of scrit) {
            db.rubricCriteria.push({
              id: newId('crit'),
              rubricId: nrubId,
              name: c.name,
              description: c.description,
              weightPercent: c.weightPercent,
            });
          }
        }
      }

      if (importedCount === 0) {
        res.status(404).json({ error: 'Tidak ada soal valid yang dapat diimpor.' });
        return;
      }

      targetExam.questionCount = db.questions.filter((q) => q.examId === targetExam.id).length;
      logActivity(
        db,
        user,
        'IMPORT_FROM_QUESTION_BANK',
        'exam',
        targetExam.id,
        `Menyalin ${importedCount} soal dari Bank Soal lintas ujian ke "${targetExam.title}"`
      );
      saveDb(db);
      res.status(201).json({
        ok: true,
        importedCount,
        totalQuestions: targetExam.questionCount,
      });
    }
  );

  app.delete('/api/exams/:id', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Anda hanya dapat menghapus ujian yang Anda buat.' });
      return;
    }

    deleteExamsCascade(db, new Set([exam.id]));
    logActivity(db, req.currentUser!, 'DELETE_EXAM', 'exam', exam.id, `Menghapus ujian ${exam.title}`);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/exams/bulk-delete', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu ujian untuk dihapus.' });
      return;
    }

    const isTeacher = req.currentUser!.roleName === 'teacher';
    const allowedIds = new Set<string>();
    let skippedUnauthorized = 0;

    for (const id of ids) {
      const exam = db.exams.find((e) => e.id === id);
      if (!exam) continue;
      if (isTeacher && exam.teacherId !== req.currentUser!.id) {
        skippedUnauthorized += 1;
        continue;
      }
      allowedIds.add(exam.id);
    }

    if (allowedIds.size === 0) {
      res.status(skippedUnauthorized > 0 ? 403 : 404).json({
        error:
          skippedUnauthorized > 0
            ? 'Anda hanya dapat menghapus ujian yang Anda buat.'
            : 'Tidak ada ujian valid untuk dihapus.',
      });
      return;
    }

    const deletedCount = deleteExamsCascade(db, allowedIds);
    logActivity(
      db,
      req.currentUser!,
      'BULK_DELETE_EXAMS',
      'exam',
      'bulk',
      `Menghapus ${deletedCount} ujian terpilih`
    );
    saveDb(db);
    res.json({ ok: true, deletedCount, skippedUnauthorized });
  });

  app.get('/api/exams/:id/detail', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak untuk ujian guru lain.' });
      return;
    }

    const questions = db.questions
      .filter((q) => q.examId === exam.id)
      .sort((a, b) => a.number - b.number)
      .map((q) => {
        const answerKey = db.answerKeys.find((k) => k.questionId === q.id) ?? null;
        const rubric = db.gradingRubrics.find((r) => r.questionId === q.id) ?? null;
        const criteria = rubric
          ? db.rubricCriteria.filter((c) => c.rubricId === rubric.id)
          : [];
        return {
          ...q,
          answerKey,
          rubric,
          criteria,
        };
      });

    res.json({ exam, questions });
  });

  app.post('/api/exams/:id/questions', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    const {
      questionId,
      prompt,
      weight,
      competencyIndicator,
      difficulty,
      imageUrl,
      imageCaption,
      keyText,
      mandatoryConcepts,
      alternativeTolerance,
      allowSynonyms,
      strictnessLevel,
      criteria,
    } = req.body as {
      questionId?: string;
      prompt?: string;
      weight?: number;
      competencyIndicator?: string;
      difficulty?: Question['difficulty'];
      imageUrl?: string | null;
      imageCaption?: string;
      keyText?: string;
      mandatoryConcepts?: string[];
      alternativeTolerance?: string;
      allowSynonyms?: boolean;
      strictnessLevel?: 'fleksibel' | 'standar' | 'ketat';
      criteria?: Array<{ name: string; description: string; weightPercent: number }>;
    };

    if (!prompt || !keyText || !weight) {
      res.status(400).json({ error: 'Pertanyaan, bobot nilai, dan kunci jawaban wajib diisi.' });
      return;
    }

    const sanitizedImageUrl =
      typeof imageUrl === 'string' && /^\/api\/uploads\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)$/i.test(imageUrl)
        ? imageUrl
        : null;
    const sanitizedCaption = typeof imageCaption === 'string' ? imageCaption.trim().slice(0, 200) : '';

    const normalizedCriteria =
      Array.isArray(criteria) && criteria.length > 0
        ? criteria
        : [
            { name: 'Ketepatan Konsep', description: 'Kebenaran konsep inti.', weightPercent: 40 },
            { name: 'Kelengkapan Jawaban', description: 'Cakupan poin wajib.', weightPercent: 30 },
            { name: 'Penjelasan & Pemahaman', description: 'Kejelasan uraian bahasa sendiri.', weightPercent: 20 },
            { name: 'Contoh atau Penerapan', description: 'Contoh relevan.', weightPercent: 10 },
          ];

    const totalPct = normalizedCriteria.reduce((sum, c) => sum + Number(c.weightPercent), 0);
    if (Math.round(totalPct) !== 100) {
      res.status(400).json({ error: `Total bobot kriteria rubrik harus 100% (saat ini ${totalPct}%).` });
      return;
    }

    let question = questionId ? db.questions.find((q) => q.id === questionId && q.examId === exam.id) : undefined;
    if (question) {
      question.prompt = prompt.trim();
      question.weight = Number(weight);
      question.competencyIndicator = competencyIndicator?.trim() || '-';
      question.difficulty = difficulty || 'sedang';
      question.imageUrl = sanitizedImageUrl;
      question.imageCaption = sanitizedCaption;
    } else {
      const existingCount = db.questions.filter((q) => q.examId === exam.id).length;
      question = {
        id: newId('q'),
        examId: exam.id,
        number: existingCount + 1,
        prompt: prompt.trim(),
        weight: Number(weight),
        competencyIndicator: competencyIndicator?.trim() || '-',
        difficulty: difficulty || 'sedang',
        imageUrl: sanitizedImageUrl,
        imageCaption: sanitizedCaption,
      };
      db.questions.push(question);
    }

    let ak = db.answerKeys.find((k) => k.questionId === question.id);
    if (ak) {
      ak.keyText = keyText.trim();
      ak.mandatoryConcepts = Array.isArray(mandatoryConcepts) ? mandatoryConcepts.filter(Boolean) : [];
      ak.alternativeTolerance = alternativeTolerance?.trim() || '';
      ak.allowSynonyms = allowSynonyms !== false;
    } else {
      ak = {
        id: newId('ak'),
        questionId: question.id,
        keyText: keyText.trim(),
        mandatoryConcepts: Array.isArray(mandatoryConcepts) ? mandatoryConcepts.filter(Boolean) : [],
        alternativeTolerance: alternativeTolerance?.trim() || '',
        allowSynonyms: allowSynonyms !== false,
      };
      db.answerKeys.push(ak);
    }

    let rubric = db.gradingRubrics.find((r) => r.questionId === question.id);
    if (rubric) {
      rubric.maxScore = question.weight;
      rubric.strictnessLevel = strictnessLevel || 'standar';
      db.rubricCriteria = db.rubricCriteria.filter((c) => c.rubricId !== rubric!.id);
    } else {
      rubric = {
        id: newId('rub'),
        questionId: question.id,
        title: `Rubrik Soal ${question.number}`,
        maxScore: question.weight,
        strictnessLevel: strictnessLevel || 'standar',
      };
      db.gradingRubrics.push(rubric);
    }

    for (const c of normalizedCriteria) {
      db.rubricCriteria.push({
        id: newId('crit'),
        rubricId: rubric.id,
        name: c.name.trim(),
        description: c.description.trim(),
        weightPercent: Number(c.weightPercent),
      });
    }

    exam.questionCount = db.questions.filter((q) => q.examId === exam.id).length;
    logActivity(db, req.currentUser!, 'SAVE_QUESTION', 'question', question.id, `Menyimpan soal #${question.number} pada ${exam.title}`);
    saveDb(db);

    res.json({ question, answerKey: ak, rubric });
  });

  app.post('/api/exams/:id/questions/bulk', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    const { items, mode } = req.body as {
      mode?: 'append' | 'replace';
      items?: Array<{
        prompt?: string;
        weight?: number;
        competencyIndicator?: string;
        difficulty?: Question['difficulty'];
        keyText?: string;
        mandatoryConcepts?: string[];
        alternativeTolerance?: string;
        allowSynonyms?: boolean;
        strictnessLevel?: 'fleksibel' | 'standar' | 'ketat';
        criteria?: Array<{ name: string; description: string; weightPercent: number }>;
      }>;
    };

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Tidak ada data soal valid untuk diimpor.' });
      return;
    }
    if (items.length > 100) {
      res.status(400).json({ error: 'Maksimal 100 soal per unggahan template.' });
      return;
    }

    if (mode === 'replace') {
      const hasAttempts = db.examAttempts.some((a) => a.examId === exam.id);
      if (hasAttempts) {
        res.status(409).json({
          error: 'Mode ganti soal tidak diizinkan karena sudah ada siswa yang mengerjakan ujian ini. Gunakan mode tambahkan.',
        });
        return;
      }
    }

    // Validate all rows before mutating database
    const validatedRows = items.map((item, idx) => {
      const rowNum = idx + 1;
      const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
      const keyText = typeof item.keyText === 'string' ? item.keyText.trim() : '';
      const weight = Number(item.weight);
      if (!prompt) {
        throw new Error(`Baris #${rowNum}: Pertanyaan wajib diisi.`);
      }
      if (!keyText) {
        throw new Error(`Baris #${rowNum}: Kunci jawaban wajib diisi.`);
      }
      if (Number.isNaN(weight) || weight <= 0 || weight > 100) {
        throw new Error(`Baris #${rowNum}: Bobot skor harus antara 1 dan 100.`);
      }

      const difficulty: Question['difficulty'] =
        item.difficulty === 'mudah' || item.difficulty === 'sulit' ? item.difficulty : 'sedang';
      const strictnessLevel: 'fleksibel' | 'standar' | 'ketat' =
        item.strictnessLevel === 'fleksibel' || item.strictnessLevel === 'ketat'
          ? item.strictnessLevel
          : 'standar';

      const criteria =
        Array.isArray(item.criteria) && item.criteria.length > 0
          ? item.criteria
          : [
              { name: 'Ketepatan Konsep', description: 'Kebenaran konsep inti terhadap kunci jawaban.', weightPercent: 40 },
              { name: 'Kelengkapan Jawaban', description: 'Cakupan seluruh konsep wajib soal.', weightPercent: 30 },
              { name: 'Penjelasan & Pemahaman', description: 'Kemampuan menjelaskan dengan bahasa sendiri.', weightPercent: 20 },
              { name: 'Contoh atau Penerapan', description: 'Relevansi contoh penerapan nyata.', weightPercent: 10 },
            ];

      const totalPct = criteria.reduce((sum, c) => sum + Number(c.weightPercent), 0);
      if (Math.round(totalPct) !== 100) {
        throw new Error(`Baris #${rowNum}: Total bobot kriteria rubrik harus 100% (saat ini ${totalPct}%).`);
      }

      return {
        prompt,
        weight,
        competencyIndicator:
          typeof item.competencyIndicator === 'string' && item.competencyIndicator.trim()
            ? item.competencyIndicator.trim()
            : '-',
        difficulty,
        keyText,
        mandatoryConcepts: Array.isArray(item.mandatoryConcepts)
          ? item.mandatoryConcepts.map((s) => String(s).trim()).filter(Boolean)
          : [],
        alternativeTolerance:
          typeof item.alternativeTolerance === 'string' ? item.alternativeTolerance.trim() : '',
        allowSynonyms: item.allowSynonyms !== false,
        strictnessLevel,
        criteria,
      };
    });

    if (mode === 'replace') {
      const oldQuestionIds = db.questions.filter((q) => q.examId === exam.id).map((q) => q.id);
      const oldRubricIds = db.gradingRubrics
        .filter((r) => oldQuestionIds.includes(r.questionId))
        .map((r) => r.id);
      db.questions = db.questions.filter((q) => q.examId !== exam.id);
      db.answerKeys = db.answerKeys.filter((k) => !oldQuestionIds.includes(k.questionId));
      db.gradingRubrics = db.gradingRubrics.filter((r) => !oldQuestionIds.includes(r.questionId));
      db.rubricCriteria = db.rubricCriteria.filter((c) => !oldRubricIds.includes(c.rubricId));
    }

    let nextNumber = db.questions.filter((q) => q.examId === exam.id).length;
    const createdCount = validatedRows.length;

    for (const row of validatedRows) {
      nextNumber += 1;
      const qId = newId('q');
      db.questions.push({
        id: qId,
        examId: exam.id,
        number: nextNumber,
        prompt: row.prompt,
        weight: row.weight,
        competencyIndicator: row.competencyIndicator,
        difficulty: row.difficulty,
      });
      db.answerKeys.push({
        id: newId('ak'),
        questionId: qId,
        keyText: row.keyText,
        mandatoryConcepts: row.mandatoryConcepts,
        alternativeTolerance: row.alternativeTolerance,
        allowSynonyms: row.allowSynonyms,
      });
      const rubId = newId('rub');
      db.gradingRubrics.push({
        id: rubId,
        questionId: qId,
        title: `Rubrik Soal ${nextNumber}`,
        maxScore: row.weight,
        strictnessLevel: row.strictnessLevel,
      });
      for (const c of row.criteria) {
        db.rubricCriteria.push({
          id: newId('crit'),
          rubricId: rubId,
          name: c.name.trim(),
          description: c.description.trim(),
          weightPercent: Number(c.weightPercent),
        });
      }
    }

    exam.questionCount = db.questions.filter((q) => q.examId === exam.id).length;
    logActivity(
      db,
      req.currentUser!,
      'BULK_IMPORT_QUESTIONS',
      'exam',
      exam.id,
      `Mengimpor ${createdCount} soal & kunci jawaban via template (${mode === 'replace' ? 'ganti semua' : 'tambahkan'})`
    );
    saveDb(db);
    res.status(201).json({ importedCount: createdCount, totalQuestions: exam.questionCount });
  });

  app.post('/api/exams/:id/questions/bulk-delete', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Anda hanya dapat menghapus soal pada ujian yang Anda buat.' });
      return;
    }

    const ids = sanitizeIdList((req.body as { ids?: unknown }).ids);
    if (ids.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu soal untuk dihapus.' });
      return;
    }

    const requested = new Set(ids);
    const examQuestionIds = new Set(
      db.questions.filter((q) => q.examId === exam.id && requested.has(q.id)).map((q) => q.id)
    );
    if (examQuestionIds.size === 0) {
      res.status(404).json({ error: 'Tidak ada soal valid pada ujian ini untuk dihapus.' });
      return;
    }

    const result = deleteQuestionsCascade(db, exam, examQuestionIds);
    logActivity(
      db,
      req.currentUser!,
      'BULK_DELETE_QUESTIONS',
      'exam',
      exam.id,
      `Menghapus ${result.deletedCount} soal terpilih dari ujian ${exam.title}`
    );
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.delete('/api/exams/:id/questions', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Anda hanya dapat mengosongkan bank soal ujian yang Anda buat.' });
      return;
    }

    const allQuestionIds = new Set(db.questions.filter((q) => q.examId === exam.id).map((q) => q.id));
    const result = deleteQuestionsCascade(db, exam, allQuestionIds);
    logActivity(
      db,
      req.currentUser!,
      'CLEAR_EXAM_QUESTIONS',
      'exam',
      exam.id,
      `Mengosongkan ${result.deletedCount} soal dari bank soal ujian ${exam.title}`
    );
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  app.delete('/api/questions/:id', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const question = db.questions.find((q) => q.id === req.params.id);
    if (!question) {
      res.status(404).json({ error: 'Soal tidak ditemukan.' });
      return;
    }
    const exam = db.exams.find((e) => e.id === question.examId);
    if (exam && req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    const result = deleteQuestionsCascade(db, exam, new Set([question.id]));
    logActivity(
      db,
      req.currentUser!,
      'DELETE_QUESTION',
      'question',
      question.id,
      `Menghapus soal #${question.number} dari ujian ${exam?.title || question.examId}`
    );
    saveDb(db);
    res.json({ ok: true, ...result });
  });

  // =========================================================================
  // 3B. LEARNING MATERIALS PER CHAPTER & AI QUESTION GENERATOR
  // =========================================================================
  const ALLOWED_SOURCE_TYPES = new Set<LearningMaterial['sourceFileType']>([
    'text',
    'txt',
    'md',
    'pdf',
    'docx',
  ]);

  app.get('/api/materials', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.currentUser!;
    const subjectFilter = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';

    let list = db.learningMaterials;
    if (user.roleName === 'teacher') {
      list = list.filter((m) => m.teacherId === user.id);
    } else if (user.roleName === 'student') {
      list = list.filter(
        (m) => m.isPublishedToStudents && (!m.classId || m.classId === user.classId)
      );
    }
    if (subjectFilter) {
      list = list.filter((m) => m.subjectId === subjectFilter);
    }

    const enriched = [...list]
      .sort((a, b) => {
        if (a.subjectId !== b.subjectId) return a.subjectId.localeCompare(b.subjectId);
        if (a.chapterNumber !== b.chapterNumber) return a.chapterNumber - b.chapterNumber;
        return a.createdAt.localeCompare(b.createdAt);
      })
      .map((m) => {
        const subject = db.subjects.find((s) => s.id === m.subjectId);
        const cls = m.classId ? db.classes.find((c) => c.id === m.classId) : undefined;
        const teacher = db.users.find((u) => u.id === m.teacherId);
        return {
          ...m,
          subjectName: subject?.name ?? '-',
          className: cls?.name ?? 'Semua Kelas',
          teacherName: teacher?.name ?? '-',
          charCount: m.contentText.length,
        };
      });

    res.json({ materials: enriched });
  });

  app.post(
    '/api/materials/extract',
    requireAuth,
    requireRole('teacher', 'admin'),
    async (req: AuthedRequest, res) => {
      try {
        const { fileName, base64Data } = req.body as {
          fileName?: string;
          base64Data?: string;
        };
        if (!fileName || typeof fileName !== 'string' || !base64Data || typeof base64Data !== 'string') {
          res.status(400).json({ error: 'Nama berkas dan data berkas wajib dikirim.' });
          return;
        }
        const extracted = await extractMaterialTextFromBase64({ fileName, base64Data });
        res.json(extracted);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Berkas tidak dapat dibaca. Pastikan berkas tidak rusak atau terenkripsi.';
        res.status(400).json({ error: msg });
      }
    }
  );

  app.post('/api/materials', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.currentUser!;
    const {
      subjectId,
      classId,
      chapterNumber,
      title,
      description,
      contentText,
      sourceFileName,
      sourceFileType,
      isPublishedToStudents,
    } = req.body as Partial<LearningMaterial>;

    if (!subjectId || !db.subjects.some((s) => s.id === subjectId)) {
      res.status(400).json({ error: 'Mata pelajaran wajib dipilih dan harus valid.' });
      return;
    }
    const cleanClassId = classId ? String(classId).trim() : null;
    if (cleanClassId && !db.classes.some((c) => c.id === cleanClassId)) {
      res.status(400).json({ error: 'Kelas yang dipilih tidak valid.' });
      return;
    }
    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 140) : '';
    if (cleanTitle.length < 3) {
      res.status(400).json({ error: 'Judul bab wajib minimal 3 karakter.' });
      return;
    }
    const cleanContent = typeof contentText === 'string' ? contentText.trim() : '';
    if (cleanContent.length < 30) {
      res.status(400).json({ error: 'Isi teks materi minimal 30 karakter.' });
      return;
    }
    if (cleanContent.length > 60_000) {
      res.status(400).json({ error: 'Isi teks materi maksimal 60.000 karakter per bab.' });
      return;
    }
    const safeChapter = Math.max(1, Math.min(999, Math.round(Number(chapterNumber) || 1)));
    const safeType: LearningMaterial['sourceFileType'] =
      sourceFileType && ALLOWED_SOURCE_TYPES.has(sourceFileType) ? sourceFileType : 'text';
    const safeFileName =
      typeof sourceFileName === 'string' && sourceFileName.trim()
        ? sourceFileName.trim().slice(0, 180)
        : null;

    const now = new Date().toISOString();
    const material: LearningMaterial = {
      id: newId('mat'),
      subjectId,
      classId: cleanClassId,
      teacherId: user.id,
      chapterNumber: safeChapter,
      title: cleanTitle,
      description: typeof description === 'string' ? description.trim().slice(0, 400) : '',
      contentText: cleanContent,
      sourceFileName: safeFileName,
      sourceFileType: safeType,
      isPublishedToStudents: Boolean(isPublishedToStudents),
      createdAt: now,
      updatedAt: now,
    };

    db.learningMaterials.push(material);
    logActivity(
      db,
      user,
      'CREATE_MATERIAL',
      'material',
      material.id,
      `Menambahkan Bab ${material.chapterNumber}: ${material.title}`
    );
    saveDb(db);
    res.status(201).json({ material });
  });

  app.put('/api/materials/:id', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.currentUser!;
    const material = db.learningMaterials.find((m) => m.id === req.params.id);
    if (!material) {
      res.status(404).json({ error: 'Bab materi tidak ditemukan.' });
      return;
    }
    if (user.roleName === 'teacher' && material.teacherId !== user.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    const {
      subjectId,
      classId,
      chapterNumber,
      title,
      description,
      contentText,
      sourceFileName,
      sourceFileType,
      isPublishedToStudents,
    } = req.body as Partial<LearningMaterial>;

    if (subjectId !== undefined) {
      if (!db.subjects.some((s) => s.id === subjectId)) {
        res.status(400).json({ error: 'Mata pelajaran tidak valid.' });
        return;
      }
      material.subjectId = subjectId;
    }
    if (classId !== undefined) {
      const cleanClassId = classId ? String(classId).trim() : null;
      if (cleanClassId && !db.classes.some((c) => c.id === cleanClassId)) {
        res.status(400).json({ error: 'Kelas tidak valid.' });
        return;
      }
      material.classId = cleanClassId;
    }
    if (chapterNumber !== undefined) {
      material.chapterNumber = Math.max(1, Math.min(999, Math.round(Number(chapterNumber) || 1)));
    }
    if (title !== undefined) {
      const cleanTitle = String(title).trim().slice(0, 140);
      if (cleanTitle.length < 3) {
        res.status(400).json({ error: 'Judul bab wajib minimal 3 karakter.' });
        return;
      }
      material.title = cleanTitle;
    }
    if (description !== undefined) {
      material.description = String(description).trim().slice(0, 400);
    }
    if (contentText !== undefined) {
      const cleanContent = String(contentText).trim();
      if (cleanContent.length < 30 || cleanContent.length > 60_000) {
        res.status(400).json({ error: 'Isi teks materi wajib 30–60.000 karakter.' });
        return;
      }
      material.contentText = cleanContent;
    }
    if (sourceFileName !== undefined) {
      material.sourceFileName =
        typeof sourceFileName === 'string' && sourceFileName.trim()
          ? sourceFileName.trim().slice(0, 180)
          : null;
    }
    if (sourceFileType !== undefined && ALLOWED_SOURCE_TYPES.has(sourceFileType)) {
      material.sourceFileType = sourceFileType;
    }
    if (typeof isPublishedToStudents === 'boolean') {
      material.isPublishedToStudents = isPublishedToStudents;
    }

    material.updatedAt = new Date().toISOString();
    logActivity(
      db,
      user,
      'UPDATE_MATERIAL',
      'material',
      material.id,
      `Memperbarui Bab ${material.chapterNumber}: ${material.title}`
    );
    saveDb(db);
    res.json({ material });
  });

  app.delete('/api/materials/:id', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.currentUser!;
    const material = db.learningMaterials.find((m) => m.id === req.params.id);
    if (!material) {
      res.status(404).json({ error: 'Bab materi tidak ditemukan.' });
      return;
    }
    if (user.roleName === 'teacher' && material.teacherId !== user.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    db.learningMaterials = db.learningMaterials.filter((m) => m.id !== material.id);
    logActivity(
      db,
      user,
      'DELETE_MATERIAL',
      'material',
      material.id,
      `Menghapus Bab ${material.chapterNumber}: ${material.title}`
    );
    saveDb(db);
    res.json({ ok: true });
  });

  app.post(
    '/api/exams/:id/questions/generate-from-materials',
    requireAuth,
    requireRole('teacher', 'admin'),
    async (req: AuthedRequest, res) => {
      const db = getDb();
      const user = req.currentUser!;
      const exam = db.exams.find((e) => e.id === req.params.id);
      if (!exam) {
        res.status(404).json({ error: 'Ujian tidak ditemukan.' });
        return;
      }
      if (user.roleName === 'teacher' && exam.teacherId !== user.id) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      const {
        materialIds,
        count,
        difficulty,
        totalWeight,
        strictnessLevel,
        extraInstructions,
      } = req.body as {
        materialIds?: unknown;
        count?: number;
        difficulty?: DifficultyLevel | 'campuran';
        totalWeight?: number;
        strictnessLevel?: StrictnessLevel;
        extraInstructions?: string;
      };

      const ids = sanitizeIdList(materialIds);
      if (ids.length === 0) {
        res.status(400).json({ error: 'Pilih minimal satu bab bahan belajar.' });
        return;
      }

      const selectedMaterials = db.learningMaterials.filter(
        (m) => ids.includes(m.id) && (user.roleName === 'admin' || m.teacherId === user.id)
      );
      if (selectedMaterials.length === 0) {
        res.status(404).json({ error: 'Bahan belajar yang dipilih tidak ditemukan.' });
        return;
      }

      const safeDifficulty: DifficultyLevel | 'campuran' =
        difficulty === 'mudah' || difficulty === 'sedang' || difficulty === 'sulit'
          ? difficulty
          : 'campuran';
      const safeStrictness: StrictnessLevel =
        strictnessLevel === 'fleksibel' || strictnessLevel === 'ketat'
          ? strictnessLevel
          : 'standar';
      const safeCount = Math.max(1, Math.min(10, Math.round(Number(count) || 5)));
      const safeTotalWeight = Math.max(safeCount, Math.min(1000, Math.round(Number(totalWeight) || 100)));

      try {
        const drafts = await generateQuestionsFromMaterials({
          examId: exam.id,
          materials: selectedMaterials,
          count: safeCount,
          difficulty: safeDifficulty,
          totalWeight: safeTotalWeight,
          strictnessLevel: safeStrictness,
          extraInstructions: typeof extraInstructions === 'string' ? extraInstructions : undefined,
        });
        res.json({ drafts });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal membuat draf soal dengan AI.';
        res.status(502).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/exams/:id/questions/batch',
    requireAuth,
    requireRole('teacher', 'admin'),
    (req: AuthedRequest, res) => {
      const db = getDb();
      const user = req.currentUser!;
      const exam = db.exams.find((e) => e.id === req.params.id);
      if (!exam) {
        res.status(404).json({ error: 'Ujian tidak ditemukan.' });
        return;
      }
      if (user.roleName === 'teacher' && exam.teacherId !== user.id) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      const { items } = req.body as {
        items?: Array<{
          prompt?: string;
          competencyIndicator?: string;
          difficulty?: DifficultyLevel;
          weight?: number;
          keyText?: string;
          mandatoryConcepts?: string[];
          alternativeTolerance?: string;
          allowSynonyms?: boolean;
          strictnessLevel?: StrictnessLevel;
          criteria?: Array<{ name?: string; description?: string; weightPercent?: number }>;
        }>;
      };

      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Tidak ada draf soal untuk disimpan.' });
        return;
      }
      if (items.length > 50) {
        res.status(400).json({ error: 'Maksimal 50 soal per penyimpanan batch.' });
        return;
      }

      // Validate all items first so batch save is atomic
      const validated: Array<{
        prompt: string;
        competencyIndicator: string;
        difficulty: DifficultyLevel;
        weight: number;
        keyText: string;
        mandatoryConcepts: string[];
        alternativeTolerance: string;
        allowSynonyms: boolean;
        strictnessLevel: StrictnessLevel;
        criteria: Array<{ name: string; description: string; weightPercent: number }>;
      }> = [];

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const prompt = String(it?.prompt || '').trim();
        const keyText = String(it?.keyText || '').trim();
        const weight = Number(it?.weight);
        if (!prompt || !keyText || !Number.isFinite(weight) || weight <= 0) {
          res.status(400).json({
            error: `Draf #${i + 1}: pertanyaan, kunci jawaban, dan bobot nilai (>0) wajib diisi.`,
          });
          return;
        }
        const rawCrit =
          Array.isArray(it?.criteria) && it.criteria.length > 0
            ? it.criteria.map((c) => ({
                name: String(c?.name || '').trim(),
                description: String(c?.description || '').trim(),
                weightPercent: Number(c?.weightPercent) || 0,
              }))
            : [
                { name: 'Ketepatan Konsep', description: 'Kebenaran konsep inti.', weightPercent: 40 },
                { name: 'Kelengkapan Jawaban', description: 'Cakupan poin wajib.', weightPercent: 30 },
                { name: 'Penjelasan & Pemahaman', description: 'Kejelasan uraian bahasa sendiri.', weightPercent: 20 },
                { name: 'Contoh atau Penerapan', description: 'Contoh relevan.', weightPercent: 10 },
              ];
        const totalPct = rawCrit.reduce((s, c) => s + c.weightPercent, 0);
        if (Math.round(totalPct) !== 100) {
          res.status(400).json({
            error: `Draf #${i + 1}: total bobot kriteria rubrik harus 100% (saat ini ${totalPct}%).`,
          });
          return;
        }
        const difficulty: DifficultyLevel =
          it?.difficulty === 'mudah' || it?.difficulty === 'sulit' ? it.difficulty : 'sedang';
        const strictness: StrictnessLevel =
          it?.strictnessLevel === 'fleksibel' || it?.strictnessLevel === 'ketat'
            ? it.strictnessLevel
            : 'standar';

        validated.push({
          prompt,
          competencyIndicator: String(it?.competencyIndicator || '-').trim().slice(0, 200),
          difficulty,
          weight: Math.round(weight),
          keyText,
          mandatoryConcepts: Array.isArray(it?.mandatoryConcepts)
            ? it.mandatoryConcepts.map((c) => String(c || '').trim()).filter(Boolean).slice(0, 12)
            : [],
          alternativeTolerance: String(it?.alternativeTolerance || '').trim().slice(0, 500),
          allowSynonyms: it?.allowSynonyms !== false,
          strictnessLevel: strictness,
          criteria: rawCrit,
        });
      }

      let nextNumber = db.questions.filter((q) => q.examId === exam.id).length;
      const createdIds: string[] = [];

      for (const item of validated) {
        nextNumber += 1;
        const qId = newId('q');
        db.questions.push({
          id: qId,
          examId: exam.id,
          number: nextNumber,
          prompt: item.prompt,
          weight: item.weight,
          competencyIndicator: item.competencyIndicator,
          difficulty: item.difficulty,
          imageUrl: null,
          imageCaption: '',
        });
        db.answerKeys.push({
          id: newId('ak'),
          questionId: qId,
          keyText: item.keyText,
          mandatoryConcepts: item.mandatoryConcepts,
          alternativeTolerance: item.alternativeTolerance,
          allowSynonyms: item.allowSynonyms,
        });
        const rubId = newId('rub');
        db.gradingRubrics.push({
          id: rubId,
          questionId: qId,
          title: `Rubrik Soal ${nextNumber}`,
          maxScore: item.weight,
          strictnessLevel: item.strictnessLevel,
        });
        for (const c of item.criteria) {
          db.rubricCriteria.push({
            id: newId('crit'),
            rubricId: rubId,
            name: c.name || 'Kriteria',
            description: c.description || '-',
            weightPercent: c.weightPercent,
          });
        }
        createdIds.push(qId);
      }

      exam.questionCount = db.questions.filter((q) => q.examId === exam.id).length;
      logActivity(
        db,
        user,
        'BATCH_SAVE_AI_QUESTIONS',
        'exam',
        exam.id,
        `Menyimpan ${createdIds.length} soal dari generator AI ke ${exam.title}`
      );
      saveDb(db);
      res.status(201).json({ ok: true, savedCount: createdIds.length, totalQuestions: exam.questionCount });
    }
  );

  app.get('/api/exams/:id/monitor', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak untuk ujian guru lain.' });
      return;
    }
    const totalQuestions = db.questions.filter((q) => q.examId === exam.id).length;
    const classStudents = db.users.filter(
      (u) => u.roleId === 'role-student' && u.classId === exam.classId && u.isActive
    );

    const participants = classStudents.map((stu) => {
      const attempt = db.examAttempts.find((a) => a.examId === exam.id && a.studentId === stu.id);
      const answers = attempt
        ? db.studentAnswers.filter((ans) => ans.attemptId === attempt.id && ans.answerText.trim().length > 0)
        : [];
      return {
        studentId: stu.id,
        name: stu.name,
        nisNip: stu.nisNip,
        attemptStatus: attempt?.status ?? 'not_started',
        answeredCount: answers.length,
        totalQuestions,
        startedAt: attempt?.startedAt ?? null,
        lastSavedAt: attempt?.lastSavedAt ?? null,
        submittedAt: attempt?.submittedAt ?? null,
        autoSubmitted: attempt?.autoSubmitted ?? false,
        violationCount: attempt?.violationCount ?? 0,
        tabLeaveCount: attempt?.tabLeaveCount ?? 0,
        lastViolationType: attempt?.lastViolationType ?? null,
        lastViolationAt: attempt?.lastViolationAt ?? null,
      };
    });

    res.json({ exam, participants });
  });

  // =========================================================================
  // 4. STUDENT EXAM TAKING, AUTOSAVE & SUBMISSION
  // =========================================================================
  app.post('/api/student/exams/:id/start', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
    const db = getDb();
    syncExamSchedules(db);
    const student = req.currentUser!;
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (student.classId && exam.classId !== student.classId) {
      res.status(403).json({ error: 'Ujian ini tidak ditujukan untuk kelas Anda.' });
      return;
    }
    if (exam.autoSchedule) {
      const startMs = Date.parse(exam.startAt);
      const endMs = Date.parse(exam.endAt);
      const nowMs = Date.now();
      if (Number.isFinite(startMs) && nowMs < startMs) {
        res.status(400).json({ error: 'Ujian belum memasuki waktu buka sesuai jadwal.' });
        return;
      }
      if (Number.isFinite(endMs) && nowMs >= endMs) {
        res.status(400).json({ error: 'Waktu pelaksanaan ujian telah berakhir sesuai jadwal.' });
        return;
      }
    }
    if (exam.status !== 'ongoing' && exam.status !== 'published') {
      res.status(400).json({ error: 'Ujian tidak sedang dibuka untuk dikerjakan.' });
      return;
    }

    let attempt = db.examAttempts.find((a) => a.examId === exam.id && a.studentId === student.id);
    if (attempt && attempt.status !== 'in_progress') {
      res.status(409).json({ error: 'Anda sudah mengirimkan jawaban untuk ujian ini.' });
      return;
    }

    const baseQuestions = db.questions
      .filter((q) => q.examId === exam.id)
      .sort((a, b) => a.number - b.number);

    if (baseQuestions.length === 0) {
      res.status(400).json({ error: 'Ujian ini belum memiliki soal. Hubungi guru pengampu.' });
      return;
    }

    if (!attempt) {
      if (exam.useToken) {
        const { tokenCode } = req.body as { tokenCode?: string };
        if (!tokenCode || tokenCode.trim().toUpperCase() !== exam.tokenCode.toUpperCase()) {
          res.status(403).json({ error: 'Token ujian tidak sesuai. Minta token aktif kepada guru pengawas.' });
          return;
        }
      }
      const nowIso = new Date().toISOString();
      const questionOrder = exam.shuffleQuestions
        ? shuffleIds(baseQuestions.map((q) => q.id))
        : baseQuestions.map((q) => q.id);

      attempt = {
        id: newId('att'),
        examId: exam.id,
        studentId: student.id,
        startedAt: nowIso,
        submittedAt: null,
        status: 'in_progress',
        autoSubmitted: false,
        lastSavedAt: nowIso,
        questionOrder,
      };
      db.examAttempts.push(attempt);
      logActivity(db, student, 'START_EXAM', 'exam', exam.id, `Memulai pengerjaan ujian ${exam.title}`);
      saveDb(db);
    }

    // Apply persisted deterministic question order if available
    const orderList = Array.isArray(attempt.questionOrder) && attempt.questionOrder.length > 0
      ? attempt.questionOrder
      : [];
    const orderRank = new Map(orderList.map((id, idx) => [id, idx]));
    const orderedQuestions = [...baseQuestions].sort((a, b) => {
      const ra = orderRank.has(a.id) ? orderRank.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const rb = orderRank.has(b.id) ? orderRank.get(b.id)! : Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return a.number - b.number;
    });

    const questions = orderedQuestions.map((q, idx) => ({
      id: q.id,
      examId: q.examId,
      number: idx + 1,
      prompt: q.prompt,
      weight: q.weight,
      competencyIndicator: q.competencyIndicator,
      difficulty: q.difficulty,
      imageUrl: q.imageUrl ?? null,
      imageCaption: q.imageCaption ?? '',
    }));

    const answers = db.studentAnswers.filter((a) => a.attemptId === attempt!.id);
    const elapsedSec = Math.floor((Date.now() - new Date(attempt.startedAt).getTime()) / 1000);
    let remainingSeconds = Math.max(0, exam.durationMinutes * 60 - elapsedSec);
    if (exam.autoSchedule) {
      const endMs = Date.parse(exam.endAt);
      if (Number.isFinite(endMs)) {
        const untilEndSec = Math.max(0, Math.floor((endMs - Date.now()) / 1000));
        remainingSeconds = Math.min(remainingSeconds, untilEndSec);
      }
    }

    res.json({
      exam: {
        id: exam.id,
        title: exam.title,
        examType: exam.examType,
        durationMinutes: exam.durationMinutes,
        kkm: exam.kkm,
      },
      attempt,
      remainingSeconds,
      questions,
      answers,
    });
  });

  app.put('/api/student/attempts/:attemptId/autosave', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
    const db = getDb();
    syncExamSchedules(db);
    const attempt = db.examAttempts.find((a) => a.id === req.params.attemptId);
    if (!attempt || attempt.studentId !== req.currentUser!.id) {
      res.status(404).json({ error: 'Sesi pengerjaan tidak ditemukan.' });
      return;
    }
    if (attempt.status !== 'in_progress') {
      res.status(409).json({ error: 'Ujian sudah dikumpulkan dan tidak dapat diubah lagi.' });
      return;
    }

    const { questionId, answerText } = req.body as { questionId?: string; answerText?: string };
    if (!questionId || typeof answerText !== 'string') {
      res.status(400).json({ error: 'Data jawaban tidak valid.' });
      return;
    }

    const questionExists = db.questions.some((q) => q.id === questionId && q.examId === attempt.examId);
    if (!questionExists) {
      res.status(400).json({ error: 'Soal tidak termasuk dalam ujian ini.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const trimmed = answerText.trim();
    const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

    let ans = db.studentAnswers.find(
      (a) => a.attemptId === attempt.id && a.questionId === questionId
    );
    if (ans) {
      ans.answerText = answerText;
      ans.wordCount = wordCount;
      ans.updatedAt = nowIso;
    } else {
      ans = {
        id: newId('ans'),
        attemptId: attempt.id,
        questionId,
        answerText,
        wordCount,
        updatedAt: nowIso,
        correctionStatus: 'belum_dikoreksi',
      };
      db.studentAnswers.push(ans);
    }

    attempt.lastSavedAt = nowIso;
    saveDb(db);
    res.json({ savedAt: nowIso, wordCount, answerId: ans.id });
  });

  app.post('/api/student/attempts/:attemptId/submit', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
    const db = getDb();
    syncExamSchedules(db);
    const attempt = db.examAttempts.find((a) => a.id === req.params.attemptId);
    if (!attempt || attempt.studentId !== req.currentUser!.id) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }
    if (attempt.status !== 'in_progress') {
      res.status(409).json({ error: 'Jawaban ujian sudah pernah dikumpulkan sebelumnya.' });
      return;
    }

    const { answers, autoSubmitted } = req.body as {
      answers?: Record<string, string>;
      autoSubmitted?: boolean;
    };
    const nowIso = new Date().toISOString();

    // Sync final snapshot of answers & ensure all questions have a StudentAnswer row
    const examQuestions = db.questions.filter((q) => q.examId === attempt.examId);
    for (const q of examQuestions) {
      const text = answers?.[q.id] ?? db.studentAnswers.find((a) => a.attemptId === attempt.id && a.questionId === q.id)?.answerText ?? '';
      const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
      const existing = db.studentAnswers.find((a) => a.attemptId === attempt.id && a.questionId === q.id);
      if (existing) {
        existing.answerText = text;
        existing.wordCount = wordCount;
        existing.updatedAt = nowIso;
      } else {
        db.studentAnswers.push({
          id: newId('ans'),
          attemptId: attempt.id,
          questionId: q.id,
          answerText: text,
          wordCount,
          updatedAt: nowIso,
          correctionStatus: 'belum_dikoreksi',
        });
      }
    }

    attempt.status = 'submitted';
    attempt.submittedAt = nowIso;
    attempt.lastSavedAt = nowIso;
    attempt.autoSubmitted = Boolean(autoSubmitted);

    logActivity(
      db,
      req.currentUser!,
      'SUBMIT_EXAM',
      'examAttempt',
      attempt.id,
      `Mengumpulkan jawaban ujian (${autoSubmitted ? 'otomatis saat waktu habis' : 'manual'})`
    );
    saveDb(db);

    if (db.aiSettings.autoGradeOnSubmit) {
      enqueueExamAiEvaluation(attempt.examId, false);
    }

    res.json({ attempt });
  });

  app.post('/api/student/attempts/:attemptId/violation', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
    const db = getDb();
    const attempt = db.examAttempts.find((a) => a.id === req.params.attemptId);
    if (!attempt || attempt.studentId !== req.currentUser!.id) {
      res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
      return;
    }
    if (attempt.status !== 'in_progress') {
      res.json({
        violationCount: attempt.violationCount ?? 0,
        tabLeaveCount: attempt.tabLeaveCount ?? 0,
      });
      return;
    }

    const ALLOWED_TYPES: IntegrityViolationType[] = [
      'copy_attempt',
      'paste_attempt',
      'cut_attempt',
      'context_menu',
      'shortcut_blocked',
      'tab_leave',
      'fullscreen_exit',
    ];
    const { type, detail } = req.body as { type?: string; detail?: string };
    if (!type || !ALLOWED_TYPES.includes(type as IntegrityViolationType)) {
      res.status(400).json({ error: 'Jenis pelanggaran integritas tidak valid.' });
      return;
    }

    const vType = type as IntegrityViolationType;
    const nowIso = new Date().toISOString();
    const cleanDetail = typeof detail === 'string' ? detail.trim().slice(0, 160) : vType;

    attempt.violationCount = (attempt.violationCount ?? 0) + 1;
    if (vType === 'tab_leave' || vType === 'fullscreen_exit') {
      attempt.tabLeaveCount = (attempt.tabLeaveCount ?? 0) + 1;
    }
    attempt.lastViolationType = vType;
    attempt.lastViolationAt = nowIso;
    attempt.integrityEvents = attempt.integrityEvents ?? [];
    attempt.integrityEvents.unshift({ type: vType, detail: cleanDetail, at: nowIso });
    if (attempt.integrityEvents.length > 50) {
      attempt.integrityEvents = attempt.integrityEvents.slice(0, 50);
    }

    logActivity(
      db,
      req.currentUser!,
      'EXAM_INTEGRITY_ALERT',
      'examAttempt',
      attempt.id,
      `Peringatan integritas (${vType}): ${cleanDetail}`
    );
    saveDb(db);

    res.json({
      violationCount: attempt.violationCount,
      tabLeaveCount: attempt.tabLeaveCount ?? 0,
      lastViolationAt: nowIso,
    });
  });

  app.get('/api/student/results', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
    const db = getDb();
    syncExamSchedules(db);
    const student = req.currentUser!;
    const attempts = db.examAttempts.filter((a) => a.studentId === student.id);

    const results = attempts.map((att) => {
      const exam = db.exams.find((e) => e.id === att.examId);
      const subject = exam ? db.subjects.find((s) => s.id === exam.subjectId) : undefined;
      const result = db.examResults.find((r) => r.attemptId === att.id && r.isPublished);
      const answers = result
        ? db.studentAnswers
            .filter((a) => a.attemptId === att.id)
            .map((a) => {
              const q = db.questions.find((qq) => qq.id === a.questionId);
              const ev = db.aiEvaluations.find((e) => e.studentAnswerId === a.id);
              const rev = db.teacherReviews.find((r) => r.studentAnswerId === a.id);
              return {
                questionNumber: q?.number ?? 0,
                prompt: q?.prompt ?? '',
                maxScore: q?.weight ?? 0,
                answerText: a.answerText,
                finalScore: rev ? rev.finalScore : ev?.aiScore ?? 0,
                improvementFeedback: ev?.improvementFeedback ?? '',
                teacherNotes: rev?.teacherNotes ?? '',
                correctParts: ev?.correctParts ?? [],
                missingParts: ev?.missingParts ?? [],
              };
            })
            .sort((a, b) => a.questionNumber - b.questionNumber)
        : [];

      return {
        attemptId: att.id,
        examId: att.examId,
        examTitle: exam?.title ?? '-',
        examType: exam?.examType ?? 'Sumatif',
        subjectId: exam?.subjectId ?? '',
        subjectName: subject?.name ?? '-',
        kkm: exam?.kkm ?? 75,
        submittedAt: att.submittedAt,
        status: att.status,
        isPublished: Boolean(result),
        result: result ?? null,
        details: answers,
      };
    });

    res.json({ results });
  });

  // =========================================================================
  // 5. AI EVALUATION, TEACHER VERIFICATION & ACADEMIC REPORTS
  // =========================================================================
  app.post('/api/exams/:id/evaluate-ai', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const { forceRegrade } = (req.body ?? {}) as { forceRegrade?: boolean };
    const status = enqueueExamAiEvaluation(exam.id, Boolean(forceRegrade));
    logActivity(
      db,
      req.currentUser!,
      forceRegrade ? 'REGRADE_AI_EXAM' : 'GRADE_AI_EXAM',
      'exam',
      exam.id,
      `Menjalankan antrean koreksi AI untuk ${exam.title} (${status.total} jawaban)`
    );
    saveDb(db);
    res.json({ job: status });
  });

  app.get('/api/exams/:id/evaluate-status', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    res.json({ job: getJobStatus(req.params.id) });
  });

  app.post('/api/answers/:answerId/evaluate-ai', requireAuth, requireRole('teacher', 'admin'), async (req: AuthedRequest, res) => {
    try {
      const db = getDb();
      const ans = db.studentAnswers.find((a) => a.id === req.params.answerId);
      if (!ans) {
        res.status(404).json({ error: 'Jawaban tidak ditemukan.' });
        return;
      }
      const attempt = db.examAttempts.find((at) => at.id === ans.attemptId);
      const exam = attempt ? db.exams.find((e) => e.id === attempt.examId) : undefined;
      if (!exam) {
        res.status(404).json({ error: 'Ujian untuk jawaban ini tidak ditemukan.' });
        return;
      }
      if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
        res.status(403).json({ error: 'Akses ditolak untuk ujian guru lain.' });
        return;
      }
      const { forceRegrade } = (req.body ?? {}) as { forceRegrade?: boolean };
      const evaluation = await evaluateSingleAnswer(req.params.answerId, {
        forceRegrade: forceRegrade !== false,
      });
      res.json({ evaluation });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menjalankan koreksi AI.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/exams/:id/reviews', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak untuk ujian guru lain.' });
      return;
    }

    const questions = db.questions
      .filter((q) => q.examId === exam.id)
      .sort((a, b) => a.number - b.number)
      .map((q) => ({
        ...q,
        answerKey: db.answerKeys.find((k) => k.questionId === q.id) ?? null,
        rubric: db.gradingRubrics.find((r) => r.questionId === q.id) ?? null,
      }));

    const attempts = db.examAttempts
      .filter((a) => a.examId === exam.id && a.status !== 'in_progress')
      .map((att) => {
        const stu = db.users.find((u) => u.id === att.studentId);
        const result = db.examResults.find((r) => r.attemptId === att.id) ?? null;
        const answers = questions.map((q) => {
          const ans = db.studentAnswers.find(
            (a) => a.attemptId === att.id && a.questionId === q.id
          );
          const aiEvaluation = ans
            ? db.aiEvaluations.find((e) => e.studentAnswerId === ans.id) ?? null
            : null;
          const teacherReview = ans
            ? db.teacherReviews.find((r) => r.studentAnswerId === ans.id) ?? null
            : null;
          return {
            question: q,
            answer: ans ?? null,
            aiEvaluation,
            teacherReview,
          };
        });
        return {
          attempt: att,
          student: stu ? toPublicUser(db, stu) : null,
          result,
          items: answers,
        };
      });

    res.json({ exam, questions, attempts, job: getJobStatus(exam.id) });
  });

  app.post('/api/answers/:answerId/verify', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const ans = db.studentAnswers.find((a) => a.id === req.params.answerId);
    if (!ans) {
      res.status(404).json({ error: 'Jawaban tidak ditemukan.' });
      return;
    }
    const attempt = db.examAttempts.find((at) => at.id === ans.attemptId);
    const question = db.questions.find((q) => q.id === ans.questionId);
    if (!attempt || !question) {
      res.status(404).json({ error: 'Referensi soal/percobaan tidak ditemukan.' });
      return;
    }
    const exam = db.exams.find((e) => e.id === attempt.examId);
    if (exam && req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak untuk ujian guru lain.' });
      return;
    }

    const { finalScore, teacherNotes } = req.body as {
      finalScore?: number;
      teacherNotes?: string;
    };
    const numericScore = Number(finalScore);
    if (Number.isNaN(numericScore) || numericScore < 0 || numericScore > question.weight) {
      res.status(400).json({ error: `Nilai akhir harus berada di antara 0 dan ${question.weight}.` });
      return;
    }

    const aiEval = db.aiEvaluations.find((e) => e.studentAnswerId === ans.id);
    const initialAiScore = aiEval?.aiScore ?? 0;
    const isAdjusted = Math.abs(numericScore - initialAiScore) > 0.01;
    const nowIso = new Date().toISOString();

    let review = db.teacherReviews.find((r) => r.studentAnswerId === ans.id);
    if (review) {
      review.finalScore = Number(numericScore.toFixed(1));
      review.teacherNotes = teacherNotes?.trim() || '';
      review.status = isAdjusted ? 'adjusted' : 'approved';
      review.teacherId = req.currentUser!.id;
      review.reviewedAt = nowIso;
    } else {
      review = {
        id: newId('rev'),
        studentAnswerId: ans.id,
        aiEvaluationId: aiEval?.id ?? null,
        teacherId: req.currentUser!.id,
        initialAiScore,
        finalScore: Number(numericScore.toFixed(1)),
        teacherNotes: teacherNotes?.trim() || '',
        status: isAdjusted ? 'adjusted' : 'approved',
        reviewedAt: nowIso,
      };
      db.teacherReviews.push(review);
    }

    ans.correctionStatus = 'sudah_diverifikasi_guru';
    const allAttemptAns = db.studentAnswers.filter((a) => a.attemptId === attempt.id);
    if (allAttemptAns.every((a) => a.correctionStatus === 'sudah_diverifikasi_guru' || a.correctionStatus === 'nilai_dipublikasikan')) {
      attempt.status = 'verified';
    }

    logActivity(
      db,
      req.currentUser!,
      'VERIFY_SCORE',
      'studentAnswer',
      ans.id,
      `Verifikasi nilai soal #${question.number}: AI=${initialAiScore} -> Guru=${review.finalScore}`
    );
    saveDb(db);
    recalculateAttemptResult(attempt.id);
    res.json({ review });
  });

  app.post('/api/exams/:id/publish-results', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak untuk ujian guru lain.' });
      return;
    }

    const nowIso = new Date().toISOString();
    exam.status = 'results_published';

    const attempts = db.examAttempts.filter((a) => a.examId === exam.id && a.status !== 'in_progress');
    for (const att of attempts) {
      recalculateAttemptResult(att.id);
      att.status = 'published';
      const answers = db.studentAnswers.filter((a) => a.attemptId === att.id);
      for (const ans of answers) {
        ans.correctionStatus = 'nilai_dipublikasikan';
      }
      const resRow = db.examResults.find((r) => r.attemptId === att.id);
      if (resRow) {
        resRow.isPublished = true;
        resRow.publishedAt = nowIso;
      }
    }

    logActivity(db, req.currentUser!, 'PUBLISH_RESULTS', 'exam', exam.id, `Mempublikasikan nilai akhir ${exam.title}`);
    saveDb(db);
    res.json({ ok: true, exam });
  });

  app.get('/api/exams/:id/report', requireAuth, requireRole('teacher', 'admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const exam = db.exams.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Ujian tidak ditemukan.' });
      return;
    }
    if (req.currentUser!.roleName === 'teacher' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Akses ditolak untuk ujian guru lain.' });
      return;
    }
    const subject = db.subjects.find((s) => s.id === exam.subjectId);
    const cls = db.classes.find((c) => c.id === exam.classId);
    const dept = db.departments.find((d) => d.id === exam.departmentId);
    const ay = db.academicYears.find((a) => a.id === exam.academicYearId);
    const teacher = db.users.find((u) => u.id === exam.teacherId);
    const questions = db.questions.filter((q) => q.examId === exam.id).sort((a, b) => a.number - b.number);
    const attempts = db.examAttempts.filter((a) => a.examId === exam.id && a.status !== 'in_progress');

    const highCutoff = Math.max(85, exam.kkm);
    const partialCutoff = Math.max(0, exam.kkm - 15);
    type ComprehensionKey = 'sangat_paham' | 'paham' | 'cukup_paham' | 'perlu_bimbingan';

    const classifyComprehension = (pct: number): { key: ComprehensionKey; label: string } => {
      if (pct >= highCutoff) return { key: 'sangat_paham', label: 'Sangat Paham' };
      if (pct >= exam.kkm) return { key: 'paham', label: 'Paham' };
      if (pct >= partialCutoff) return { key: 'cukup_paham', label: 'Cukup Paham' };
      return { key: 'perlu_bimbingan', label: 'Perlu Bimbingan' };
    };

    const normalizeTargetDifficulty = (raw: string): 'mudah' | 'sedang' | 'sulit' => {
      const lower = (raw || '').toLowerCase();
      if (lower.includes('mudah')) return 'mudah';
      if (lower.includes('sulit') || lower.includes('sukar') || lower.includes('hots')) return 'sulit';
      return 'sedang';
    };

    const difficultyRank: Record<'mudah' | 'sedang' | 'sulit', number> = {
      mudah: 1,
      sedang: 2,
      sulit: 3,
    };

    const studentRows = attempts.map((att) => {
      recalculateAttemptResult(att.id);
      const stu = db.users.find((u) => u.id === att.studentId);
      const resRow = db.examResults.find((r) => r.attemptId === att.id);
      const substanceValues: number[] = [];

      const perQuestion = questions.map((q) => {
        const ans = db.studentAnswers.find((a) => a.attemptId === att.id && a.questionId === q.id);
        const ev = ans ? db.aiEvaluations.find((e) => e.studentAnswerId === ans.id) : undefined;
        const rev = ans ? db.teacherReviews.find((r) => r.studentAnswerId === ans.id) : undefined;
        const finalScore = rev ? rev.finalScore : ev?.aiScore ?? 0;
        const pct = q.weight > 0 ? Number(((finalScore / q.weight) * 100).toFixed(1)) : 0;
        const isBlank = !ans || ans.answerText.trim().length === 0;
        if (ev && !isBlank) {
          substanceValues.push(ev.substanceMatchPercent);
        }
        return {
          questionId: q.id,
          questionNumber: q.number,
          maxScore: q.weight,
          aiScore: ev?.aiScore ?? 0,
          finalScore,
          percent: pct,
          isBlank,
          substanceMatchPercent: ev ? ev.substanceMatchPercent : null,
          needsManualReview: Boolean(ev?.needsManualReview),
        };
      });

      const pctScore = resRow?.percentageScore ?? 0;
      const tier = classifyComprehension(pctScore);
      const weakest = perQuestion.length
        ? [...perQuestion].sort((a, b) => a.percent - b.percent)[0]
        : null;
      const weakestQ = weakest ? questions.find((q) => q.id === weakest.questionId) : null;
      const avgSubstancePercent = substanceValues.length
        ? Number((substanceValues.reduce((a, b) => a + b, 0) / substanceValues.length).toFixed(1))
        : null;

      return {
        studentId: stu?.id ?? att.studentId,
        studentName: stu?.name ?? 'Siswa',
        nisNip: stu?.nisNip ?? '-',
        totalAiScore: resRow?.totalAiScore ?? 0,
        totalFinalScore: resRow?.totalFinalScore ?? 0,
        maxPossibleScore: resRow?.maxPossibleScore ?? 100,
        percentageScore: pctScore,
        passedKkm: resRow?.passedKkm ?? false,
        submittedAt: att.submittedAt,
        comprehensionLevel: tier.key,
        comprehensionLabel: tier.label,
        avgSubstancePercent,
        weakestQuestionNumber: weakest ? weakest.questionNumber : null,
        weakestQuestionPercent: weakest ? weakest.percent : null,
        weakestIndicator: weakestQ?.competencyIndicator || '',
        perQuestion,
      };
    });

    const scores = studentRows.map((r) => r.percentageScore);
    const averageScore = scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)) : 0;
    const highestScore = scores.length ? Math.max(...scores) : 0;
    const lowestScore = scores.length ? Math.min(...scores) : 0;
    const passCount = studentRows.filter((r) => r.passedKkm).length;
    const passRate = studentRows.length ? Number(((passCount / studentRows.length) * 100).toFixed(1)) : 0;

    // Comprehension distribution across class
    const comprehensionCounts: Record<ComprehensionKey, number> = {
      sangat_paham: 0,
      paham: 0,
      cukup_paham: 0,
      perlu_bimbingan: 0,
    };
    for (const r of studentRows) {
      comprehensionCounts[r.comprehensionLevel] += 1;
    }

    const totalParticipants = studentRows.length;
    const comprehensionDistribution = [
      {
        key: 'sangat_paham' as const,
        label: 'Sangat Paham',
        rangeLabel: `≥ ${highCutoff}%`,
        count: comprehensionCounts.sangat_paham,
        percent: totalParticipants ? Number(((comprehensionCounts.sangat_paham / totalParticipants) * 100).toFixed(1)) : 0,
      },
      {
        key: 'paham' as const,
        label: 'Paham',
        rangeLabel: exam.kkm < highCutoff ? `${exam.kkm}–${highCutoff - 1}%` : `${exam.kkm}%`,
        count: comprehensionCounts.paham,
        percent: totalParticipants ? Number(((comprehensionCounts.paham / totalParticipants) * 100).toFixed(1)) : 0,
      },
      {
        key: 'cukup_paham' as const,
        label: 'Cukup Paham',
        rangeLabel: `${partialCutoff}–${Math.max(partialCutoff, exam.kkm - 1)}%`,
        count: comprehensionCounts.cukup_paham,
        percent: totalParticipants ? Number(((comprehensionCounts.cukup_paham / totalParticipants) * 100).toFixed(1)) : 0,
      },
      {
        key: 'perlu_bimbingan' as const,
        label: 'Perlu Bimbingan',
        rangeLabel: `< ${partialCutoff}%`,
        count: comprehensionCounts.perlu_bimbingan,
        percent: totalParticipants ? Number(((comprehensionCounts.perlu_bimbingan / totalParticipants) * 100).toFixed(1)) : 0,
      },
    ];

    // Sort students once for upper/lower 27% discrimination index (D)
    const sortedByTotal = [...studentRows].sort((a, b) => b.percentageScore - a.percentageScore);
    const canComputeDiscrimination = totalParticipants >= 4;
    const groupSize = canComputeDiscrimination ? Math.max(1, Math.round(totalParticipants * 0.27)) : 0;
    const upperGroup = canComputeDiscrimination ? sortedByTotal.slice(0, groupSize) : [];
    const lowerGroup = canComputeDiscrimination ? sortedByTotal.slice(-groupSize) : [];

    const missingOverallBuckets: Array<{
      questionNumber: number;
      concept: string;
      count: number;
    }> = [];

    const questionAnalysis = questions.map((q) => {
      const qEntries = studentRows.map((r) => r.perQuestion.find((pq) => pq.questionId === q.id));
      const qScoresPct = qEntries.map((found) => (found ? found.percent : 0));
      const avgPct = qScoresPct.length ? Number((qScoresPct.reduce((a, b) => a + b, 0) / qScoresPct.length).toFixed(1)) : 0;
      const belowKkmCount = qScoresPct.filter((s) => s < exam.kkm).length;
      const emptyCount = qEntries.filter((found) => !found || found.isBlank).length;
      const difficultyIndex = qScoresPct.length ? Number((avgPct / 100).toFixed(2)) : 0;

      // Standard deviation of percentage scores on this item
      const variance = qScoresPct.length
        ? qScoresPct.reduce((acc, s) => acc + Math.pow(s - avgPct, 2), 0) / qScoresPct.length
        : 0;
      const stdDevPercent = Number(Math.sqrt(variance).toFixed(1));

      // Empirical difficulty classification (classic index P)
      let empiricalDifficulty: 'mudah' | 'sedang' | 'sulit' | 'belum_ada_data' = 'belum_ada_data';
      let empiricalDifficultyLabel = 'Belum Ada Data';
      if (qScoresPct.length > 0) {
        if (difficultyIndex >= 0.71) {
          empiricalDifficulty = 'mudah';
          empiricalDifficultyLabel = 'Mudah';
        } else if (difficultyIndex >= 0.31) {
          empiricalDifficulty = 'sedang';
          empiricalDifficultyLabel = 'Sedang';
        } else {
          empiricalDifficulty = 'sulit';
          empiricalDifficultyLabel = 'Sulit';
        }
      }

      // Target vs empirical alignment
      const targetNorm = normalizeTargetDifficulty(q.difficulty);
      let difficultyAlignment: 'sesuai' | 'lebih_sulit' | 'lebih_mudah' | 'belum_ada_data' = 'belum_ada_data';
      if (empiricalDifficulty !== 'belum_ada_data') {
        const diffDelta = difficultyRank[empiricalDifficulty] - difficultyRank[targetNorm];
        if (diffDelta === 0) difficultyAlignment = 'sesuai';
        else if (diffDelta > 0) difficultyAlignment = 'lebih_sulit';
        else difficultyAlignment = 'lebih_mudah';
      }

      // Discrimination Index D (upper 27% vs lower 27%)
      let discriminationIndex: number | null = null;
      let discriminationLabel = 'Min. 4 siswa';
      if (canComputeDiscrimination && q.weight > 0) {
        const upperMean =
          upperGroup.reduce((sum, r) => {
            const pq = r.perQuestion.find((item) => item.questionId === q.id);
            return sum + (pq ? pq.finalScore / q.weight : 0);
          }, 0) / upperGroup.length;
        const lowerMean =
          lowerGroup.reduce((sum, r) => {
            const pq = r.perQuestion.find((item) => item.questionId === q.id);
            return sum + (pq ? pq.finalScore / q.weight : 0);
          }, 0) / lowerGroup.length;
        discriminationIndex = Number(Math.max(-1, Math.min(1, upperMean - lowerMean)).toFixed(2));
        if (discriminationIndex >= 0.4) discriminationLabel = 'Sangat Baik';
        else if (discriminationIndex >= 0.3) discriminationLabel = 'Baik';
        else if (discriminationIndex >= 0.2) discriminationLabel = 'Cukup';
        else discriminationLabel = 'Perlu Revisi';
      }

      // Per-question comprehension counts
      const qMasteryCounts: Record<ComprehensionKey, number> = {
        sangat_paham: 0,
        paham: 0,
        cukup_paham: 0,
        perlu_bimbingan: 0,
      };
      for (const pctVal of qScoresPct) {
        qMasteryCounts[classifyComprehension(pctVal).key] += 1;
      }

      // Aggregate most-missed concepts from AI evaluations on this question
      const conceptCounter = new Map<string, { label: string; count: number }>();
      for (const att of attempts) {
        const ans = db.studentAnswers.find((a) => a.attemptId === att.id && a.questionId === q.id);
        if (!ans) continue;
        const ev = db.aiEvaluations.find((e) => e.studentAnswerId === ans.id);
        if (!ev || !Array.isArray(ev.missingParts)) continue;
        for (const rawPart of ev.missingParts) {
          const clean = String(rawPart || '').trim();
          if (clean.length < 4) continue;
          const key = clean.toLowerCase();
          const prev = conceptCounter.get(key);
          if (prev) prev.count += 1;
          else conceptCounter.set(key, { label: clean, count: 1 });
        }
      }
      const topMissingConcepts = Array.from(conceptCounter.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 3);
      for (const mc of topMissingConcepts) {
        missingOverallBuckets.push({
          questionNumber: q.number,
          concept: mc.label,
          count: mc.count,
        });
      }

      return {
        questionId: q.id,
        number: q.number,
        prompt: q.prompt,
        competencyIndicator: q.competencyIndicator,
        weight: q.weight,
        difficulty: q.difficulty,
        targetDifficultyNormalized: targetNorm,
        averagePercent: avgPct,
        difficultyIndex,
        empiricalDifficulty,
        empiricalDifficultyLabel,
        difficultyAlignment,
        discriminationIndex,
        discriminationLabel,
        stdDevPercent,
        emptyCount,
        belowKkmCount,
        needsRemedial: avgPct < exam.kkm,
        comprehensionCounts: qMasteryCounts,
        topMissingConcepts,
      };
    });

    const remedialTopics = questionAnalysis
      .filter((qa) => qa.needsRemedial)
      .map((qa) => ({
        questionNumber: qa.number,
        competencyIndicator: qa.competencyIndicator,
        averagePercent: qa.averagePercent,
      }));

    const questionsWithData = questionAnalysis.filter((qa) => qa.empiricalDifficulty !== 'belum_ada_data');
    const hardest = questionsWithData.length
      ? [...questionsWithData].sort((a, b) => a.difficultyIndex - b.difficultyIndex)[0]
      : null;
    const easiest = questionsWithData.length
      ? [...questionsWithData].sort((a, b) => b.difficultyIndex - a.difficultyIndex)[0]
      : null;
    const misalignedCount = questionsWithData.filter((qa) => qa.difficultyAlignment !== 'sesuai').length;
    const weakRevisionCount = questionAnalysis.filter(
      (qa) => qa.discriminationIndex !== null && qa.discriminationIndex < 0.2
    ).length;
    const empiricalCounts = {
      mudah: questionsWithData.filter((qa) => qa.empiricalDifficulty === 'mudah').length,
      sedang: questionsWithData.filter((qa) => qa.empiricalDifficulty === 'sedang').length,
      sulit: questionsWithData.filter((qa) => qa.empiricalDifficulty === 'sulit').length,
    };
    const classComprehensionRate = totalParticipants
      ? Number(
          (
            ((comprehensionCounts.sangat_paham + comprehensionCounts.paham) / totalParticipants) *
            100
          ).toFixed(1)
        )
      : 0;
    const topMissingOverall = missingOverallBuckets
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    res.json({
      exam: {
        ...exam,
        subjectName: subject?.name ?? '-',
        className: cls?.name ?? '-',
        departmentName: dept?.name ?? '-',
        academicYearLabel: ay ? `${ay.yearLabel} (${ay.semester})` : '-',
        teacherName: teacher?.name ?? '-',
      },
      summary: {
        participantCount: studentRows.length,
        averageScore,
        highestScore,
        lowestScore,
        passCount,
        passRate,
      },
      comprehensionDistribution,
      analysisInsights: {
        classComprehensionRate,
        highCutoff,
        partialCutoff,
        hardestQuestionNumber: hardest ? hardest.number : null,
        hardestQuestionPercent: hardest ? hardest.averagePercent : null,
        easiestQuestionNumber: easiest ? easiest.number : null,
        easiestQuestionPercent: easiest ? easiest.averagePercent : null,
        misalignedCount,
        weakRevisionCount,
        empiricalCounts,
        canComputeDiscrimination,
        topMissingOverall,
      },
      studentRows,
      questionAnalysis,
      remedialTopics,
    });
  });

  const localDistPath = path.resolve(APP_ROOT, 'dist');
  const cwdDistPath = path.resolve(process.cwd(), 'dist');
  const distPath = fs.existsSync(path.join(localDistPath, 'index.html'))
    ? localDistPath
    : cwdDistPath;
  const hasDistBuild = fs.existsSync(path.join(distPath, 'index.html'));
  const entryName = path.basename(process.argv[1] || '');
  const isBundledServer = entryName === 'server.js';
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    isBundledServer ||
    (process.env.npm_lifecycle_event === 'start' && hasDistBuild) ||
    (process.env.npm_lifecycle_event === 'start:hpanel' && hasDistBuild);

  const httpServer = http.createServer(app);

  // Vite middleware in dev / static files in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!hasDistBuild) {
      throw new Error(
        `Folder build frontend tidak ditemukan di ${distPath}. Jalankan "npm run build" terlebih dahulu.`
      );
    }

    // Ensure PWA manifest & service worker are never served stale or with wrong MIME type
    app.get('/manifest.webmanifest', (_req, res) => {
      const manifestFile = path.join(distPath, 'manifest.webmanifest');
      if (!fs.existsSync(manifestFile)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(manifestFile);
    });

    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), { maxAge: '7d', immutable: true })
    );

    app.use(
      express.static(distPath, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            /^workbox-.*\.js$/i.test(base)
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (base === 'index.html' || base.endsWith('.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Safe JSON error handler for malformed payloads, oversized uploads, or unexpected API errors
  app.use(
    (
      err: { type?: string; status?: number; message?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({ error: 'Ukuran data terlalu besar (maks. 8 MB).' });
        return;
      }
      if (err?.type === 'entity.parse.failed' || err?.status === 400) {
        res.status(400).json({ error: 'Format data JSON tidak valid.' });
        return;
      }
      console.error('Unhandled server error:', err?.message || err);
      if (req.path.startsWith('/api/')) {
        res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
        return;
      }
      res.status(500).send('Terjadi kesalahan pada server.');
    }
  );

  // Background exam auto-open / auto-close schedule checker (every 20s)
  const scheduleTimer = setInterval(() => {
    try {
      syncExamSchedules();
    } catch (err) {
      console.error('Schedule sync error:', err instanceof Error ? err.message : err);
    }
  }, 20_000);
  scheduleTimer.unref();

  const onListening = () => {
    const label = typeof PORT === 'number' ? `http://localhost:${PORT}` : `socket ${PORT}`;
    console.log(`Server EvaluaAI berjalan di ${label} (${isProduction ? 'production' : 'development'})`);
  };
  if (typeof PORT === 'number') {
    httpServer.listen(PORT, '0.0.0.0', onListening);
  } else {
    httpServer.listen(PORT, onListening);
  }

  const shutdown = (signal: string) => {
    console.log(`Menerima ${signal}, menutup server dengan aman...`);
    clearInterval(scheduleTimer);
    httpServer.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(0);
    }, 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Gagal memulai server:', err);
  closeDb();
  process.exit(1);
});
