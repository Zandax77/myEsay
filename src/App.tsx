import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Lock,
  LogOut,
  Moon,
  Settings2,
  Sun,
  Users,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './client/api.ts';
import { AuthScreen } from './client/components/AuthScreen.tsx';
import { LandingPage } from './client/components/LandingPage.tsx';
import { AdminDashboard } from './client/components/AdminDashboard.tsx';
import { TeacherWorkspace } from './client/components/TeacherWorkspace.tsx';
import { StudentPortal } from './client/components/StudentPortal.tsx';
import {
  ConfirmModal,
  ToastContainer,
  type ConfirmDialogState,
  type ToastItem,
} from './client/components/ToastAndModal.tsx';
import { OfflineIndicator, PWAInstallButton } from './client/components/PWAControls.tsx';
import type { PublicUser, SchoolProfile } from './shared/types.ts';

interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { id: 'overview', label: 'Beranda', shortLabel: 'Utama', icon: LayoutDashboard },
  { id: 'users', label: 'Pengguna', shortLabel: 'Akun', icon: Users },
  { id: 'exams', label: 'Ujian', shortLabel: 'Ujian', icon: FileText },
  { id: 'masters', label: 'Master', shortLabel: 'Master', icon: BookOpen },
  { id: 'ai-config', label: 'AI Engine', shortLabel: 'AI', icon: Settings2 },
  { id: 'school', label: 'Sekolah', shortLabel: 'Sekolah', icon: Building2 },
  { id: 'logs', label: 'Audit Log', shortLabel: 'Log', icon: Activity },
];

const TEACHER_NAV: NavItem[] = [
  { id: 'overview', label: 'Beranda', shortLabel: 'Beranda', icon: LayoutDashboard },
  { id: 'materials', label: 'Bahan Belajar', shortLabel: 'Materi', icon: BookOpen },
  { id: 'builder', label: 'Bank Soal', shortLabel: 'Soal', icon: FileText },
  { id: 'verify', label: 'Koreksi AI', shortLabel: 'Koreksi', icon: ClipboardCheck },
  { id: 'reports', label: 'Laporan', shortLabel: 'Laporan', icon: BarChart3 },
];

