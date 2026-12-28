import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  ImagePlus,
  KeyRound,
  Layers,
  MapPin,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.ts';
import { ChartCanvas } from './ChartCanvas.tsx';
import { TeacherWorkspace } from './TeacherWorkspace.tsx';
import type { ConfirmDialogState } from './ToastAndModal.tsx';
import type {
  AcademicYear,
  ActivityLog,
  AiSettings,
  AiUsageLog,
  Department,
  ExamStatus,
  ExamType,
  PublicUser,
  RoleName,
  SchoolClass,
  SchoolProfile,
  Subject,
} from '../../shared/types.ts';

interface AdminOverviewData {
  stats: {
    totalStudents: number;
    totalTeachers: number;
    totalExams: number;
    totalSubjects: number;
    totalAiEvaluations: number;
    totalTokens: number;
    totalCostUsd: number;
    requestsToday: number;
  };
  aiSettings: AiSettings;
  schoolProfile?: SchoolProfile;
  aiUsageLogs: AiUsageLog[];
  activityLogs: ActivityLog[];
  users: PublicUser[];
}

interface MastersData {
  departments: Department[];
  classes: SchoolClass[];
  subjects: Subject[];
  academicYears: AcademicYear[];
}

interface AdminExamItem {
  id: string;
  title: string;
  examType: ExamType;
  subjectId: string;
  classId: string;
  departmentId: string;
  academicYearId: string;
  teacherId: string;
  subjectName: string;
  className: string;
  departmentName: string;
  teacherName: string;
  durationMinutes: number;
  questionCount: number;
  tokenCode: string;
  useToken: boolean;
  kkm: number;
  status: ExamStatus;
  participantCount: number;
  submittedCount: number;
  ungradedCount: number;
  pendingVerifyCount: number;
}

interface ParsedUserImportRow {
  rowNumber: number;
  name: string;
  email: string;
  nisNip: string;
  roleName: 'teacher' | 'student' | '';
  departmentCode: string;
  departmentName: string;
  className: string;
  password: string;
  error: string | null;
}

const SCHEMA_TABLES = [
  { name: 'users', desc: 'Akun pengguna & hash' },
  { name: 'roles', desc: 'Hak akses RBAC' },
  { name: 'departments', desc: 'Jurusan keahlian' },
  { name: 'classes', desc: 'Rombongan belajar' },
  { name: 'subjects', desc: 'Mata pelajaran' },
  { name: 'academic_years', desc: 'Tahun & semester' },
  { name: 'exams', desc: 'Jadwal, token & KKM' },
  { name: 'questions', desc: 'Soal & gambar' },
  { name: 'answer_keys', desc: 'Kunci & sinonim' },
  { name: 'grading_rubrics', desc: 'Rubrik penilaian' },
  { name: 'rubric_criteria', desc: 'Bobot kriteria' },
  { name: 'exam_attempts', desc: 'Sesi & integritas' },
  { name: 'student_answers', desc: 'Jawaban siswa' },
  { name: 'ai_evaluations', desc: 'Skor & alasan AI' },
  { name: 'teacher_reviews', desc: 'Verifikasi guru' },
  { name: 'exam_results', desc: 'Rekap akhir KKM' },
  { name: 'ai_usage_logs', desc: 'Log token & biaya' },
  { name: 'activity_logs', desc: 'Audit sistem' },
  { name: 'school_profile', desc: 'Identitas & media' },
];

const DEFAULT_LANDING_HERO = '/src/assets/images/school_exam_hero_1796698730484.jpg';

