import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckSquare,
  Download,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  LogIn,
  Mail,
  Moon,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sun,
  Timer,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../api.ts';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA.ts';
import { PWAInstallButton } from './PWAControls.tsx';
import type { PublicUser, SchoolProfile } from '../../shared/types.ts';

interface AuthStatusResponse {
  bootstrapped: boolean;
  claimed: boolean;
  hasEnvAdminPasscode: boolean;
  schoolProfile?: SchoolProfile;
}

const READINESS_ITEMS = [
  { id: 'battery', label: 'Daya perangkat cukup atau terhubung charger' },
  { id: 'network', label: 'Koneksi internet stabil' },
  { id: 'focus', label: 'Notifikasi & aplikasi lain ditutup' },
  { id: 'token', label: 'Token ujian siap jika diperlukan' },
] as const;

const READINESS_STORAGE_KEY = 'evaluaai_exam_readiness_v1';

function getGreeting(hour: number): string {
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AuthScreen({
  darkMode,
  schoolProfile: initialSchoolProfile,
  onToggleDarkMode,
  onBackToLanding,
  onAuthenticated,
}: {
  darkMode: boolean;
  schoolProfile?: SchoolProfile;
  onToggleDarkMode: () => void;
  onBackToLanding?: () => void;
  onAuthenticated: (user: PublicUser) => void;
}) {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  // Live clock gadget state
  const [now, setNow] = useState(() => new Date());

  // Interactive mini-gadget dock state
  const [gadgetTab, setGadgetTab] = useState<'timer' | 'checklist'>('timer');
  const [timerPreset, setTimerPreset] = useState(5);
  const [timerSeconds, setTimerSeconds] = useState(5 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(READINESS_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const profile: SchoolProfile = status?.schoolProfile ??
    initialSchoolProfile ?? {
      schoolName: 'EvaluaAI',
      schoolTagline: 'Ujian Esai Berbasis AI',
      schoolAddress: '',
      logoUrl: null,
      landingImageUrl: '',
    };

  useEffect(() => {
    setLogoFailed(false);
  }, [profile.logoUrl]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    try {
      localStorage.setItem(READINESS_STORAGE_KEY, JSON.stringify(checkedItems));
    } catch {
      // Ignore storage errors in private browsing
    }
  }, [checkedItems]);

  const loadStatus = async () => {
    try {
      const data = await apiRequest<AuthStatusResponse>('/api/auth/status');
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat status portal.');
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ password: bootstrapPassword }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengaktifkan portal.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const selectPreset = (minutes: number) => {
    setTimerRunning(false);
    setTimerPreset(minutes);
    setTimerSeconds(minutes * 60);
  };

  const timeString = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const dateString = now.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const totalSeconds = timerPreset * 60;
  const progress = totalSeconds > 0 ? timerSeconds / totalSeconds : 0;
  const ringRadius = 30;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);

  const completedCount = READINESS_ITEMS.filter((item) => checkedItems[item.id]).length;

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col text-slate-900 dark:text-slate-100">
      {/* Minimalist Liquid Glass Header (3 zones) */}
      <div className="pt-safe-top px-3 sm:px-6 lg:px-8 sticky top-0 z-30">
        <header className="max-w-5xl mx-auto rounded-[22px] ios-liquid-bar px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                title="Kembali ke Beranda"
                aria-label="Kembali ke Beranda"
                className="w-10 h-10 rounded-2xl ios-liquid-chip flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white/85 dark:hover:bg-white/15 ios-press shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <span className="w-9 h-9 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 overflow-hidden">
              {profile.logoUrl && !logoFailed ? (
                <img
                  src={profile.logoUrl}
                  alt={profile.schoolName}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <GraduationCap className="w-5 h-5" />
              )}
            </span>
            <span className="text-sm sm:text-base font-bold tracking-tight font-display truncate">
              {profile.schoolName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              aria-label={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              className="w-10 h-10 rounded-2xl ios-liquid-chip flex items-center justify-center hover:bg-white/85 dark:hover:bg-white/15 ios-press"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4 text-sky-600" />
              )}
            </button>
          </div>
        </header>
      </div>

      {/* Main Minimalist Canvas — Login First on Mobile, Gadgets Left on Desktop */}
      <main className="flex-1 flex items-center justify-center px-3 sm:px-6 lg:px-8 py-6 sm:py-10 pb-safe">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
          {/* Login Card (Primary Focus) */}
          <section className="order-1 lg:order-2 lg:col-span-5 flex flex-col justify-center rounded-[30px] ios-glass p-6 sm:p-8">
            {!status ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-8 h-8 text-sky-500" />
                <span className="text-xs font-medium">Memuat portal...</span>
              </div>
            ) : !status.bootstrapped ? (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                      Aktivasi Portal
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Buat kata sandi Admin awal
                    </p>
                  </div>
                </div>

                <form onSubmit={handleBootstrap} className="space-y-4">
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={bootstrapPassword}
                      onChange={(e) => setBootstrapPassword(e.target.value)}
                      placeholder="Kata sandi (min. 6 karakter)"
                      className="w-full min-h-[48px] pl-10 pr-12 py-2.5 text-sm rounded-2xl ios-input text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/70"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-1 top-1/2 -translate-y-1/2"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {error && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white shadow-sm ios-press disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{loading ? 'Mengaktifkan...' : 'Aktifkan & Masuk'}</span>
                  </button>
                </form>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <LogIn className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                      Masuk Akun
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Email atau NIS / NIP
                    </p>
                  </div>
                </div>

                <form onSubmit={handleLogin} className="space-y-3.5">
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="Email atau NIS / NIP"
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 text-sm rounded-2xl ios-input text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/70"
                    />
                  </div>

                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Kata sandi"
                      className="w-full min-h-[48px] pl-10 pr-12 py-2.5 text-sm rounded-2xl ios-input text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/70"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-1 top-1/2 -translate-y-1/2"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {error && (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white shadow-sm ios-press disabled:opacity-50"
                  >
                    <span>{loading ? 'Memverifikasi...' : 'Masuk'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}
          </section>

          {/* Useful iOS Liquid Glass Gadgets Column */}
          <section className="order-2 lg:order-1 lg:col-span-7 flex flex-col gap-4 justify-between">
            {/* Gadget 1: Live Clock & Date */}
            <div className="rounded-[28px] ios-liquid-widget p-5 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                  {getGreeting(now.getHours())}
                </p>
                <p className="text-3xl sm:text-5xl font-bold tracking-tight font-display text-slate-900 dark:text-white tabular-nums leading-none">
                  {timeString}
                </p>
              </div>
              <div className="sm:text-right min-w-0">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {dateString}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {profile.schoolName}
                </p>
              </div>
            </div>

            {/* Gadget 2: Compact Dual Status Tiles */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="rounded-[24px] ios-liquid-widget p-4 flex items-center gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                    isOnline
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    Koneksi
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {isOnline ? 'Online' : 'Offline'}
                  </p>
                </div>
              </div>

              {isInstallable ? (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="rounded-[24px] ios-liquid-widget p-4 flex items-center gap-3 min-w-0 text-left hover:bg-white/75 dark:hover:bg-slate-800/60 ios-press"
                >
                  <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Download className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Aplikasi
                    </p>
                    <p className="text-sm font-bold text-sky-700 dark:text-sky-300 truncate">
                      Pasang App
                    </p>
                  </div>
                </button>
              ) : (
                <div className="rounded-[24px] ios-liquid-widget p-4 flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      Aplikasi
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {isInstalled ? 'Terpasang' : isIOS ? 'Siap iOS' : 'Siap PWA'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Gadget 3: Interactive Mini-Widget (Timer Fokus / Cek Kesiapan) */}
            <div className="rounded-[28px] ios-liquid-widget p-5 flex-1 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-2xl ios-glass-subtle">
                  <button
                    type="button"
                    onClick={() => setGadgetTab('timer')}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl ios-press whitespace-nowrap ${
                      gadgetTab === 'timer'
                        ? 'bg-sky-600 text-white shadow-sm dark:bg-sky-500'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Timer className="w-3.5 h-3.5" />
                    <span>Timer Fokus</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGadgetTab('checklist')}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl ios-press whitespace-nowrap ${
                      gadgetTab === 'checklist'
                        ? 'bg-sky-600 text-white shadow-sm dark:bg-sky-500'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Kesiapan</span>
                  </button>
                </div>

                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {gadgetTab === 'timer'
                    ? `${timerPreset} menit`
                    : `${completedCount}/${READINESS_ITEMS.length} siap`}
                </span>
              </div>

              {gadgetTab === 'timer' ? (
                <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
                      <svg className="w-20 h-20 -rotate-90" viewBox="0 0 76 76" aria-hidden="true">
                        <circle
                          cx="38"
                          cy="38"
                          r={ringRadius}
                          fill="none"
                          strokeWidth="6"
                          className="stroke-slate-300/60 dark:stroke-white/10"
                        />
                        <circle
                          cx="38"
                          cy="38"
                          r={ringRadius}
                          fill="none"
                          strokeWidth="6"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          className="stroke-sky-500 dark:stroke-sky-400 transition-[stroke-dashoffset] duration-300"
                        />
                      </svg>
                      <span className="absolute text-sm font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                        {formatCountdown(timerSeconds)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {[5, 15, 25].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => selectPreset(mins)}
                          className={`min-h-[38px] min-w-[44px] px-2.5 rounded-xl text-xs font-semibold tabular-nums ios-press ${
                            timerPreset === mins
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-400/40'
                              : 'ios-glass-subtle text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (timerSeconds === 0) setTimerSeconds(timerPreset * 60);
                        setTimerRunning((r) => !r);
                      }}
                      className="flex-1 sm:flex-none min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-xs font-semibold text-white ios-press whitespace-nowrap"
                    >
                      {timerRunning ? (
                        <>
                          <Pause className="w-4 h-4" />
                          <span>Jeda</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          <span>Mulai</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTimerRunning(false);
                        setTimerSeconds(timerPreset * 60);
                      }}
                      title="Reset Timer"
                      aria-label="Reset Timer"
                      className="w-[42px] h-[42px] rounded-2xl ios-glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-300 ios-press shrink-0"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {READINESS_ITEMS.map((item) => {
                    const checked = Boolean(checkedItems[item.id]);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() =>
                            setCheckedItems((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                          }
                          className={`w-full min-h-[46px] flex items-center gap-2.5 px-3 py-2 text-left rounded-2xl text-xs font-medium ios-press ${
                            checked
                              ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 border border-emerald-400/35'
                              : 'ios-glass-subtle text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 border ${
                              checked
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-slate-300 dark:border-white/25 bg-white/40 dark:bg-transparent'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <span className={checked ? 'line-through opacity-80' : ''}>
                            {item.label}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