const STUDENT_NAV: NavItem[] = [
  { id: 'overview', label: 'Beranda', shortLabel: 'Beranda', icon: LayoutDashboard },
  { id: 'materials', label: 'Materi', shortLabel: 'Materi', icon: BookOpen },
  { id: 'exams', label: 'Ujian', shortLabel: 'Ujian', icon: FileText },
  { id: 'results', label: 'Nilai', shortLabel: 'Nilai', icon: BarChart3 },
];

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [materialSubjectFilter, setMaterialSubjectFilter] = useState('');
  const [pendingGeneratorMaterialId, setPendingGeneratorMaterialId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [examLockActive, setExamLockActive] = useState(false);
  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile>({
    schoolName: 'EvaluaAI',
    schoolTagline: 'SMK & SMA · Evaluasi Esai AI',
    schoolAddress: 'Jl. Pendidikan No. 1, Indonesia',
    logoUrl: null,
    landingImageUrl: '/src/assets/images/school_exam_hero_1796698730484.jpg',
  });
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    apiRequest<{ schoolProfile: SchoolProfile }>('/api/school-profile')
      .then((res) => {
        if (active && res.schoolProfile) {
          setSchoolProfile(res.schoolProfile);
        }
      })
      .catch(() => {
        // Fallback to defaults if unreachable on initial render
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setLogoFailed(false);
    document.title = schoolProfile.schoolName
      ? `${schoolProfile.schoolName} — Evaluasi Esai AI`
      : 'EvaluaAI';
  }, [schoolProfile]);

  const notify = useCallback(
    (type: ToastItem['type'], title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const handleLogout = () => {
    setExamLockActive(false);
    setAuthToken(null);
    setUser(null);
    setShowLogin(true);
    setActiveTab('overview');
  };

  if (!user) {
    return (
      <>
        {showLogin ? (
          <AuthScreen
            darkMode={darkMode}
            schoolProfile={schoolProfile}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onBackToLanding={() => {
              setShowLogin(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAuthenticated={(loggedInUser) => {
              setUser(loggedInUser);
              setActiveTab('overview');
              notify('success', loggedInUser.name, loggedInUser.roleDisplayName);
            }}
          />
        ) : (
          <LandingPage
            darkMode={darkMode}
            schoolProfile={schoolProfile}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onEnterLogin={() => {
              setShowLogin(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}
        <OfflineIndicator />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const navItems =
    user.roleName === 'admin'
      ? ADMIN_NAV
      : user.roleName === 'teacher'
      ? TEACHER_NAV
      : STUDENT_NAV;

  const activeNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];
  const ActiveIcon = activeNav.icon;
  const isExamLocked = examLockActive && user.roleName === 'student';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row text-slate-900 dark:text-slate-100">
      {/* Desktop Floating Glass Sidebar */}
      {!isExamLocked && (
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 m-4 mr-0 rounded-3xl ios-glass no-print overflow-hidden sticky top-4 h-[calc(100vh-2rem)]">
          <div className="px-5 py-5 border-b border-slate-200/60 dark:border-white/10 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 overflow-hidden">
              {schoolProfile.logoUrl && !logoFailed ? (
                <img
                  src={schoolProfile.logoUrl}
                  alt={schoolProfile.schoolName}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <GraduationCap className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <span className="text-base font-bold tracking-tight font-display text-slate-900 dark:text-white block truncate">
                {schoolProfile.schoolName}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">
                {user.roleDisplayName}
              </span>
            </div>
          </div>

          <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-semibold rounded-2xl ios-press whitespace-nowrap ${
                    isActive
                      ? 'bg-sky-600 text-white shadow-sm dark:bg-sky-500'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-900/5 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-3.5 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0 px-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {user.name}
              </p>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {user.nisNip}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Keluar"
              aria-label="Keluar"
              className="w-10 h-10 rounded-2xl ios-glass-subtle text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 flex items-center justify-center shrink-0 ios-press"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact iOS Liquid Glass Floating Top Bar */}
        <div className="pt-safe-top px-3 lg:px-6 sticky top-0 z-30 no-print">
          <header className="rounded-[22px] ios-liquid-bar px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 lg:hidden overflow-hidden">
                {isExamLocked ? (
                  <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                ) : schoolProfile.logoUrl && !logoFailed ? (
                  <img
                    src={schoolProfile.logoUrl}
                    alt={schoolProfile.schoolName}
                    referrerPolicy="no-referrer"
                    onError={() => setLogoFailed(true)}
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <GraduationCap className="w-4 h-4" />
                )}
              </div>
              <div className="hidden lg:flex w-9 h-9 rounded-xl bg-sky-500/12 dark:bg-sky-400/15 text-sky-600 dark:text-sky-400 items-center justify-center shrink-0">
                {isExamLocked ? <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" /> : <ActiveIcon className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {isExamLocked ? 'Ujian Terkunci' : activeNav.label}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate lg:hidden">
                  {isExamLocked ? user.name : `${schoolProfile.schoolName} · ${user.name}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!isExamLocked && <PWAInstallButton compact />}
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
                aria-label={darkMode ? 'Mode Terang' : 'Mode Gelap'}
                className="w-10 h-10 rounded-xl ios-liquid-chip flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white/85 dark:hover:bg-white/15 ios-press"
              >
                {darkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-sky-600" />}
              </button>
              {!isExamLocked && (
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Keluar"
                  aria-label="Keluar"
                  className="lg:hidden w-10 h-10 rounded-xl ios-liquid-chip flex items-center justify-center text-rose-600 dark:text-rose-400 ios-press"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </header>
        </div>

        <main
          className={`flex-1 px-3 sm:px-6 lg:px-6 pt-5 max-w-7xl w-full mx-auto min-w-0 ${
            isExamLocked ? 'pb-8 pb-safe' : 'pb-28 lg:pb-8'
          }`}
        >
          {user.roleName === 'admin' && (
            <AdminDashboard
              activeTab={activeTab}
              darkMode={darkMode}
              onNotify={notify}
              onAskConfirm={setConfirmState}
              onSchoolProfileUpdated={setSchoolProfile}
              onForceLogout={handleLogout}
            />
          )}
          {user.roleName === 'teacher' && (
            <TeacherWorkspace
              activeTab={activeTab}
              darkMode={darkMode}
              onNotify={notify}
              onAskConfirm={setConfirmState}
              onNavigateTab={(tab, options) => {
                setActiveTab(tab);
                if (options?.generatorMaterialId) {
                  setPendingGeneratorMaterialId(options.generatorMaterialId);
                }
              }}
              pendingGeneratorMaterialId={pendingGeneratorMaterialId}
              onClearPendingGenerator={() => setPendingGeneratorMaterialId(null)}
            />
          )}
          {user.roleName === 'student' && (
            <StudentPortal
              user={user}
              activeTab={activeTab}
              darkMode={darkMode}
              onNotify={notify}
              onAskConfirm={setConfirmState}
              onExamLockChange={setExamLockActive}
              initialMaterialSubjectId={materialSubjectFilter}
              onOpenMaterials={(subjectId) => {
                setMaterialSubjectFilter(subjectId || '');
                setActiveTab('materials');
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile iOS Liquid Glass Bottom Tab Bar */}
      {!isExamLocked && (
        <nav
          aria-label="Navigasi Utama"
          className="fixed bottom-2.5 inset-x-3 z-40 lg:hidden rounded-[26px] ios-liquid-bar px-1.5 pt-1.5 pb-safe no-print"
        >
          {navItems.length > 5 ? (
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar snap-x snap-mandatory">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`min-h-[48px] min-w-[60px] flex-1 snap-start flex flex-col items-center justify-center rounded-2xl px-2 py-1 ios-press shrink-0 ${
                      isActive
                        ? 'bg-sky-600/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="mt-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap">
                      {item.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              className="grid gap-1"
              style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`min-h-[48px] flex flex-col items-center justify-center rounded-2xl px-1 py-1 ios-press ${
                      isActive
                        ? 'bg-sky-600/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="mt-0.5 text-[10px] font-semibold tracking-tight truncate max-w-full">
                      {item.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>
      )}

      <OfflineIndicator />
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      <ConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}