export function AdminDashboard({
  activeTab,
  darkMode,
  onNotify,
  onAskConfirm,
  onSchoolProfileUpdated,
  onForceLogout,
}: {
  activeTab: string;
  darkMode: boolean;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onAskConfirm: (cfg: ConfirmDialogState) => void;
  onSchoolProfileUpdated?: (profile: SchoolProfile) => void;
  onForceLogout?: () => void;
}) {
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [masters, setMasters] = useState<MastersData | null>(null);
  const [examsList, setExamsList] = useState<AdminExamItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | RoleName>('all');
  const [userPage, setUserPage] = useState(1);

  const [showUserModal, setShowUserModal] = useState(false);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    nisNip: '',
    password: '',
    roleName: 'student' as RoleName,
    departmentId: '',
    classId: '',
  });

  // Bulk user import state
  const [showUserImportModal, setShowUserImportModal] = useState(false);
  const [userImportRows, setUserImportRows] = useState<ParsedUserImportRow[]>([]);
  const [userImportFileName, setUserImportFileName] = useState('');
  const [defaultUserPassword, setDefaultUserPassword] = useState('Sekolah2026');
  const [createMissingMasters, setCreateMissingMasters] = useState(true);
  const [importingUsers, setImportingUsers] = useState(false);

  // Admin Exam management state
  const [examSubView, setExamSubView] = useState<'list' | 'materials' | 'builder' | 'verify' | 'reports'>('list');
  const [managedExamId, setManagedExamId] = useState('');
  const [examSearch, setExamSearch] = useState('');
  const [examStatusFilter, setExamStatusFilter] = useState<'all' | ExamStatus>('all');
  const [showAdminExamModal, setShowAdminExamModal] = useState(false);
  const [editingAdminExamId, setEditingAdminExamId] = useState<string | null>(null);
  const [adminExamForm, setAdminExamForm] = useState({
    title: '',
    examType: 'Sumatif' as ExamType,
    subjectId: '',
    classId: '',
    departmentId: '',
    academicYearId: '',
    teacherId: '',
    durationMinutes: 60,
    tokenCode: 'UJIAN26',
    useToken: true,
    kkm: 75,
    status: 'ongoing' as ExamStatus,
  });

  // Wipe all data modal state
  const [showWipeModal, setShowWipeModal] = useState(false);
  const [wipeConfirmText, setWipeConfirmText] = useState('');
  const [wipePassword, setWipePassword] = useState('');
  const [wipeMode, setWipeMode] = useState<'keep_admin' | 'factory_reset'>('keep_admin');
  const [wiping, setWiping] = useState(false);

  // Reset admin account modal state
  const [showResetAdminModal, setShowResetAdminModal] = useState(false);
  const [resetAdminConfirmText, setResetAdminConfirmText] = useState('');
  const [resetAdminPassword, setResetAdminPassword] = useState('');
  const [resettingAdmin, setResettingAdmin] = useState(false);

  // Per-account password change & reset modal state
  const [passwordTargetUser, setPasswordTargetUser] = useState<PublicUser | null>(null);
  const [changeNewPassword, setChangeNewPassword] = useState('');
  const [changeConfirmPassword, setChangeConfirmPassword] = useState('');
  const [showChangePwdText, setShowChangePwdText] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [resetTargetUser, setResetTargetUser] = useState<PublicUser | null>(null);
  const [resetUserNewPassword, setResetUserNewPassword] = useState('');
  const [resetUserUseServerDefault, setResetUserUseServerDefault] = useState(false);
  const [resetUserClearAttempts, setResetUserClearAttempts] = useState(false);
  const [showResetPwdText, setShowResetPwdText] = useState(false);
  const [resettingUser, setResettingUser] = useState(false);
  const [resetResultSummary, setResetResultSummary] = useState<{
    userName: string;
    identifier: string;
    newPassword?: string;
    usedEnvDefault?: boolean;
    clearedAttemptsCount: number;
  } | null>(null);

  // Multi-select state for single & bulk deletion across Admin data
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedExamIds, setSelectedExamIds] = useState<string[]>([]);
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [selectedYearIds, setSelectedYearIds] = useState<string[]>([]);
  const [selectedActivityLogIds, setSelectedActivityLogIds] = useState<string[]>([]);
  const [selectedAiLogIds, setSelectedAiLogIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [deptForm, setDeptForm] = useState({ code: '', name: '', headName: '' });
  const [classForm, setClassForm] = useState({ name: '', gradeLevel: 'XI', departmentId: '' });
  const [subjectForm, setSubjectForm] = useState({ code: '', name: '', departmentId: '' });
  const [ayForm, setAyForm] = useState({
    yearLabel: '2026/2027',
    semester: 'Genap' as 'Ganjil' | 'Genap',
    isActive: false,
  });

  const [aiForm, setAiForm] = useState<AiSettings>({
    activeModel: 'gemini-4-hydrogen',
    dailyRequestLimit: 500,
    rateLimitPerMinute: 30,
    autoGradeOnSubmit: false,
    enablePromptInjectionGuard: true,
  });

  const [schoolForm, setSchoolForm] = useState<SchoolProfile>({
    schoolName: 'EvaluaAI',
    schoolTagline: 'SMK & SMA · Evaluasi Esai AI',
    schoolAddress: 'Jl. Pendidikan No. 1, Indonesia',
    logoUrl: null,
    landingImageUrl: DEFAULT_LANDING_HERO,
  });
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'landing' | null>(null);
  const [savingSchool, setSavingSchool] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, ms, ex] = await Promise.all([
        apiRequest<AdminOverviewData>('/api/admin/overview'),
        apiRequest<MastersData>('/api/masters'),
        apiRequest<{ exams: AdminExamItem[] }>('/api/exams'),
      ]);
      setOverview(ov);
      setMasters(ms);
      setExamsList(ex.exams);
      setAiForm(ov.aiSettings);
      if (ov.schoolProfile) {
        setSchoolForm(ov.schoolProfile);
      }
      if (ms.departments[0]) {
        setClassForm((prev) => ({ ...prev, departmentId: prev.departmentId || ms.departments[0].id }));
        setSubjectForm((prev) => ({ ...prev, departmentId: prev.departmentId || ms.departments[0].id }));
      }
      const userIdSet = new Set(ov.users.map((u) => u.id));
      const examIdSet = new Set(ex.exams.map((item) => item.id));
      const deptIdSet = new Set(ms.departments.map((d) => d.id));
      const classIdSet = new Set(ms.classes.map((c) => c.id));
      const subjectIdSet = new Set(ms.subjects.map((s) => s.id));
      const yearIdSet = new Set(ms.academicYears.map((y) => y.id));
      const actIdSet = new Set(ov.activityLogs.map((l) => l.id));
      const aiIdSet = new Set(ov.aiUsageLogs.map((l) => l.id));
      setSelectedUserIds((prev) => prev.filter((id) => userIdSet.has(id)));
      setSelectedExamIds((prev) => prev.filter((id) => examIdSet.has(id)));
      setSelectedDeptIds((prev) => prev.filter((id) => deptIdSet.has(id)));
      setSelectedClassIds((prev) => prev.filter((id) => classIdSet.has(id)));
      setSelectedSubjectIds((prev) => prev.filter((id) => subjectIdSet.has(id)));
      setSelectedYearIds((prev) => prev.filter((id) => yearIdSet.has(id)));
      setSelectedActivityLogIds((prev) => prev.filter((id) => actIdSet.has(id)));
      setSelectedAiLogIds((prev) => prev.filter((id) => aiIdSet.has(id)));
    } catch (err) {
      onNotify('error', 'Gagal memuat data admin', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    return overview.users.filter((u) => {
      const matchesRole = roleFilter === 'all' || u.roleName === roleFilter;
      const q = userSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.nisNip.toLowerCase().includes(q);
      return matchesRole && matchesSearch;
    });
  }, [overview, userSearch, roleFilter]);

  const pageSize = 8;
  const totalUserPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const paginatedUsers = filteredUsers.slice((userPage - 1) * pageSize, userPage * pageSize);

  const filteredExams = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return examsList.filter((ex) => {
      const matchStatus = examStatusFilter === 'all' || ex.status === examStatusFilter;
      const matchSearch =
        !q ||
        ex.title.toLowerCase().includes(q) ||
        ex.subjectName.toLowerCase().includes(q) ||
        ex.className.toLowerCase().includes(q) ||
        ex.teacherName.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [examsList, examSearch, examStatusFilter]);

  const toggleId = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    id: string
  ) => {
    setter((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleVisibleIds = (
    current: string[],
    visibleIds: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => current.includes(id));
    if (allSelected) {
      const removeSet = new Set(visibleIds);
      setter((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setter((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(userForm),
      });
      onNotify('success', 'Akun dibuat', userForm.name);
      setShowUserModal(false);
      setUserForm({
        name: '',
        email: '',
        nisNip: '',
        password: '',
        roleName: 'student',
        departmentId: '',
        classId: '',
      });
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menambah pengguna', err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleActive = async (user: PublicUser) => {
    try {
      await apiRequest(`/api/admin/users/${user.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !user.isActive }),
      });
      onNotify('success', !user.isActive ? 'Diaktifkan' : 'Dinonaktifkan', user.name);
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal mengubah status', err instanceof Error ? err.message : undefined);
    }
  };

  const generateTempPassword = (length = 10): string => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    const bytes = new Uint32Array(length);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  };

  const handleCopyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onNotify('success', `${label} disalin`);
    } catch {
      onNotify('info', 'Salin manual', 'Browser membatasi akses papan klip.');
    }
  };

  const openChangePasswordModal = (user: PublicUser) => {
    setPasswordTargetUser(user);
    setChangeNewPassword('');
    setChangeConfirmPassword('');
    setShowChangePwdText(false);
  };

  const handleChangeUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordTargetUser) return;
    if (changeNewPassword.trim().length < 6) {
      onNotify('error', 'Kata sandi minimal 6 karakter');
      return;
    }
    if (changeNewPassword.trim() !== changeConfirmPassword.trim()) {
      onNotify('error', 'Konfirmasi kata sandi tidak cocok');
      return;
    }
    setSavingPassword(true);
    try {
      await apiRequest(`/api/admin/users/${passwordTargetUser.id}/password`, {
        method: 'POST',
        body: JSON.stringify({
          newPassword: changeNewPassword.trim(),
          confirmPassword: changeConfirmPassword.trim(),
        }),
      });
      onNotify('success', 'Kata sandi diperbarui', passwordTargetUser.name);
      setPasswordTargetUser(null);
      setChangeNewPassword('');
      setChangeConfirmPassword('');
    } catch (err) {
      onNotify('error', 'Gagal mengganti kata sandi', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingPassword(false);
    }
  };

  const openResetUserModal = (user: PublicUser) => {
    setResetTargetUser(user);
    setResetResultSummary(null);
    setResetUserNewPassword(user.roleName === 'admin' ? '' : generateTempPassword(10));
    setResetUserUseServerDefault(user.roleName === 'admin');
    setResetUserClearAttempts(false);
    setShowResetPwdText(true);
  };

  const handleResetTargetUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser) return;
    const isAdminTarget = resetTargetUser.roleName === 'admin';
    const trimmed = resetUserNewPassword.trim();
    if (!isAdminTarget || !resetUserUseServerDefault) {
      if (trimmed.length < 6) {
        onNotify('error', 'Kata sandi baru minimal 6 karakter');
        return;
      }
    }
    setResettingUser(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        user: PublicUser;
        usedEnvDefault: boolean;
        clearedAttemptsCount: number;
        requiresReclaim: boolean;
      }>(`/api/admin/users/${resetTargetUser.id}/reset`, {
        method: 'POST',
        body: JSON.stringify({
          newPassword: resetUserUseServerDefault && isAdminTarget ? '' : trimmed,
          useServerDefault: isAdminTarget && resetUserUseServerDefault,
          clearAttempts: resetTargetUser.roleName === 'student' && resetUserClearAttempts,
        }),
      });

      if (res.requiresReclaim) {
        setResetTargetUser(null);
        onNotify('info', 'Akun Admin direset', 'Silakan aktivasi ulang kata sandi di halaman masuk.');
        onForceLogout?.();
        return;
      }

      setResetResultSummary({
        userName: res.user.name,
        identifier: res.user.email,
        newPassword: res.usedEnvDefault ? undefined : trimmed,
        usedEnvDefault: res.usedEnvDefault,
        clearedAttemptsCount: res.clearedAttemptsCount,
      });
      onNotify(
        'success',
        'Akun berhasil direset',
        res.clearedAttemptsCount > 0
          ? `${res.user.name} · ${res.clearedAttemptsCount} riwayat ujian dibersihkan`
          : res.user.name
      );
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal mereset akun', err instanceof Error ? err.message : undefined);
    } finally {
      setResettingUser(false);
    }
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/ai-settings', {
        method: 'PUT',
        body: JSON.stringify(aiForm),
      });
      onNotify('success', 'Pengaturan AI disimpan', aiForm.activeModel);
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan', err instanceof Error ? err.message : undefined);
    }
  };

  const handleSchoolImageUpload = async (target: 'logo' | 'landing', file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'Format file tidak valid', 'Pilih file PNG, JPG, WEBP, atau GIF.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      onNotify('error', 'Ukuran terlalu besar', 'Maksimal 3 MB per gambar.');
      return;
    }

    setUploadingAsset(target);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.readAsDataURL(file);
      });

      const res = await apiRequest<{ imageUrl: string }>('/api/uploads/school-asset', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });

      setSchoolForm((prev) =>
        target === 'logo'
          ? { ...prev, logoUrl: res.imageUrl }
          : { ...prev, landingImageUrl: res.imageUrl }
      );
      onNotify(
        'success',
        target === 'logo' ? 'Logo berhasil diunggah' : 'Gambar landing berhasil diunggah',
        'Klik Simpan untuk menerapkan ke portal.'
      );
    } catch (err) {
      onNotify('error', 'Gagal mengunggah gambar', err instanceof Error ? err.message : undefined);
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleSaveSchoolProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSchool(true);
    try {
      const res = await apiRequest<{ schoolProfile: SchoolProfile }>('/api/admin/school-profile', {
        method: 'PUT',
        body: JSON.stringify(schoolForm),
      });
      setSchoolForm(res.schoolProfile);
      onSchoolProfileUpdated?.(res.schoolProfile);
      onNotify('success', 'Profil sekolah disimpan', res.schoolProfile.schoolName);
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan profil sekolah', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingSchool(false);
    }
  };

  const handleDownloadUserTemplate = (format: 'xlsx' | 'csv') => {
    const sampleRows = [
      {
        nama: 'Drs. Ahmad Fauzi, M.Pd',
        email: 'ahmad.guru@sekolah.sch.id',
        nis_nip: '198501012010011001',
        peran: 'Guru',
        kode_jurusan: 'RPL',
        nama_jurusan: 'Rekayasa Perangkat Lunak',
        kelas: '',
        kata_sandi: 'Guru2026!',
      },
      {
        nama: 'Rina Amelia Putri',
        email: 'rina.siswa@sekolah.sch.id',
        nis_nip: '20261001',
        peran: 'Siswa',
        kode_jurusan: 'RPL',
        nama_jurusan: 'Rekayasa Perangkat Lunak',
        kelas: 'XI RPL 1',
        kata_sandi: '',
      },
    ];

    if (format === 'csv') {
      const ws = XLSX.utils.json_to_sheet(sampleRows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Template_Guru_Siswa_EvaluaAI.csv';
      link.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Template CSV Guru & Siswa diunduh');
      return;
    }

    const wb = XLSX.utils.book_new();
    const wsData = XLSX.utils.json_to_sheet(sampleRows);
    const guideRows = [
      { Kolom: 'nama', Wajib: 'Ya', Keterangan: 'Nama lengkap Guru atau Siswa (2-100 karakter).' },
      { Kolom: 'email', Wajib: 'Ya', Keterangan: 'Alamat email aktif dan unik per akun.' },
      { Kolom: 'nis_nip', Wajib: 'Ya', Keterangan: 'NIP untuk Guru atau NIS untuk Siswa (harus unik).' },
      { Kolom: 'peran', Wajib: 'Ya', Keterangan: 'Isi "Guru" atau "Siswa".' },
      { Kolom: 'kode_jurusan', Wajib: 'Tidak', Keterangan: 'Kode singkat jurusan (mis. RPL, TKJ, IPA).' },
      { Kolom: 'nama_jurusan', Wajib: 'Tidak', Keterangan: 'Nama lengkap jurusan jika ingin dibuat otomatis.' },
      { Kolom: 'kelas', Wajib: 'Siswa', Keterangan: 'Nama rombel kelas siswa (mis. XI RPL 1). Kosongkan untuk Guru.' },
      { Kolom: 'kata_sandi', Wajib: 'Tidak', Keterangan: 'Minimal 6 karakter. Jika kosong, memakai Kata Sandi Bawaan.' },
    ];
    const wsGuide = XLSX.utils.json_to_sheet(guideRows);
    XLSX.utils.book_append_sheet(wb, wsData, 'Template Akun');
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan Pengisian');
    XLSX.writeFile(wb, 'Template_Guru_Siswa_EvaluaAI.xlsx');
    onNotify('success', 'Template Excel Guru & Siswa diunduh');
  };

  const handleUserImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUserImportFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        onNotify('error', 'Berkas kosong');
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
        defval: '',
      });
      if (rawRows.length === 0) {
        onNotify('error', 'Tidak ada baris data');
        setUserImportRows([]);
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

      const parsed: ParsedUserImportRow[] = rawRows.map((raw, idx) => {
        const name = pick(raw, ['nama', 'nama_lengkap', 'name']);
        const email = pick(raw, ['email', 'surel']).toLowerCase();
        const nisNip = pick(raw, ['nis_nip', 'nis/nip', 'nis', 'nip', 'nisNip']);
        const roleRaw = pick(raw, ['peran', 'role', 'jenis', 'roleName']).toLowerCase();
        const roleName: 'teacher' | 'student' | '' =
          roleRaw === 'guru' || roleRaw === 'teacher'
            ? 'teacher'
            : roleRaw === 'siswa' || roleRaw === 'student'
            ? 'student'
            : '';
        const departmentCode = pick(raw, ['kode_jurusan', 'jurusan', 'departmentCode']).toUpperCase();
        const departmentName = pick(raw, ['nama_jurusan', 'departmentName']);
        const className = pick(raw, ['kelas', 'rombel', 'className']);
        const password = pick(raw, ['kata_sandi', 'password', 'sandi']);

        let error: string | null = null;
        if (name.length < 2) error = 'Nama minimal 2 huruf';
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) error = 'Email tidak valid';
        else if (!nisNip) error = 'NIS/NIP kosong';
        else if (!roleName) error = 'Peran harus Guru/Siswa';
        else if (password && password.length < 6) error = 'Sandi < 6 karakter';
        else if (!password && defaultUserPassword.trim().length < 6) error = 'Sandi kosong';

        return {
          rowNumber: idx + 1,
          name,
          email,
          nisNip,
          roleName,
          departmentCode,
          departmentName,
          className,
          password,
          error,
        };
      });

      setUserImportRows(parsed);
    } catch {
      onNotify('error', 'Gagal membaca berkas Excel/CSV');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmUserImport = async () => {
    const validRows = userImportRows.filter((r) => !r.error && r.roleName);
    if (validRows.length === 0) {
      onNotify('error', 'Tidak ada baris valid untuk diimpor');
      return;
    }

    setImportingUsers(true);
    try {
      const res = await apiRequest<{
        importedCount: number;
        teachersCount: number;
        studentsCount: number;
      }>('/api/admin/users/bulk', {
        method: 'POST',
        body: JSON.stringify({
          defaultPassword: defaultUserPassword.trim(),
          createMissingMasters,
          items: validRows.map((r) => ({
            name: r.name,
            email: r.email,
            nisNip: r.nisNip,
            roleName: r.roleName,
            departmentCode: r.departmentCode,
            departmentName: r.departmentName,
            className: r.className,
            password: r.password || undefined,
          })),
        }),
      });
      onNotify(
        'success',
        `${res.importedCount} akun berhasil diimpor`,
        `${res.teachersCount} guru · ${res.studentsCount} siswa`
      );
      setShowUserImportModal(false);
      setUserImportRows([]);
      setUserImportFileName('');
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal mengimpor akun', err instanceof Error ? err.message : undefined);
    } finally {
      setImportingUsers(false);
    }
  };

  const openAdminCreateExam = () => {
    const activeAy = masters?.academicYears.find((a) => a.isActive) || masters?.academicYears[0];
    const firstTeacher =
      overview?.users.find((u) => u.roleName === 'teacher') ??
      overview?.users.find((u) => u.roleName === 'admin');
    setEditingAdminExamId(null);
    setAdminExamForm({
      title: '',
      examType: 'Sumatif',
      subjectId: masters?.subjects[0]?.id || '',
      classId: masters?.classes[0]?.id || '',
      departmentId: masters?.departments[0]?.id || '',
      academicYearId: activeAy?.id || '',
      teacherId: firstTeacher?.id || '',
      durationMinutes: 60,
      tokenCode: 'UJIAN26',
      useToken: true,
      kkm: 75,
      status: 'ongoing',
    });
    setShowAdminExamModal(true);
  };

  const openAdminEditExam = (ex: AdminExamItem) => {
    setEditingAdminExamId(ex.id);
    setAdminExamForm({
      title: ex.title,
      examType: ex.examType,
      subjectId: ex.subjectId,
      classId: ex.classId,
      departmentId: ex.departmentId,
      academicYearId: ex.academicYearId,
      teacherId: ex.teacherId,
      durationMinutes: ex.durationMinutes,
      tokenCode: ex.tokenCode || 'UJIAN26',
      useToken: ex.useToken,
      kkm: ex.kkm,
      status: ex.status,
    });
    setShowAdminExamModal(true);
  };

  const handleSaveAdminExam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingAdminExamId) {
        await apiRequest(`/api/exams/${editingAdminExamId}`, {
          method: 'PUT',
          body: JSON.stringify(adminExamForm),
        });
        onNotify('success', 'Ujian diperbarui', adminExamForm.title);
      } else {
        await apiRequest('/api/exams', {
          method: 'POST',
          body: JSON.stringify(adminExamForm),
        });
        onNotify('success', 'Ujian dibuat', adminExamForm.title);
      }
      setShowAdminExamModal(false);
      setEditingAdminExamId(null);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan ujian', err instanceof Error ? err.message : undefined);
    }
  };

  const handleAdminExamStatusChange = async (examId: string, status: ExamStatus) => {
    try {
      await apiRequest(`/api/exams/${examId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      onNotify('success', 'Status ujian diperbarui');
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal mengubah status', err instanceof Error ? err.message : undefined);
    }
  };

  const handleAdminDeleteExam = async (examId: string) => {
    try {
      await apiRequest(`/api/exams/${examId}`, { method: 'DELETE' });
      onNotify('success', 'Ujian dihapus');
      if (managedExamId === examId) {
        setManagedExamId('');
        setExamSubView('list');
      }
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus ujian', err instanceof Error ? err.message : undefined);
    }
  };

  const handleWipeAllData = async (e: React.FormEvent) => {
    e.preventDefault();
    setWiping(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        loggedOut: boolean;
        schoolProfile: SchoolProfile;
      }>('/api/admin/wipe-all', {
        method: 'POST',
        body: JSON.stringify({
          confirmText: wipeConfirmText,
          password: wipePassword,
          mode: wipeMode,
        }),
      });
      setShowWipeModal(false);
      setWipeConfirmText('');
      setWipePassword('');

      if (res.loggedOut) {
        onSchoolProfileUpdated?.(res.schoolProfile);
        onNotify('info', 'Reset total selesai', 'Aplikasi dikembalikan ke pengaturan awal.');
        onForceLogout?.();
      } else {
        onNotify('success', 'Semua data aplikasi berhasil dihapus');
        await loadAll();
      }
    } catch (err) {
      onNotify('error', 'Gagal menghapus semua data', err instanceof Error ? err.message : undefined);
    } finally {
      setWiping(false);
    }
  };

  const handleResetAdminAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setResettingAdmin(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        usedEnvDefault: boolean;
        loggedOut: boolean;
        defaultIdentifier: string;
        defaultNisNip: string;
      }>('/api/admin/reset-admin-account', {
        method: 'POST',
        body: JSON.stringify({
          confirmText: resetAdminConfirmText,
          password: resetAdminPassword,
        }),
      });
      setShowResetAdminModal(false);
      setResetAdminConfirmText('');
      setResetAdminPassword('');
      onNotify(
        'info',
        'Akun Admin diatur ulang',
        res.usedEnvDefault
          ? `Gunakan ${res.defaultIdentifier} (${res.defaultNisNip}) dengan kata sandi bawaan ADMIN_PASSCODE.`
          : 'Silakan buat kata sandi baru di layar aktivasi awal.'
      );
      onForceLogout?.();
    } catch (err) {
      onNotify('error', 'Gagal mengatur ulang akun Admin', err instanceof Error ? err.message : undefined);
    } finally {
      setResettingAdmin(false);
    }
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/departments', { method: 'POST', body: JSON.stringify(deptForm) });
      setDeptForm({ code: '', name: '', headName: '' });
      onNotify('success', 'Jurusan ditambah');
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menambah jurusan', err instanceof Error ? err.message : undefined);
    }
  };

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/classes', { method: 'POST', body: JSON.stringify(classForm) });
      setClassForm((p) => ({ ...p, name: '' }));
      onNotify('success', 'Kelas ditambah');
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menambah kelas', err instanceof Error ? err.message : undefined);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/subjects', { method: 'POST', body: JSON.stringify(subjectForm) });
      setSubjectForm((p) => ({ ...p, code: '', name: '' }));
      onNotify('success', 'Mapel ditambah');
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menambah mapel', err instanceof Error ? err.message : undefined);
    }
  };

  const handleAddAcademicYear = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/academic-years', { method: 'POST', body: JSON.stringify(ayForm) });
      onNotify('success', 'Tahun pelajaran ditambah');
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menambah tahun', err instanceof Error ? err.message : undefined);
    }
  };

  const handleActivateYear = async (id: string) => {
    try {
      await apiRequest(`/api/admin/academic-years/${id}/activate`, { method: 'PUT' });
      onNotify('success', 'Tahun aktif diperbarui');
      void loadAll();
    } catch (err) {
      onNotify('error', 'Gagal mengaktifkan', err instanceof Error ? err.message : undefined);
    }
  };

  const handleDeleteUser = async (user: PublicUser) => {
    try {
      await apiRequest(`/api/admin/users/${user.id}`, { method: 'DELETE' });
      setSelectedUserIds((prev) => prev.filter((id) => id !== user.id));
      onNotify('success', 'Akun dihapus', user.name);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus akun', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteUsers = async () => {
    if (selectedUserIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{
        deletedCount: number;
        skippedSelf?: boolean;
        skippedLastAdmin?: boolean;
      }>('/api/admin/users/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedUserIds }),
      });
      const notes: string[] = [];
      if (res.skippedSelf) notes.push('akun Anda sendiri dilewati');
      if (res.skippedLastAdmin) notes.push('admin terakhir dilewati');
      setSelectedUserIds([]);
      onNotify(
        'success',
        `${res.deletedCount} akun berhasil dihapus`,
        notes.length > 0 ? notes.join(' · ') : undefined
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus akun terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleBulkDeleteExams = async () => {
    if (selectedExamIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>('/api/admin/exams/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedExamIds }),
      });
      if (selectedExamIds.includes(managedExamId)) {
        setManagedExamId('');
        setExamSubView('list');
      }
      setSelectedExamIds([]);
      onNotify('success', `${res.deletedCount} ujian berhasil dihapus`);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus ujian terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleClearAllExams = async () => {
    if (examsList.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>('/api/admin/exams/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: examsList.map((ex) => ex.id) }),
      });
      setManagedExamId('');
      setExamSubView('list');
      setSelectedExamIds([]);
      onNotify('success', `${res.deletedCount} ujian berhasil dihapus`);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus semua ujian', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteDepartment = async (dept: { id: string; code: string; name: string }) => {
    try {
      const res = await apiRequest<{
        deletedClasses: number;
        deletedSubjects: number;
        deletedExams: number;
      }>(`/api/admin/departments/${dept.id}`, { method: 'DELETE' });
      setSelectedDeptIds((prev) => prev.filter((id) => id !== dept.id));
      onNotify(
        'success',
        `Jurusan ${dept.code} dihapus`,
        `${res.deletedClasses} kelas · ${res.deletedSubjects} mapel · ${res.deletedExams} ujian ikut terhapus`
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus jurusan', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteDepartments = async () => {
    if (selectedDeptIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{
        deletedDepartments: number;
        deletedClasses: number;
        deletedSubjects: number;
        deletedExams: number;
      }>('/api/admin/departments/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedDeptIds }),
      });
      setSelectedDeptIds([]);
      onNotify(
        'success',
        `${res.deletedDepartments} jurusan dihapus`,
        `${res.deletedClasses} kelas · ${res.deletedSubjects} mapel · ${res.deletedExams} ujian ikut terhapus`
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus jurusan terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteClass = async (cls: { id: string; name: string }) => {
    try {
      const res = await apiRequest<{ deletedExams: number }>(`/api/admin/classes/${cls.id}`, {
        method: 'DELETE',
      });
      setSelectedClassIds((prev) => prev.filter((id) => id !== cls.id));
      onNotify(
        'success',
        `Kelas ${cls.name} dihapus`,
        res.deletedExams > 0 ? `${res.deletedExams} ujian terkait ikut terhapus` : undefined
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus kelas', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteClasses = async () => {
    if (selectedClassIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedClasses: number; deletedExams: number }>(
        '/api/admin/classes/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedClassIds }),
        }
      );
      setSelectedClassIds([]);
      onNotify(
        'success',
        `${res.deletedClasses} kelas dihapus`,
        res.deletedExams > 0 ? `${res.deletedExams} ujian terkait ikut terhapus` : undefined
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus kelas terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteSubject = async (subj: { id: string; name: string }) => {
    try {
      const res = await apiRequest<{ deletedExams: number }>(`/api/admin/subjects/${subj.id}`, {
        method: 'DELETE',
      });
      setSelectedSubjectIds((prev) => prev.filter((id) => id !== subj.id));
      onNotify(
        'success',
        `Mapel ${subj.name} dihapus`,
        res.deletedExams > 0 ? `${res.deletedExams} ujian terkait ikut terhapus` : undefined
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus mapel', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteSubjects = async () => {
    if (selectedSubjectIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedSubjects: number; deletedExams: number }>(
        '/api/admin/subjects/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedSubjectIds }),
        }
      );
      setSelectedSubjectIds([]);
      onNotify(
        'success',
        `${res.deletedSubjects} mapel dihapus`,
        res.deletedExams > 0 ? `${res.deletedExams} ujian terkait ikut terhapus` : undefined
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus mapel terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteAcademicYear = async (ay: { id: string; yearLabel: string; semester: string }) => {
    try {
      const res = await apiRequest<{ deletedExams: number }>(
        `/api/admin/academic-years/${ay.id}`,
        { method: 'DELETE' }
      );
      setSelectedYearIds((prev) => prev.filter((id) => id !== ay.id));
      onNotify(
        'success',
        `Tahun pelajaran ${ay.yearLabel} (${ay.semester}) dihapus`,
        res.deletedExams > 0 ? `${res.deletedExams} ujian terkait ikut terhapus` : undefined
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus tahun pelajaran', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteAcademicYears = async () => {
    if (selectedYearIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedYears: number; deletedExams: number }>(
        '/api/admin/academic-years/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedYearIds }),
        }
      );
      setSelectedYearIds([]);
      onNotify(
        'success',
        `${res.deletedYears} tahun pelajaran dihapus`,
        res.deletedExams > 0 ? `${res.deletedExams} ujian terkait ikut terhapus` : undefined
      );
      await loadAll();
    } catch (err) {
      onNotify(
        'error',
        'Gagal menghapus tahun pelajaran terpilih',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteActivityLog = async (logId: string) => {
    try {
      await apiRequest(`/api/admin/activity-logs/${logId}`, { method: 'DELETE' });
      setSelectedActivityLogIds((prev) => prev.filter((id) => id !== logId));
      onNotify('success', 'Log aktivitas dihapus');
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus log aktivitas', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteActivityLogs = async () => {
    if (selectedActivityLogIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>(
        '/api/admin/activity-logs/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedActivityLogIds }),
        }
      );
      setSelectedActivityLogIds([]);
      onNotify('success', `${res.deletedCount} log aktivitas dihapus`);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus log terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleClearAllActivityLogs = async () => {
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>('/api/admin/activity-logs', {
        method: 'DELETE',
      });
      setSelectedActivityLogIds([]);
      onNotify('success', `${res.deletedCount} log aktivitas dikosongkan`);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal mengosongkan log aktivitas', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleDeleteAiLog = async (logId: string) => {
    try {
      await apiRequest(`/api/admin/ai-usage-logs/${logId}`, { method: 'DELETE' });
      setSelectedAiLogIds((prev) => prev.filter((id) => id !== logId));
      onNotify('success', 'Log API AI dihapus');
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus log API AI', err instanceof Error ? err.message : undefined);
    }
  };

  const handleBulkDeleteAiLogs = async () => {
    if (selectedAiLogIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>(
        '/api/admin/ai-usage-logs/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify({ ids: selectedAiLogIds }),
        }
      );
      setSelectedAiLogIds([]);
      onNotify('success', `${res.deletedCount} log API AI dihapus`);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal menghapus log API AI terpilih', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleClearAllAiLogs = async () => {
    setBulkDeleting(true);
    try {
      const res = await apiRequest<{ deletedCount: number }>('/api/admin/ai-usage-logs', {
        method: 'DELETE',
      });
      setSelectedAiLogIds([]);
      onNotify('success', `${res.deletedCount} log API AI dikosongkan`);
      await loadAll();
    } catch (err) {
      onNotify('error', 'Gagal mengosongkan log API AI', err instanceof Error ? err.message : undefined);
    } finally {
      setBulkDeleting(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-28 rounded-3xl ios-glass animate-pulse" />
        ))}
      </div>
    );
  }

  if (!overview || !masters) return null;

  const usageChartLabels = overview.aiUsageLogs
    .slice(0, 8)
    .reverse()
    .map((l, idx) => `#${idx + 1} ${l.model.replace('gemini-', 'G-')}`);
  const usageChartTokens = overview.aiUsageLogs
    .slice(0, 8)
    .reverse()
    .map((l) => l.totalTokens);

  const examRoleLabels = ['Admin', 'Guru', 'Siswa'];
  const examRoleCounts = [
    overview.users.filter((u) => u.roleName === 'admin').length,
    overview.users.filter((u) => u.roleName === 'teacher').length,
    overview.users.filter((u) => u.roleName === 'student').length,
  ];

  const kpiCards = [
    {
      label: 'Siswa',
      value: overview.stats.totalStudents,
      sub: 'Aktif',
      icon: GraduationCap,
      tint: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Guru',
      value: overview.stats.totalTeachers,
      sub: 'Pengampu',
      icon: Users,
      tint: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Ujian',
      value: overview.stats.totalExams,
      sub: 'Terdaftar',
      icon: FileText,
      tint: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
    },
    {
      label: 'Mapel',
      value: overview.stats.totalSubjects,
      sub: `${masters.departments.length} jurusan`,
      icon: BookOpen,
      tint: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Token AI',
      value: overview.stats.totalTokens.toLocaleString('id-ID'),
      sub: `${overview.stats.requestsToday}/${overview.aiSettings.dailyRequestLimit} hari ini`,
      icon: Bot,
      tint: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
            {kpiCards.map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="rounded-3xl ios-glass p-4 sm:p-5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`w-10 h-10 rounded-2xl flex items-center justify-center ${k.tint}`}>
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {k.sub}
                    </span>
                  </div>
                  <div>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                      {k.value}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{k.label}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-8 rounded-3xl ios-glass p-5 sm:p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <span className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  <Bot className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Pemakaian Token AI</h3>
              </div>
              <ChartCanvas
                type="bar"
                labels={usageChartLabels.length ? usageChartLabels : ['Kosong']}
                datasets={[
                  {
                    label: 'Token',
                    data: usageChartTokens.length ? usageChartTokens : [0],
                    backgroundColor: darkMode ? '#38bdf8' : '#0284c7',
                  },
                ]}
                darkMode={darkMode}
                height={220}
              />
            </div>

            <div className="lg:col-span-4 rounded-3xl ios-glass p-5 sm:p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Komposisi Akun</h3>
              </div>
              <ChartCanvas
                type="doughnut"
                labels={examRoleLabels}
                datasets={[
                  {
                    label: 'Akun',
                    data: examRoleCounts,
                    backgroundColor: ['#64748b', '#0d9488', '#0284c7'],
                  },
                ]}
                darkMode={darkMode}
                height={220}
              />
            </div>
          </div>

          <div className="rounded-3xl ios-glass overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Aktivitas Ujian</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Ujian</th>
                    <th className="px-4 py-3 font-semibold">Mapel · Kelas</th>
                    <th className="px-4 py-3 font-semibold">Guru</th>
                    <th className="px-4 py-3 font-semibold text-right">Peserta</th>
                    <th className="px-4 py-3 font-semibold text-right">Antre AI</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {examsList.map((ex) => (
                    <tr key={ex.id} className="hover:bg-white/40 dark:hover:bg-white/5">
                      <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{ex.title}</td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {ex.subjectName} · {ex.className}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{ex.teacherName}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{ex.participantCount}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{ex.ungradedCount}</td>
                      <td className="px-5 py-3 text-xs font-semibold text-sky-700 dark:text-sky-400">
                        {ex.status === 'ongoing' && 'Berlangsung'}
                        {ex.status === 'finished' && 'Selesai'}
                        {ex.status === 'results_published' && 'Rilis'}
                        {ex.status === 'draft' && 'Draf'}
                        {ex.status === 'published' && 'Terjadwal'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* USERS TAB */}
      {activeTab === 'users' && (
        <div className="rounded-3xl ios-glass overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </span>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Pengguna</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setUserImportRows([]);
                  setUserImportFileName('');
                  setShowUserImportModal(true);
                }}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle hover:bg-white/80 dark:hover:bg-white/10 ios-press whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Impor Guru/Siswa</span>
              </button>
              <button
                type="button"
                onClick={() => setShowUserModal(true)}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 text-white ios-press whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </div>
          </div>

          <div className="px-5 py-3.5 border-b border-slate-200/60 dark:border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUserPage(1);
                }}
                placeholder="Cari nama / NIS / NIP..."
                className="w-full min-h-[42px] pl-10 pr-3 py-2 text-sm rounded-2xl ios-input focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="grid grid-cols-4 sm:flex items-center gap-1 p-1 rounded-2xl ios-glass-subtle">
              {(['all', 'admin', 'teacher', 'student'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRoleFilter(r);
                    setUserPage(1);
                  }}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl ios-press whitespace-nowrap ${
                    roleFilter === r
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {r === 'all' ? 'Semua' : r === 'admin' ? 'Admin' : r === 'teacher' ? 'Guru' : 'Siswa'}
                </button>
              ))}
            </div>
          </div>

          {selectedUserIds.length > 0 && (
            <div className="px-5 py-2.5 bg-rose-500/8 dark:bg-rose-500/12 border-b border-rose-500/20 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                {selectedUserIds.length} akun dipilih
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedUserIds([])}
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
                      title: `Hapus ${selectedUserIds.length} akun terpilih?`,
                      description:
                        'Akun yang dipilih beserta riwayat pengerjaan ujian siswa terkait akan dihapus permanen. Akun Anda sendiri dan satu-satunya Admin akan dilindungi otomatis.',
                      variant: 'danger',
                      confirmLabel: 'Hapus Terpilih',
                      onConfirm: () => handleBulkDeleteUsers(),
                    })
                  }
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Terpilih ({selectedUserIds.length})</span>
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
                      aria-label="Pilih semua pengguna di halaman ini"
                      checked={
                        paginatedUsers.length > 0 &&
                        paginatedUsers.every((u) => selectedUserIds.includes(u.id))
                      }
                      onChange={() =>
                        toggleVisibleIds(
                          selectedUserIds,
                          paginatedUsers.map((u) => u.id),
                          setSelectedUserIds
                        )
                      }
                      className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                    />
                  </th>
                  <th className="px-3 py-3 font-semibold">Akun</th>
                  <th className="px-4 py-3 font-semibold">NIS / NIP</th>
                  <th className="px-4 py-3 font-semibold">Peran</th>
                  <th className="px-4 py-3 font-semibold">Kelas</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                {paginatedUsers.map((u) => {
                  const isSelected = selectedUserIds.includes(u.id);
                  return (
                    <tr
                      key={u.id}
                      className={
                        isSelected
                          ? 'bg-rose-500/5 dark:bg-rose-500/10'
                          : 'hover:bg-white/40 dark:hover:bg-white/5'
                      }
                    >
                      <td className="pl-5 pr-2 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${u.name}`}
                          checked={isSelected}
                          onChange={() => toggleId(setSelectedUserIds, u.id)}
                          className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{u.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">{u.nisNip}</td>
                      <td className="px-4 py-3 text-xs font-medium">{u.roleDisplayName}</td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {u.className || u.departmentName || '-'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            u.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{u.isActive ? 'Aktif' : 'Nonaktif'}</span>
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openChangePasswordModal(u)}
                            title="Ganti Kata Sandi"
                            aria-label={`Ganti Kata Sandi ${u.name}`}
                            className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-sky-600 dark:text-sky-400 hover:bg-white/80 dark:hover:bg-white/10 ios-press"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openResetUserModal(u)}
                            title="Reset Akun"
                            aria-label={`Reset Akun ${u.name}`}
                            className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-amber-600 dark:text-amber-400 hover:bg-white/80 dark:hover:bg-white/10 ios-press"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            title={u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            aria-label={u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                            className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center hover:bg-white/80 dark:hover:bg-white/10 ios-press"
                          >
                            <Power
                              className={`w-4 h-4 ${
                                u.isActive ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onAskConfirm({
                                open: true,
                                title: `Hapus akun "${u.name}"?`,
                                description:
                                  u.roleName === 'student'
                                    ? 'Akun siswa beserta seluruh riwayat pengerjaan, jawaban, evaluasi AI, dan nilainya akan dihapus permanen.'
                                    : 'Akun ini akan dihapus permanen dari sistem.',
                                variant: 'danger',
                                confirmLabel: 'Hapus',
                                onConfirm: () => handleDeleteUser(u),
                              })
                            }
                            title="Hapus Akun"
                            aria-label={`Hapus Akun ${u.name}`}
                            className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {paginatedUsers.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      Tidak ada pengguna yang sesuai filter pencarian.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {paginatedUsers.length} / {filteredUsers.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={userPage <= 1}
                onClick={() => setUserPage((p) => p - 1)}
                aria-label="Sebelumnya"
                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center disabled:opacity-40 ios-press"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono tabular-nums px-1">
                {userPage}/{totalUserPages}
              </span>
              <button
                type="button"
                disabled={userPage >= totalUserPages}
                onClick={() => setUserPage((p) => p + 1)}
                aria-label="Berikutnya"
                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center disabled:opacity-40 ios-press"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EXAMS MANAGEMENT TAB (ADMIN) */}
      {activeTab === 'exams' && (
        <div className="space-y-5">
          {examSubView !== 'list' ? (
            <>
              <div className="rounded-3xl ios-glass p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setExamSubView('list');
                      void loadAll();
                    }}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Semua Ujian</span>
                  </button>
                  {(
                    [
                      { id: 'materials', label: 'Bahan Belajar', icon: BookOpen },
                      { id: 'builder', label: 'Bank Soal', icon: FileText },
                      { id: 'verify', label: 'Koreksi AI', icon: ClipboardCheck },
                      { id: 'reports', label: 'Laporan', icon: BarChart3 },
                    ] as const
                  ).map((sub) => {
                    const SubIcon = sub.icon;
                    const active = examSubView === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setExamSubView(sub.id)}
                        className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-press ${
                          active
                            ? 'bg-sky-600 text-white'
                            : 'ios-glass-subtle text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <SubIcon className="w-4 h-4" />
                        <span>{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <TeacherWorkspace
                activeTab={examSubView}
                darkMode={darkMode}
                onNotify={onNotify}
                onAskConfirm={onAskConfirm}
                initialExamId={managedExamId}
                onExamsChanged={() => void loadAll()}
              />
            </>
          ) : (
            <div className="rounded-3xl ios-glass overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-slate-200/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <FileText className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Manajemen Ujian Sekolah
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Kelola jadwal, guru pengampu, bank soal, dan hasil seluruh ujian
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {examsList.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus semua ${examsList.length} ujian?`,
                          description:
                            'Seluruh ujian, bank soal, gambar soal, kunci jawaban, rubrik, jawaban siswa, dan nilai akan dihapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus Semua',
                          onConfirm: () => handleClearAllExams(),
                        })
                      }
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-rose-600/12 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20 disabled:opacity-40 ios-press"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Hapus Semua</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setManagedExamId(examsList[0]?.id || '');
                      setExamSubView('builder');
                    }}
                    disabled={examsList.length === 0}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle disabled:opacity-40 ios-press"
                  >
                    <Edit3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>Kelola Soal</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAdminCreateExam}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Buat Ujian</span>
                  </button>
                </div>
              </div>

              <div className="px-5 py-3.5 border-b border-slate-200/60 dark:border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={examSearch}
                    onChange={(e) => setExamSearch(e.target.value)}
                    placeholder="Cari ujian, mapel, kelas, atau guru..."
                    className="w-full min-h-[42px] pl-10 pr-3 py-2 text-sm rounded-2xl ios-input focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-2xl ios-glass-subtle">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'draft', label: 'Draf' },
                      { id: 'ongoing', label: 'Aktif' },
                      { id: 'finished', label: 'Selesai' },
                      { id: 'results_published', label: 'Rilis' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setExamStatusFilter(st.id)}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-xl ios-press whitespace-nowrap ${
                        examStatusFilter === st.id
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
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
                            'Seluruh soal, gambar soal, kunci jawaban, rubrik, jawaban siswa, dan nilai dari ujian terpilih akan dihapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus Terpilih',
                          onConfirm: () => handleBulkDeleteExams(),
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
                            filteredExams.length > 0 &&
                            filteredExams.every((ex) => selectedExamIds.includes(ex.id))
                          }
                          onChange={() =>
                            toggleVisibleIds(
                              selectedExamIds,
                              filteredExams.map((ex) => ex.id),
                              setSelectedExamIds
                            )
                          }
                          className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                        />
                      </th>
                      <th className="px-3 py-3 font-semibold">Ujian</th>
                      <th className="px-4 py-3 font-semibold">Guru Pengampu</th>
                      <th className="px-4 py-3 font-semibold">Kelas · Token</th>
                      <th className="px-4 py-3 font-semibold text-right">Soal / Peserta</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                    {filteredExams.map((ex) => {
                      const isSelected = selectedExamIds.includes(ex.id);
                      return (
                        <tr
                          key={ex.id}
                          className={
                            isSelected
                              ? 'bg-rose-500/5 dark:bg-rose-500/10'
                              : 'hover:bg-white/40 dark:hover:bg-white/5'
                          }
                        >
                          <td className="pl-5 pr-2 py-3">
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${ex.title}`}
                              checked={isSelected}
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
                          <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                            {ex.teacherName}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {ex.className} ·{' '}
                            <span className="font-mono font-bold">{ex.useToken ? ex.tokenCode : '-'}</span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-xs">
                            {ex.questionCount} soal · {ex.participantCount} siswa
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={ex.status}
                              onChange={(e) =>
                                handleAdminExamStatusChange(ex.id, e.target.value as ExamStatus)
                              }
                              aria-label={`Status ${ex.title}`}
                              className="min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-xl ios-input"
                            >
                              <option value="draft">Draf</option>
                              <option value="published">Terjadwal</option>
                              <option value="ongoing">Berlangsung</option>
                              <option value="finished">Selesai</option>
                              <option value="results_published">Rilis Nilai</option>
                            </select>
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setManagedExamId(ex.id);
                                  setExamSubView('builder');
                                }}
                                title="Kelola Soal & Rubrik"
                                aria-label="Kelola Soal & Rubrik"
                                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-teal-600 dark:text-teal-400 ios-press"
                              >
                                <BookOpen className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setManagedExamId(ex.id);
                                  setExamSubView('verify');
                                }}
                                title="Koreksi AI & Nilai"
                                aria-label="Koreksi AI & Nilai"
                                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-indigo-600 dark:text-indigo-400 ios-press"
                              >
                                <ClipboardCheck className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openAdminEditExam(ex)}
                                title="Ubah Ujian"
                                aria-label="Ubah Ujian"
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
                                    description:
                                      'Semua soal, kunci jawaban, rubrik, dan data pengerjaan siswa pada ujian ini akan terhapus permanen.',
                                    variant: 'danger',
                                    confirmLabel: 'Hapus',
                                    onConfirm: () => handleAdminDeleteExam(ex.id),
                                  })
                                }
                                title="Hapus Ujian"
                                aria-label="Hapus Ujian"
                                className="w-9 h-9 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredExams.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          {examsList.length === 0
                            ? 'Belum ada ujian terdaftar. Klik Buat Ujian untuk menambahkan.'
                            : 'Tidak ada ujian yang cocok dengan filter pencarian.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MASTERS TAB */}
      {activeTab === 'masters' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Jurusan */}
          <div className="rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Jurusan</h3>
              </div>
              {masters.departments.length > 0 && (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua jurusan"
                      checked={
                        masters.departments.length > 0 &&
                        masters.departments.every((d) => selectedDeptIds.includes(d.id))
                      }
                      onChange={() =>
                        toggleVisibleIds(
                          selectedDeptIds,
                          masters.departments.map((d) => d.id),
                          setSelectedDeptIds
                        )
                      }
                      className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                    />
                    <span>Pilih</span>
                  </label>
                  {selectedDeptIds.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus ${selectedDeptIds.length} jurusan terpilih?`,
                          description:
                            'Kelas, mata pelajaran, dan ujian yang terhubung ke jurusan terpilih akan ikut terhapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus',
                          onConfirm: () => handleBulkDeleteDepartments(),
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus ({selectedDeptIds.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <form onSubmit={handleAddDepartment} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="Kode (RPL)"
                value={deptForm.code}
                onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <input
                type="text"
                required
                placeholder="Nama Jurusan"
                value={deptForm.name}
                onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <button
                type="submit"
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </form>
            <div className="mt-4 divide-y divide-slate-200/60 dark:divide-white/10">
              {masters.departments.map((d) => {
                const isSelected = selectedDeptIds.includes(d.id);
                return (
                  <div
                    key={d.id}
                    className={`py-2.5 px-1.5 -mx-1.5 rounded-xl flex items-center justify-between gap-2 text-sm ${
                      isSelected ? 'bg-rose-500/8 dark:bg-rose-500/12' : ''
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={`Pilih jurusan ${d.name}`}
                        checked={isSelected}
                        onChange={() => toggleId(setSelectedDeptIds, d.id)}
                        className="w-4 h-4 rounded accent-rose-600 shrink-0 cursor-pointer"
                      />
                      <span className="truncate">
                        <span className="font-mono font-bold text-sky-600 dark:text-sky-400 mr-2">{d.code}</span>
                        <span>{d.name}</span>
                      </span>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
                        {d.headName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onAskConfirm({
                            open: true,
                            title: `Hapus Jurusan "${d.code} - ${d.name}"?`,
                            description:
                              'Seluruh kelas, mata pelajaran, dan ujian di bawah jurusan ini akan ikut terhapus permanen.',
                            variant: 'danger',
                            confirmLabel: 'Hapus',
                            onConfirm: () => handleDeleteDepartment(d),
                          })
                        }
                        title="Hapus Jurusan"
                        aria-label={`Hapus Jurusan ${d.name}`}
                        className="w-8 h-8 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {masters.departments.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada data jurusan.
                </p>
              )}
            </div>
          </div>

          {/* Kelas */}
          <div className="rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Kelas</h3>
              </div>
              {masters.classes.length > 0 && (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua kelas"
                      checked={
                        masters.classes.length > 0 &&
                        masters.classes.every((c) => selectedClassIds.includes(c.id))
                      }
                      onChange={() =>
                        toggleVisibleIds(
                          selectedClassIds,
                          masters.classes.map((c) => c.id),
                          setSelectedClassIds
                        )
                      }
                      className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                    />
                    <span>Pilih</span>
                  </label>
                  {selectedClassIds.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus ${selectedClassIds.length} kelas terpilih?`,
                          description:
                            'Ujian yang terhubung ke kelas terpilih akan ikut terhapus permanen. Akun siswa tetap aman (kolom kelas dikosongkan).',
                          variant: 'danger',
                          confirmLabel: 'Hapus',
                          onConfirm: () => handleBulkDeleteClasses(),
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus ({selectedClassIds.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <form onSubmit={handleAddClass} className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <input
                type="text"
                required
                placeholder="XI RPL 2"
                value={classForm.name}
                onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <select
                value={classForm.gradeLevel}
                onChange={(e) => setClassForm({ ...classForm, gradeLevel: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              >
                <option value="X">X</option>
                <option value="XI">XI</option>
                <option value="XII">XII</option>
              </select>
              <select
                value={classForm.departmentId}
                onChange={(e) => setClassForm({ ...classForm, departmentId: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              >
                {masters.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </form>
            <div className="mt-4 divide-y divide-slate-200/60 dark:divide-white/10">
              {masters.classes.map((c) => {
                const dept = masters.departments.find((d) => d.id === c.departmentId);
                const isSelected = selectedClassIds.includes(c.id);
                return (
                  <div
                    key={c.id}
                    className={`py-2.5 px-1.5 -mx-1.5 rounded-xl flex items-center justify-between gap-2 text-sm ${
                      isSelected ? 'bg-rose-500/8 dark:bg-rose-500/12' : ''
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={`Pilih kelas ${c.name}`}
                        checked={isSelected}
                        onChange={() => toggleId(setSelectedClassIds, c.id)}
                        className="w-4 h-4 rounded accent-rose-600 shrink-0 cursor-pointer"
                      />
                      <span className="font-semibold truncate">{c.name}</span>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {c.gradeLevel} · {dept?.code || '-'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onAskConfirm({
                            open: true,
                            title: `Hapus Kelas "${c.name}"?`,
                            description:
                              'Ujian yang terhubung ke kelas ini akan ikut terhapus permanen. Akun siswa tetap aman (kolom kelas dikosongkan).',
                            variant: 'danger',
                            confirmLabel: 'Hapus',
                            onConfirm: () => handleDeleteClass(c),
                          })
                        }
                        title="Hapus Kelas"
                        aria-label={`Hapus Kelas ${c.name}`}
                        className="w-8 h-8 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {masters.classes.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada data kelas.
                </p>
              )}
            </div>
          </div>

          {/* Mapel */}
          <div className="rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Mata Pelajaran</h3>
              </div>
              {masters.subjects.length > 0 && (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua mata pelajaran"
                      checked={
                        masters.subjects.length > 0 &&
                        masters.subjects.every((s) => selectedSubjectIds.includes(s.id))
                      }
                      onChange={() =>
                        toggleVisibleIds(
                          selectedSubjectIds,
                          masters.subjects.map((s) => s.id),
                          setSelectedSubjectIds
                        )
                      }
                      className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                    />
                    <span>Pilih</span>
                  </label>
                  {selectedSubjectIds.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus ${selectedSubjectIds.length} mata pelajaran terpilih?`,
                          description:
                            'Ujian yang terkait dengan mata pelajaran terpilih akan ikut terhapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus',
                          onConfirm: () => handleBulkDeleteSubjects(),
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus ({selectedSubjectIds.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <form onSubmit={handleAddSubject} className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <input
                type="text"
                required
                placeholder="PBO-303"
                value={subjectForm.code}
                onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <input
                type="text"
                required
                placeholder="Nama Mapel"
                value={subjectForm.name}
                onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <select
                value={subjectForm.departmentId}
                onChange={(e) => setSubjectForm({ ...subjectForm, departmentId: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              >
                {masters.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </form>
            <div className="mt-4 divide-y divide-slate-200/60 dark:divide-white/10">
              {masters.subjects.map((s) => {
                const dept = masters.departments.find((d) => d.id === s.departmentId);
                const isSelected = selectedSubjectIds.includes(s.id);
                return (
                  <div
                    key={s.id}
                    className={`py-2.5 px-1.5 -mx-1.5 rounded-xl flex items-center justify-between gap-2 text-sm ${
                      isSelected ? 'bg-rose-500/8 dark:bg-rose-500/12' : ''
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={`Pilih mata pelajaran ${s.name}`}
                        checked={isSelected}
                        onChange={() => toggleId(setSelectedSubjectIds, s.id)}
                        className="w-4 h-4 rounded accent-rose-600 shrink-0 cursor-pointer"
                      />
                      <span className="truncate">
                        <span className="font-mono text-xs text-slate-500 mr-2">{s.code}</span>
                        <span className="font-medium">{s.name}</span>
                      </span>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-slate-500 dark:text-slate-400">{dept?.code || '-'}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onAskConfirm({
                            open: true,
                            title: `Hapus Mapel "${s.name}"?`,
                            description:
                              'Ujian yang terkait dengan mata pelajaran ini akan ikut terhapus permanen.',
                            variant: 'danger',
                            confirmLabel: 'Hapus',
                            onConfirm: () => handleDeleteSubject(s),
                          })
                        }
                        title="Hapus Mata Pelajaran"
                        aria-label={`Hapus Mata Pelajaran ${s.name}`}
                        className="w-8 h-8 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {masters.subjects.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada data mata pelajaran.
                </p>
              )}
            </div>
          </div>

          {/* Tahun Pelajaran */}
          <div className="rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Calendar className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Tahun Pelajaran</h3>
              </div>
              {masters.academicYears.length > 0 && (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua tahun pelajaran"
                      checked={
                        masters.academicYears.length > 0 &&
                        masters.academicYears.every((ay) => selectedYearIds.includes(ay.id))
                      }
                      onChange={() =>
                        toggleVisibleIds(
                          selectedYearIds,
                          masters.academicYears.map((ay) => ay.id),
                          setSelectedYearIds
                        )
                      }
                      className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                    />
                    <span>Pilih</span>
                  </label>
                  {selectedYearIds.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus ${selectedYearIds.length} tahun pelajaran terpilih?`,
                          description:
                            'Ujian pada tahun pelajaran terpilih akan ikut terhapus permanen. Jika tahun aktif dihapus, tahun tersisa pertama akan diaktifkan otomatis.',
                          variant: 'danger',
                          confirmLabel: 'Hapus',
                          onConfirm: () => handleBulkDeleteAcademicYears(),
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus ({selectedYearIds.length})</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <form onSubmit={handleAddAcademicYear} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="2026/2027"
                value={ayForm.yearLabel}
                onChange={(e) => setAyForm({ ...ayForm, yearLabel: e.target.value })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <select
                value={ayForm.semester}
                onChange={(e) => setAyForm({ ...ayForm, semester: e.target.value as 'Ganjil' | 'Genap' })}
                className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
              <button
                type="submit"
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </form>
            <div className="mt-4 divide-y divide-slate-200/60 dark:divide-white/10">
              {masters.academicYears.map((ay) => {
                const isSelected = selectedYearIds.includes(ay.id);
                return (
                  <div
                    key={ay.id}
                    className={`py-2.5 px-1.5 -mx-1.5 rounded-xl flex items-center justify-between gap-2 text-sm ${
                      isSelected ? 'bg-rose-500/8 dark:bg-rose-500/12' : ''
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={`Pilih tahun pelajaran ${ay.yearLabel} ${ay.semester}`}
                        checked={isSelected}
                        onChange={() => toggleId(setSelectedYearIds, ay.id)}
                        className="w-4 h-4 rounded accent-rose-600 shrink-0 cursor-pointer"
                      />
                      <span className="truncate">
                        <span className="font-mono font-bold">{ay.yearLabel}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span>{ay.semester}</span>
                      </span>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      {ay.isActive ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Aktif</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleActivateYear(ay.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-xl ios-glass-subtle hover:bg-white/80 dark:hover:bg-white/10 ios-press"
                        >
                          Aktifkan
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onAskConfirm({
                            open: true,
                            title: `Hapus Tahun Pelajaran "${ay.yearLabel} · ${ay.semester}"?`,
                            description:
                              'Ujian pada tahun pelajaran ini akan ikut terhapus permanen.',
                            variant: 'danger',
                            confirmLabel: 'Hapus',
                            onConfirm: () => handleDeleteAcademicYear(ay),
                          })
                        }
                        title="Hapus Tahun Pelajaran"
                        aria-label={`Hapus Tahun Pelajaran ${ay.yearLabel} ${ay.semester}`}
                        className="w-8 h-8 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
              {masters.academicYears.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada data tahun pelajaran.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI SETTINGS TAB */}
      {activeTab === 'ai-config' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Settings2 className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Mesin AI &amp; Kuota</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Kunci API aman di server</p>
              </div>
            </div>

            <form onSubmit={handleSaveAiSettings} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Model Gemini
                </label>
                <select
                  value={aiForm.activeModel}
                  onChange={(e) =>
                    setAiForm({ ...aiForm, activeModel: e.target.value as AiSettings['activeModel'] })
                  }
                  className="w-full min-h-[44px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Akurat)</option>
                  <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (Cepat)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Batas Harian
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={10000}
                    value={aiForm.dailyRequestLimit}
                    onChange={(e) => setAiForm({ ...aiForm, dailyRequestLimit: Number(e.target.value) })}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Limit / Menit
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={aiForm.rateLimitPerMinute}
                    onChange={(e) => setAiForm({ ...aiForm, rateLimitPerMinute: Number(e.target.value) })}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                  />
                </div>
              </div>

              <label className="flex items-center gap-3 p-3.5 rounded-2xl ios-glass-subtle cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiForm.enablePromptInjectionGuard}
                  onChange={(e) => setAiForm({ ...aiForm, enablePromptInjectionGuard: e.target.checked })}
                  className="w-4 h-4 rounded text-sky-600"
                />
                <ShieldCheck className="w-4 h-4 text-teal-600 shrink-0" />
                <span className="text-xs font-semibold">Proteksi Anti Prompt-Injection</span>
              </label>

              <label className="flex items-center gap-3 p-3.5 rounded-2xl ios-glass-subtle cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiForm.autoGradeOnSubmit}
                  onChange={(e) => setAiForm({ ...aiForm, autoGradeOnSubmit: e.target.checked })}
                  className="w-4 h-4 rounded text-sky-600"
                />
                <Bot className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="text-xs font-semibold">Koreksi Otomatis Saat Dikumpulkan</span>
              </label>

              <button
                type="submit"
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
              >
                <Save className="w-4 h-4" />
                <span>Simpan</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  <Bot className="w-5 h-5" />
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Log API AI</h3>
              </div>
              {overview.aiUsageLogs.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedAiLogIds.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus ${selectedAiLogIds.length} log API AI terpilih?`,
                          description: 'Catatan pemakaian AI yang dipilih akan dihapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus Terpilih',
                          onConfirm: () => handleBulkDeleteAiLogs(),
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus ({selectedAiLogIds.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() =>
                      onAskConfirm({
                        open: true,
                        title: 'Kosongkan semua Log API AI?',
                        description:
                          'Seluruh riwayat pemakaian token & latensi AI akan dihapus permanen.',
                        variant: 'danger',
                        confirmLabel: 'Kosongkan',
                        onConfirm: () => handleClearAllAiLogs(),
                      })
                    }
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600/12 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20 ios-press disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Kosongkan</span>
                  </button>
                </div>
              )}
            </div>
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/10">
                  <tr>
                    <th className="pl-2 pr-1 py-2 w-8">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua log API AI"
                        checked={
                          overview.aiUsageLogs.length > 0 &&
                          overview.aiUsageLogs.every((l) => selectedAiLogIds.includes(l.id))
                        }
                        onChange={() =>
                          toggleVisibleIds(
                            selectedAiLogIds,
                            overview.aiUsageLogs.map((l) => l.id),
                            setSelectedAiLogIds
                          )
                        }
                        className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-2 py-2 font-semibold">Waktu</th>
                    <th className="px-2 py-2 font-semibold">Model</th>
                    <th className="px-2 py-2 font-semibold text-right">Token</th>
                    <th className="px-2 py-2 font-semibold text-right">Latensi</th>
                    <th className="px-2 py-2 font-semibold">Status</th>
                    <th className="px-2 py-2 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                  {overview.aiUsageLogs.map((log) => {
                    const isSelected = selectedAiLogIds.includes(log.id);
                    return (
                      <tr
                        key={log.id}
                        className={isSelected ? 'bg-rose-500/8 dark:bg-rose-500/12' : ''}
                      >
                        <td className="pl-2 pr-1 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Pilih log API AI ${log.id}`}
                            checked={isSelected}
                            onChange={() => toggleId(setSelectedAiLogIds, log.id)}
                            className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-2 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                            day: '2-digit',
                            month: 'short',
                          })}
                        </td>
                        <td className="px-2 py-2">{log.model}</td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">{log.totalTokens}</td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums">{log.durationMs}ms</td>
                        <td className="px-2 py-2 font-semibold">
                          {log.status === 'success' ? (
                            <span className="text-emerald-600 dark:text-emerald-400">OK</span>
                          ) : (
                            <span className="text-rose-600 dark:text-rose-400">Err</span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onAskConfirm({
                                open: true,
                                title: 'Hapus log API AI ini?',
                                description: 'Catatan pemakaian token dan latensi ini akan dihapus.',
                                variant: 'danger',
                                confirmLabel: 'Hapus',
                                onConfirm: () => handleDeleteAiLog(log.id),
                              })
                            }
                            title="Hapus Log AI"
                            aria-label="Hapus Log API AI"
                            className="w-7 h-7 rounded-lg ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 ios-press"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {overview.aiUsageLogs.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        Belum ada log pemakaian API AI.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SCHOOL PROFILE TAB */}
      {activeTab === 'school' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex items-center gap-2.5 mb-5">
              <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Building2 className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Identitas &amp; Landing Page Sekolah
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tampil pada halaman masuk, bilah atas, dan sidebar aplikasi
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveSchoolProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Nama Sekolah
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={schoolForm.schoolName}
                    onChange={(e) => setSchoolForm({ ...schoolForm, schoolName: e.target.value })}
                    placeholder="Contoh: SMKN 1 Nusantara"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-2xl ios-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Tagline / Keterangan Singkat
                </label>
                <div className="relative">
                  <Sparkles className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    maxLength={100}
                    value={schoolForm.schoolTagline}
                    onChange={(e) => setSchoolForm({ ...schoolForm, schoolTagline: e.target.value })}
                    placeholder="Contoh: SMK Pusat Keunggulan · Evaluasi Esai AI"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-2xl ios-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Alamat Sekolah
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <textarea
                    rows={2}
                    maxLength={220}
                    value={schoolForm.schoolAddress}
                    onChange={(e) => setSchoolForm({ ...schoolForm, schoolAddress: e.target.value })}
                    placeholder="Contoh: Jl. Merdeka No. 12, Bandung, Jawa Barat"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-2xl ios-input resize-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {/* Logo Upload Card */}
                <div className="rounded-2xl ios-glass-subtle p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Logo Sekolah
                    </span>
                    {schoolForm.logoUrl && (
                      <button
                        type="button"
                        onClick={() => setSchoolForm({ ...schoolForm, logoUrl: null })}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-16 h-16 rounded-2xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                      {schoolForm.logoUrl ? (
                        <img
                          src={schoolForm.logoUrl}
                          alt="Logo Sekolah"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain p-1.5"
                        />
                      ) : (
                        <GraduationCap className="w-7 h-7 text-sky-600 dark:text-sky-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <label className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-2xl ios-glass hover:bg-white/80 dark:hover:bg-white/10 cursor-pointer ios-press">
                        <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        <span>{uploadingAsset === 'logo' ? 'Mengunggah...' : 'Unggah Logo'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={uploadingAsset !== null}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleSchoolImageUpload('logo', f);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        PNG/WEBP transparan · maks 3 MB
                      </p>
                    </div>
                  </div>
                </div>

                {/* Landing Image Upload Card */}
                <div className="rounded-2xl ios-glass-subtle p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Gambar Landing Page
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSchoolForm({ ...schoolForm, landingImageUrl: DEFAULT_LANDING_HERO })
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Default</span>
                    </button>
                  </div>

                  <div className="h-16 w-full rounded-2xl overflow-hidden bg-slate-200/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-white/10">
                    {schoolForm.landingImageUrl ? (
                      <img
                        src={schoolForm.landingImageUrl}
                        alt="Preview Landing"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                        Tanpa gambar
                      </div>
                    )}
                  </div>

                  <label className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-2xl ios-glass hover:bg-white/80 dark:hover:bg-white/10 cursor-pointer ios-press">
                    <ImagePlus className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>
                      {uploadingAsset === 'landing' ? 'Mengunggah...' : 'Unggah Gambar Hero'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={uploadingAsset !== null}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleSchoolImageUpload('landing', f);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={savingSchool || uploadingAsset !== null}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingSchool ? 'Menyimpan...' : 'Simpan Profil Sekolah'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Live Landing Page Preview */}
          <div className="lg:col-span-5 rounded-3xl ios-glass overflow-hidden flex flex-col justify-between">
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center overflow-hidden shrink-0">
                    {schoolForm.logoUrl ? (
                      <img
                        src={schoolForm.logoUrl}
                        alt={schoolForm.schoolName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <GraduationCap className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {schoolForm.schoolName || 'Nama Sekolah'}
                    </p>
                    <p className="text-[11px] text-sky-600 dark:text-sky-400 truncate">
                      {schoolForm.schoolTagline || 'Evaluasi Esai AI'}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                  Pratinjau
                </span>
              </div>

              <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 rounded-2xl ios-glass-subtle p-3">
                <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {schoolForm.schoolAddress || 'Alamat sekolah belum diisi'}
                </span>
              </div>
            </div>

            <div className="relative h-56 w-full border-t border-white/40 dark:border-white/10 bg-slate-200/50 dark:bg-slate-900/50">
              {schoolForm.landingImageUrl ? (
                <img
                  src={schoolForm.landingImageUrl}
                  alt="Landing Hero Preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 dark:text-slate-400">
                  <GraduationCap className="w-8 h-8 mb-1 text-sky-600" />
                  <span className="text-xs font-semibold">{schoolForm.schoolName}</span>
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent p-4 flex items-center justify-between text-xs text-white/95">
                <span className="font-semibold truncate">{schoolForm.schoolName}</span>
                <span className="shrink-0">Landing Hero</span>
              </div>
            </div>
          </div>

          {/* Reset Admin Account Card */}
          <div className="lg:col-span-12 rounded-3xl ios-glass p-5 sm:p-6 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <span className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </span>
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Atur Ulang Akun Admin
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Kembalikan identitas Admin ke default (admin@sekolah.sch.id / ADM-001) dan terapkan kata sandi bawaan server (ADMIN_PASSCODE) atau aktivasi ulang.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setResetAdminConfirmText('');
                setResetAdminPassword('');
                setShowResetAdminModal(true);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-2xl bg-amber-600 hover:bg-amber-700 text-white ios-press whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Akun Admin</span>
            </button>
          </div>

          {/* Danger Zone: Wipe All Data */}
          <div className="lg:col-span-12 rounded-3xl ios-glass p-5 sm:p-6 border border-rose-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <span className="w-11 h-11 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </span>
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Hapus Semua Data Aplikasi
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Bersihkan seluruh akun guru, siswa, jurusan, kelas, ujian, soal, nilai, dan log untuk memulai data baru yang bersih.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setWipeConfirmText('');
                setWipePassword('');
                setWipeMode('keep_admin');
                setShowWipeModal(true);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-2xl bg-rose-600 hover:bg-rose-700 text-white ios-press whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span>Hapus Semua Data</span>
            </button>
          </div>
        </div>
      )}

      {/* LOGS TAB */}
      {activeTab === 'logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Activity className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Jejak Aktivitas</h3>
              </div>
              {overview.activityLogs.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua jejak aktivitas"
                      checked={
                        overview.activityLogs.length > 0 &&
                        overview.activityLogs.every((l) => selectedActivityLogIds.includes(l.id))
                      }
                      onChange={() =>
                        toggleVisibleIds(
                          selectedActivityLogIds,
                          overview.activityLogs.map((l) => l.id),
                          setSelectedActivityLogIds
                        )
                      }
                      className="w-4 h-4 rounded accent-rose-600 cursor-pointer"
                    />
                    <span>Pilih</span>
                  </label>
                  {selectedActivityLogIds.length > 0 && (
                    <button
                      type="button"
                      disabled={bulkDeleting}
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: `Hapus ${selectedActivityLogIds.length} jejak aktivitas terpilih?`,
                          description: 'Log aktivitas yang dipilih akan dihapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus',
                          onConfirm: () => handleBulkDeleteActivityLogs(),
                        })
                      }
                      className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white ios-press disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus ({selectedActivityLogIds.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() =>
                      onAskConfirm({
                        open: true,
                        title: 'Kosongkan semua Jejak Aktivitas?',
                        description: 'Seluruh catatan audit aktivitas sistem akan dihapus permanen.',
                        variant: 'danger',
                        confirmLabel: 'Kosongkan',
                        onConfirm: () => handleClearAllActivityLogs(),
                      })
                    }
                    className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-xl bg-rose-600/12 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20 ios-press disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Kosongkan</span>
                  </button>
                </div>
              )}
            </div>
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
              {overview.activityLogs.map((act) => {
                const isSelected = selectedActivityLogIds.includes(act.id);
                return (
                  <div
                    key={act.id}
                    className={`p-3 rounded-2xl flex items-start gap-2.5 ${
                      isSelected
                        ? 'bg-rose-500/10 border border-rose-500/25'
                        : 'ios-glass-subtle'
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Pilih aktivitas ${act.details}`}
                      checked={isSelected}
                      onChange={() => toggleId(setSelectedActivityLogIds, act.id)}
                      className="w-4 h-4 rounded accent-rose-600 mt-0.5 shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold truncate">
                          {act.userName} · {act.role}
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                          {new Date(act.createdAt).toLocaleTimeString('id-ID')}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{act.details}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onAskConfirm({
                          open: true,
                          title: 'Hapus log aktivitas ini?',
                          description: 'Catatan aktivitas ini akan dihapus permanen.',
                          variant: 'danger',
                          confirmLabel: 'Hapus',
                          onConfirm: () => handleDeleteActivityLog(act.id),
                        })
                      }
                      title="Hapus Log Aktivitas"
                      aria-label="Hapus Log Aktivitas"
                      className="w-8 h-8 rounded-xl ios-glass-subtle inline-flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-500/12 shrink-0 ios-press"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
              {overview.activityLogs.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada catatan jejak aktivitas.
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-3xl ios-glass p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2.5 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center">
                  <Database className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">19 Tabel Skema</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWipeConfirmText('');
                  setWipePassword('');
                  setWipeMode('keep_admin');
                  setShowWipeModal(true);
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-rose-600/12 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20 ios-press"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Semua Data</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[500px] overflow-y-auto pr-1">
              {SCHEMA_TABLES.map((tb, idx) => (
                <div key={tb.name} className="p-3 rounded-2xl ios-glass-subtle">
                  <p className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400">
                    {String(idx + 1).padStart(2, '0')}. {tb.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{tb.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CREATE USER MODAL */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-3xl ios-glass-bar p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Akun Baru</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Nama Lengkap"
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
                <input
                  type="text"
                  required
                  placeholder="NIS / NIP"
                  value={userForm.nisNip}
                  onChange={(e) => setUserForm({ ...userForm, nisNip: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="email"
                  required
                  placeholder="Email Sekolah"
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Kata Sandi (min. 6)"
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={userForm.roleName}
                  onChange={(e) => setUserForm({ ...userForm, roleName: e.target.value as RoleName })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="student">Siswa</option>
                  <option value="teacher">Guru</option>
                  <option value="admin">Admin</option>
                </select>
                <select
                  value={userForm.departmentId}
                  onChange={(e) => setUserForm({ ...userForm, departmentId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="">- Jurusan -</option>
                  {masters.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code}
                    </option>
                  ))}
                </select>
                {userForm.roleName === 'student' && (
                  <select
                    value={userForm.classId}
                    onChange={(e) => setUserForm({ ...userForm, classId: e.target.value })}
                    className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                  >
                    <option value="">- Kelas -</option>
                    {masters.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK IMPORT GURU & SISWA MODAL */}
      {showUserImportModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl ios-glass-bar p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Upload className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Unggah Data Guru &amp; Siswa
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Format Excel (.xlsx) atau CSV sesuai template
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowUserImportModal(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl ios-glass-subtle flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold">01. Unduh Template Guru &amp; Siswa</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadUserTemplate('xlsx')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl bg-emerald-600 text-white ios-press"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>XLSX</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadUserTemplate('csv')}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl ios-glass-subtle space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Kata Sandi Bawaan (jika kolom kata_sandi kosong)
                </label>
                <input
                  type="text"
                  minLength={6}
                  value={defaultUserPassword}
                  onChange={(e) => setDefaultUserPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full min-h-[40px] px-3 py-2 text-xs font-mono rounded-xl ios-input"
                />
              </div>

              <div className="p-4 rounded-2xl ios-glass-subtle flex flex-col justify-between gap-2">
                <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createMissingMasters}
                    onChange={(e) => setCreateMissingMasters(e.target.checked)}
                    className="w-4 h-4 rounded text-sky-600"
                  />
                  <span>Buat otomatis Jurusan &amp; Kelas jika belum terdaftar</span>
                </label>
                <label className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 text-white cursor-pointer ios-press">
                  <Upload className="w-4 h-4" />
                  <span className="truncate">{userImportFileName || '02. Pilih Berkas (.xlsx / .csv)'}</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleUserImportFileChange}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {userImportRows.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold tabular-nums">
                    Valid: {userImportRows.filter((r) => !r.error).length} · Error:{' '}
                    {userImportRows.filter((r) => r.error).length}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-2xl ios-input max-h-60 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-500 border-b border-slate-200/60 dark:border-white/10">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Nama</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">NIS/NIP</th>
                        <th className="px-3 py-2">Peran</th>
                        <th className="px-3 py-2">Jurusan / Kelas</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/50 dark:divide-white/10">
                      {userImportRows.map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-3 py-2 font-mono">{row.rowNumber}</td>
                          <td className="px-3 py-2 font-medium">{row.name || '-'}</td>
                          <td className="px-3 py-2">{row.email || '-'}</td>
                          <td className="px-3 py-2 font-mono">{row.nisNip || '-'}</td>
                          <td className="px-3 py-2">
                            {row.roleName === 'teacher' ? 'Guru' : row.roleName === 'student' ? 'Siswa' : '-'}
                          </td>
                          <td className="px-3 py-2">
                            {[row.departmentCode, row.className].filter(Boolean).join(' · ') || '-'}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            {row.error ? (
                              <span className="text-rose-600 dark:text-rose-400">{row.error}</span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400">OK</span>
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
                onClick={() => setShowUserImportModal(false)}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importingUsers || userImportRows.filter((r) => !r.error).length === 0}
                onClick={handleConfirmUserImport}
                className="min-h-[42px] px-5 py-2 text-xs font-semibold rounded-2xl bg-sky-600 text-white disabled:opacity-50 ios-press"
              >
                {importingUsers
                  ? 'Mengimpor...'
                  : `Impor (${userImportRows.filter((r) => !r.error).length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADMIN CREATE / EDIT EXAM MODAL */}
      {showAdminExamModal && masters && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-xl rounded-3xl ios-glass-bar p-5 sm:p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/60 dark:border-white/10">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingAdminExamId ? 'Ubah Ujian (Admin)' : 'Buat Ujian Baru (Admin)'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAdminExamModal(false);
                  setEditingAdminExamId(null);
                }}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAdminExam} className="mt-4 space-y-3">
              <input
                type="text"
                required
                placeholder="Nama Ujian"
                value={adminExamForm.title}
                onChange={(e) => setAdminExamForm({ ...adminExamForm, title: e.target.value })}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={adminExamForm.teacherId}
                  required
                  onChange={(e) => setAdminExamForm({ ...adminExamForm, teacherId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="">- Pilih Guru Pengampu -</option>
                  {overview.users
                    .filter((u) => (u.roleName === 'teacher' || u.roleName === 'admin') && u.isActive)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.roleDisplayName})
                      </option>
                    ))}
                </select>
                <select
                  value={adminExamForm.examType}
                  onChange={(e) =>
                    setAdminExamForm({ ...adminExamForm, examType: e.target.value as ExamType })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="Harian">Harian</option>
                  <option value="Sumatif">Sumatif</option>
                  <option value="PTS">PTS</option>
                  <option value="PAS">PAS</option>
                  <option value="Kompetensi">Kompetensi</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  required
                  value={adminExamForm.subjectId}
                  onChange={(e) => setAdminExamForm({ ...adminExamForm, subjectId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="">- Mata Pelajaran -</option>
                  {masters.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={adminExamForm.departmentId}
                  onChange={(e) =>
                    setAdminExamForm({ ...adminExamForm, departmentId: e.target.value })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="">- Jurusan -</option>
                  {masters.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} · {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  required
                  value={adminExamForm.classId}
                  onChange={(e) => setAdminExamForm({ ...adminExamForm, classId: e.target.value })}
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="">- Kelas -</option>
                  {masters.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={adminExamForm.academicYearId}
                  onChange={(e) =>
                    setAdminExamForm({ ...adminExamForm, academicYearId: e.target.value })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                >
                  <option value="">- Tahun Pelajaran -</option>
                  {masters.academicYears.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.yearLabel} ({a.semester})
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
                  value={adminExamForm.durationMinutes}
                  onChange={(e) =>
                    setAdminExamForm({ ...adminExamForm, durationMinutes: Number(e.target.value) })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="KKM"
                  value={adminExamForm.kkm}
                  onChange={(e) =>
                    setAdminExamForm({ ...adminExamForm, kkm: Number(e.target.value) })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-2xl ios-input"
                />
                <input
                  type="text"
                  placeholder="Token"
                  value={adminExamForm.tokenCode}
                  onChange={(e) =>
                    setAdminExamForm({ ...adminExamForm, tokenCode: e.target.value.toUpperCase() })
                  }
                  className="min-h-[42px] px-3 py-2 text-sm font-mono uppercase rounded-2xl ios-input"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={adminExamForm.useToken}
                    onChange={(e) =>
                      setAdminExamForm({ ...adminExamForm, useToken: e.target.checked })
                    }
                  />
                  <span>Wajibkan Token</span>
                </label>
                <select
                  value={adminExamForm.status}
                  onChange={(e) =>
                    setAdminExamForm({ ...adminExamForm, status: e.target.value as ExamStatus })
                  }
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-xl ios-input"
                >
                  <option value="draft">Draf</option>
                  <option value="published">Terjadwal</option>
                  <option value="ongoing">Berlangsung</option>
                  <option value="finished">Selesai</option>
                  <option value="results_published">Rilis Nilai</option>
                </select>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdminExamModal(false)}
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

      {/* WIPE ALL DATA CONFIRMATION MODAL */}
      {showWipeModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-3xl ios-glass-bar p-6 space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Hapus Semua Data Aplikasi
                  </h3>
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold">
                    Tindakan permanen · Tidak dapat dibatalkan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWipeModal(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleWipeAllData} className="space-y-3.5">
              <div className="space-y-2 text-xs">
                <label className="flex items-start gap-2.5 p-3 rounded-2xl ios-glass-subtle cursor-pointer">
                  <input
                    type="radio"
                    name="wipeMode"
                    checked={wipeMode === 'keep_admin'}
                    onChange={() => setWipeMode('keep_admin')}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      Kosongkan Data (Pertahankan Admin &amp; Profil Sekolah)
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      Menghapus semua guru, siswa, jurusan, kelas, mapel, ujian, soal, gambar soal, nilai, dan log tanpa mengeluarkan akun Anda.
                    </p>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 p-3 rounded-2xl ios-glass-subtle cursor-pointer">
                  <input
                    type="radio"
                    name="wipeMode"
                    checked={wipeMode === 'factory_reset'}
                    onChange={() => setWipeMode('factory_reset')}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      Reset Total Pabrik (Termasuk Profil Sekolah &amp; Keluar)
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      Menghapus seluruh data, media sekolah, dan mengembalikan aplikasi ke halaman aktivasi awal.
                    </p>
                  </div>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Ketik <span className="font-mono text-rose-600 dark:text-rose-400">HAPUS SEMUA</span> untuk konfirmasi
                </label>
                <input
                  type="text"
                  required
                  value={wipeConfirmText}
                  onChange={(e) => setWipeConfirmText(e.target.value)}
                  placeholder="HAPUS SEMUA"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono uppercase rounded-2xl ios-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Kata Sandi Administrator
                </label>
                <input
                  type="password"
                  required
                  value={wipePassword}
                  onChange={(e) => setWipePassword(e.target.value)}
                  placeholder="Masukkan kata sandi Anda"
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowWipeModal(false)}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={wiping || wipeConfirmText.trim().toUpperCase() !== 'HAPUS SEMUA' || !wipePassword}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-2xl bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 ios-press"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{wiping ? 'Menghapus...' : 'Hapus Semua Data'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET ADMIN ACCOUNT MODAL */}
      {showResetAdminModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-md p-3 sm:p-4">
          <div className="w-full max-w-lg rounded-3xl ios-glass-bar p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <RotateCcw className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Atur Ulang Akun Admin
                  </h3>
                  <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
                    Sesi saat ini akan keluar setelah diatur ulang
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowResetAdminModal(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl ios-glass-subtle text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p>
                Identitas Admin dikembalikan ke <span className="font-mono font-semibold text-slate-900 dark:text-white">admin@sekolah.sch.id</span> (NIP: <span className="font-mono font-semibold text-slate-900 dark:text-white">ADM-001</span>).
              </p>
              <p>
                Kata sandi akan menggunakan <span className="font-mono font-semibold text-slate-900 dark:text-white">ADMIN_PASSCODE</span> dari server apabila tersedia, atau membuka kembali halaman aktivasi awal bila belum disetel.
              </p>
            </div>

            <form onSubmit={handleResetAdminAccount} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Ketik <span className="font-mono text-amber-600 dark:text-amber-400">RESET ADMIN</span> untuk konfirmasi
                </label>
                <input
                  type="text"
                  required
                  value={resetAdminConfirmText}
                  onChange={(e) => setResetAdminConfirmText(e.target.value)}
                  placeholder="RESET ADMIN"
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono uppercase rounded-2xl ios-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Kata Sandi Administrator Saat Ini
                </label>
                <input
                  type="password"
                  required
                  value={resetAdminPassword}
                  onChange={(e) => setResetAdminPassword(e.target.value)}
                  placeholder="Masukkan kata sandi saat ini"
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-2xl ios-input"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowResetAdminModal(false)}
                  className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resettingAdmin || resetAdminConfirmText.trim().toUpperCase() !== 'RESET ADMIN' || !resetAdminPassword}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-2xl bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 ios-press"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{resettingAdmin ? 'Mengatur ulang...' : 'Reset Akun Admin'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PER-ACCOUNT CHANGE PASSWORD MODAL */}
      {passwordTargetUser && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-md p-3 sm:p-4"
          onClick={() => setPasswordTargetUser(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl ios-glass-bar p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    Ganti Kata Sandi
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {passwordTargetUser.name} · {passwordTargetUser.roleDisplayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasswordTargetUser(null)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-2xl ios-glass-subtle text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
              <span className="truncate font-mono">{passwordTargetUser.email}</span>
              <span className="font-mono shrink-0 text-slate-500">{passwordTargetUser.nisNip}</span>
            </div>

            <form onSubmit={handleChangeUserPassword} className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Kata Sandi Baru (min. 6 karakter)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const generated = generateTempPassword(10);
                      setChangeNewPassword(generated);
                      setChangeConfirmPassword(generated);
                      setShowChangePwdText(true);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Buat Acak</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showChangePwdText ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={changeNewPassword}
                    onChange={(e) => setChangeNewPassword(e.target.value)}
                    placeholder="Masukkan kata sandi baru"
                    className="w-full min-h-[42px] pl-3.5 pr-10 py-2 text-sm rounded-2xl ios-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowChangePwdText((v) => !v)}
                    aria-label={showChangePwdText ? 'Sembunyikan' : 'Tampilkan'}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white absolute right-1 top-1/2 -translate-y-1/2"
                  >
                    {showChangePwdText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Ulangi Kata Sandi Baru
                </label>
                <input
                  type={showChangePwdText ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={changeConfirmPassword}
                  onChange={(e) => setChangeConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang kata sandi baru"
                  className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-2xl ios-input"
                />
              </div>

              {changeNewPassword && changeConfirmPassword && changeNewPassword.trim() !== changeConfirmPassword.trim() && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  Konfirmasi kata sandi tidak cocok.
                </p>
              )}

              <div className="pt-2 flex items-center justify-between gap-2">
                {changeNewPassword ? (
                  <button
                    type="button"
                    onClick={() => void handleCopyText(changeNewPassword, 'Kata sandi')}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin</span>
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPasswordTargetUser(null)}
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={
                      savingPassword ||
                      changeNewPassword.trim().length < 6 ||
                      changeNewPassword.trim() !== changeConfirmPassword.trim()
                    }
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-50 ios-press"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingPassword ? 'Menyimpan...' : 'Simpan'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PER-ACCOUNT RESET MODAL */}
      {resetTargetUser && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-md p-3 sm:p-4"
          onClick={() => setResetTargetUser(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl ios-glass-bar p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/60 dark:border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                    Reset Akun
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {resetTargetUser.name} · {resetTargetUser.roleDisplayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetResultSummary ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-2 text-xs">
                  <p className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Akun {resetResultSummary.userName} berhasil direset</span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    Email: <span className="font-mono font-semibold text-slate-900 dark:text-white">{resetResultSummary.identifier}</span>
                  </p>
                  {resetResultSummary.usedEnvDefault ? (
                    <p className="text-slate-600 dark:text-slate-300">
                      Kata sandi dikembalikan ke <span className="font-mono font-semibold">ADMIN_PASSCODE</span> server.
                    </p>
                  ) : (
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl ios-input">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white select-all">
                        {resetResultSummary.newPassword}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(resetResultSummary.newPassword || '', 'Kata sandi baru')
                        }
                        className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-lg bg-sky-600 text-white ios-press shrink-0"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin</span>
                      </button>
                    </div>
                  )}
                  {resetResultSummary.clearedAttemptsCount > 0 && (
                    <p className="text-amber-700 dark:text-amber-300 font-medium">
                      {resetResultSummary.clearedAttemptsCount} riwayat pengerjaan ujian siswa telah dibersihkan.
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Status akun dipastikan aktif. Catat atau bagikan kata sandi ini sekarang karena tidak disimpan sebagai teks biasa di server.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  className="w-full min-h-[44px] px-4 py-2 text-xs font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 text-white ios-press"
                >
                  Selesai
                </button>
              </div>
            ) : (
              <form onSubmit={handleResetTargetUser} className="space-y-3.5">
                <div className="p-3 rounded-2xl ios-glass-subtle text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="truncate font-mono">{resetTargetUser.email}</span>
                  <span className="font-mono shrink-0 text-slate-500">{resetTargetUser.nisNip}</span>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Mereset akun akan mengaktifkan kembali akun (jika nonaktif) dan menerapkan kata sandi baru secara aman.
                </p>

                {resetTargetUser.roleName === 'admin' && (
                  <label className="flex items-start gap-2.5 p-3 rounded-2xl ios-glass-subtle cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={resetUserUseServerDefault}
                      onChange={(e) => setResetUserUseServerDefault(e.target.checked)}
                      className="mt-0.5 accent-amber-600"
                    />
                    <span className="text-slate-700 dark:text-slate-200">
                      Gunakan kata sandi bawaan server (<span className="font-mono font-semibold">ADMIN_PASSCODE</span>) atau buka ulang aktivasi awal jika kosong.
                    </span>
                  </label>
                )}

                {(!resetUserUseServerDefault || resetTargetUser.roleName !== 'admin') && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Kata Sandi Sementara Baru
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetUserNewPassword(generateTempPassword(10));
                          setShowResetPwdText(true);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Acak Ulang</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showResetPwdText ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={resetUserNewPassword}
                        onChange={(e) => setResetUserNewPassword(e.target.value)}
                        placeholder="Minimal 6 karakter"
                        className="w-full min-h-[42px] pl-3.5 pr-10 py-2 font-mono text-sm rounded-2xl ios-input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPwdText((v) => !v)}
                        aria-label={showResetPwdText ? 'Sembunyikan' : 'Tampilkan'}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white absolute right-1 top-1/2 -translate-y-1/2"
                      >
                        {showResetPwdText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {resetTargetUser.roleName === 'student' && (
                  <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={resetUserClearAttempts}
                      onChange={(e) => setResetUserClearAttempts(e.target.checked)}
                      className="mt-0.5 accent-amber-600"
                    />
                    <span className="text-slate-700 dark:text-slate-200">
                      Hapus juga seluruh riwayat/sesi ujian aktif milik siswa ini agar dapat mengerjakan ulang dari awal.
                    </span>
                  </label>
                )}

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResetTargetUser(null)}
                    className="min-h-[42px] px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle ios-press"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={
                      resettingUser ||
                      ((!resetUserUseServerDefault || resetTargetUser.roleName !== 'admin') &&
                        resetUserNewPassword.trim().length < 6)
                    }
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-2xl bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 ios-press"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{resettingUser ? 'Mereset...' : 'Reset Akun'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
