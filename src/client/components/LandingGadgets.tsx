import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Pause,
  Play,
  Plus,
  RotateCcw,
  StickyNote,
  Timer,
  Trash2,
  Wifi,
  WifiOff,
  Wind,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA.ts';

const READINESS_STORAGE_KEY = 'evaluaai_exam_readiness_v1';
const SCRATCHPAD_STORAGE_KEY = 'evaluaai_landing_notes_v1';
const FOCUS_COUNT_STORAGE_KEY = 'evaluaai_focus_sessions_v1';

const READINESS_ITEMS = [
  { id: 'battery', label: 'Daya perangkat cukup atau terhubung charger' },
  { id: 'network', label: 'Koneksi internet stabil' },
  { id: 'focus', label: 'Notifikasi & aplikasi lain ditutup' },
  { id: 'token', label: 'Token ujian siap jika diperlukan' },
] as const;

const DAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;

interface CalcRow {
  id: number;
  weight: number;
  score: number;
}

function getGreeting(hour: number): string {
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

function formatTimerMMSS(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function playSoftChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.18);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.6);
  } catch {
    // Ignore autoplay restrictions gracefully
  }
}

function buildMonthGrid(year: number, monthIndex: number): Array<number | null> {
  const firstDay = new Date(year, monthIndex, 1);
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function getPredicate(pct: number, kkm: number): string {
  if (pct >= 90) return 'Sangat Baik';
  if (pct >= 80) return 'Baik';
  if (pct >= kkm) return 'Tuntas';
  return 'Perlu Remedial';
}

export function LandingGadgets({ schoolName }: { schoolName: string }) {
  // 1. Live Clock & Interactive Calendar
  const [now, setNow] = useState(() => new Date());
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const monthCells = useMemo(() => buildMonthGrid(calYear, calMonth), [calYear, calMonth]);
  const monthLabel = useMemo(
    () =>
      new Date(calYear, calMonth, 1).toLocaleDateString('id-ID', {
        month: 'long',
        year: 'numeric',
      }),
    [calYear, calMonth]
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const jumpToday = () => {
    const t = new Date();
    setCalYear(t.getFullYear());
    setCalMonth(t.getMonth());
  };

  const isViewingCurrentMonth =
    calYear === now.getFullYear() && calMonth === now.getMonth();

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

  // 2. Focus Timer & Breathing Exercise
  const [timerMode, setTimerMode] = useState<'focus' | 'break' | 'breath'>('focus');
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [customMinutes, setCustomMinutes] = useState('');
  const [completedSessions, setCompletedSessions] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(FOCUS_COUNT_STORAGE_KEY) || '0');
      return Number.isFinite(saved) && saved >= 0 ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [breathTick, setBreathTick] = useState(0); // 0..11 (4s inhale, 4s hold, 4s exhale)
  const [breathRunning, setBreathRunning] = useState(false);
  const lastModeMinutesRef = useRef(25);

  useEffect(() => {
    if (!timerRunning || timerMode === 'breath') return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playSoftChime();
          if (timerMode === 'focus') {
            setCompletedSessions((count) => {
              const next = count + 1;
              try {
                localStorage.setItem(FOCUS_COUNT_STORAGE_KEY, String(next));
              } catch {
                // Ignore storage errors
              }
              return next;
            });
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerMode]);

  useEffect(() => {
    if (!breathRunning || timerMode !== 'breath') return;
    const id = window.setInterval(() => {
      setBreathTick((t) => (t + 1) % 12);
    }, 1000);
    return () => window.clearInterval(id);
  }, [breathRunning, timerMode]);

  const switchTimerMode = (mode: 'focus' | 'break' | 'breath') => {
    setTimerRunning(false);
    setBreathRunning(false);
    setTimerMode(mode);
    if (mode === 'focus') {
      const mins = focusMinutes;
      lastModeMinutesRef.current = mins;
      setSecondsLeft(mins * 60);
    } else if (mode === 'break') {
      lastModeMinutesRef.current = 5;
      setSecondsLeft(5 * 60);
    } else {
      setBreathTick(0);
    }
  };

  const applyMinutes = (mins: number) => {
    const safe = Math.max(1, Math.min(120, Math.round(mins)));
    setTimerRunning(false);
    if (timerMode === 'focus') setFocusMinutes(safe);
    lastModeMinutesRef.current = safe;
    setSecondsLeft(safe * 60);
  };

  const totalTimerSec = Math.max(60, lastModeMinutesRef.current * 60);
  const timerProgress = secondsLeft / totalTimerSec;
  const ringR = 42;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc * (1 - Math.max(0, Math.min(1, timerProgress)));

  const breathPhase = breathTick < 4 ? 'Tarik Napas' : breathTick < 8 ? 'Tahan' : 'Hembuskan';
  const breathSec = 4 - (breathTick % 4);
  const breathScale =
    !breathRunning
      ? 'scale-100'
      : breathTick < 4
      ? 'scale-110'
      : breathTick < 8
      ? 'scale-110'
      : 'scale-90';

  // 3. Grade / KKM Calculator
  const [kkmValue, setKkmValue] = useState(75);
  const [calcRows, setCalcRows] = useState<CalcRow[]>([
    { id: 1, weight: 25, score: 22 },
    { id: 2, weight: 25, score: 20 },
    { id: 3, weight: 25, score: 18 },
    { id: 4, weight: 25, score: 20 },
  ]);

  const calcSummary = useMemo(() => {
    const totalWeight = calcRows.reduce((sum, r) => sum + Math.max(0, r.weight), 0);
    const totalScore = calcRows.reduce(
      (sum, r) => sum + Math.max(0, Math.min(Math.max(0, r.weight), r.score)),
      0
    );
    const pct = totalWeight > 0 ? Number(((totalScore / totalWeight) * 100).toFixed(1)) : 0;
    const minScoreNeeded = Number(((totalWeight * kkmValue) / 100).toFixed(1));
    const deficit = Number(Math.max(0, minScoreNeeded - totalScore).toFixed(1));
    return {
      totalWeight,
      totalScore: Number(totalScore.toFixed(1)),
      pct,
      minScoreNeeded,
      deficit,
      passed: totalWeight > 0 && pct >= kkmValue,
      predicate: getPredicate(pct, kkmValue),
    };
  }, [calcRows, kkmValue]);

  const addCalcRow = () => {
    if (calcRows.length >= 6) return;
    const nextId = (calcRows.reduce((m, r) => Math.max(m, r.id), 0) || 0) + 1;
    setCalcRows((prev) => [...prev, { id: nextId, weight: 20, score: 15 }]);
  };

  const removeCalcRow = (id: number) => {
    if (calcRows.length <= 1) return;
    setCalcRows((prev) => prev.filter((r) => r.id !== id));
  };

  const equalizeWeights = () => {
    const count = calcRows.length || 1;
    const base = Math.floor(100 / count);
    const rem = 100 - base * count;
    setCalcRows((prev) =>
      prev.map((row, idx) => {
        const w = base + (idx < rem ? 1 : 0);
        return { ...row, weight: w, score: Math.min(w, row.score) };
      })
    );
  };

  // 4. Readiness Checklist & Quick Scratchpad (localStorage)
  const [utilTab, setUtilTab] = useState<'checklist' | 'notes'>('checklist');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(READINESS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [notes, setNotes] = useState<string>(() => {
    try {
      return localStorage.getItem(SCRATCHPAD_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(READINESS_STORAGE_KEY, JSON.stringify(checkedItems));
    } catch {
      // Ignore storage errors
    }
  }, [checkedItems]);

  useEffect(() => {
    try {
      localStorage.setItem(SCRATCHPAD_STORAGE_KEY, notes);
    } catch {
      // Ignore storage errors
    }
  }, [notes]);

  const completedChecklist = READINESS_ITEMS.filter((item) => checkedItems[item.id]).length;
  const noteWordCount = notes.trim() ? notes.trim().split(/\s+/).length : 0;

  return (
    <section
      id="gadget"
      aria-label="Gadget Utilitas Ujian"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-5"
    >
      {/* Row 1: Clock + Calendar (5 cols) | Focus & Breathing Timer (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Gadget 1: Live Clock, Status & Mini Calendar */}
        <article className="lg:col-span-5 rounded-[30px] ios-liquid-widget p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-sky-600 dark:text-sky-400">
                {getGreeting(now.getHours())}
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                {isOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Offline</span>
                  </>
                )}
              </span>
            </div>

            <p className="text-4xl sm:text-5xl font-bold tracking-tight font-display text-slate-900 dark:text-white tabular-nums leading-none">
              {timeString}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              {dateString}
              <span className="mx-1.5 text-slate-400" aria-hidden="true">·</span>
              <span>{schoolName}</span>
            </p>
          </div>

          {/* Interactive Month Calendar */}
          <div className="pt-4 border-t border-slate-200/70 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarDays className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="text-sm font-bold text-slate-900 dark:text-white capitalize truncate">
                  {monthLabel}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!isViewingCurrentMonth && (
                  <button
                    type="button"
                    onClick={jumpToday}
                    className="min-h-[36px] px-2.5 text-xs font-semibold rounded-xl text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 ios-press whitespace-nowrap"
                  >
                    Hari ini
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Bulan sebelumnya"
                  className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-300 ios-press"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Bulan berikutnya"
                  className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-300 ios-press"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {DAY_HEADERS.map((d) => (
                <span
                  key={d}
                  className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 py-1"
                >
                  {d}
                </span>
              ))}
              {monthCells.map((day, idx) => {
                const isToday = isViewingCurrentMonth && day === now.getDate();
                const isWeekend = idx % 7 >= 5;
                return (
                  <span
                    key={`${calYear}-${calMonth}-${idx}`}
                    className={`h-8 flex items-center justify-center rounded-xl text-xs tabular-nums ${
                      day === null
                        ? ''
                        : isToday
                        ? 'bg-sky-600 dark:bg-sky-500 text-white font-bold shadow-sm'
                        : isWeekend
                        ? 'text-slate-400 dark:text-slate-500 font-medium'
                        : 'text-slate-700 dark:text-slate-200 font-medium'
                    }`}
                  >
                    {day ?? ''}
                  </span>
                );
              })}
            </div>
          </div>

          {isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-2xl ios-glass-subtle text-sky-700 dark:text-sky-300 ios-press"
            >
              <Download className="w-4 h-4" />
              <span>Pasang Aplikasi ke Perangkat</span>
            </button>
          )}
          {!isInstallable && (isInstalled || isIOS) && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isInstalled
                ? 'Aplikasi sudah terpasang di perangkat ini.'
                : 'Di Safari iOS: ketuk Bagikan lalu Tambah ke Layar Utama.'}
            </p>
          )}
        </article>

        {/* Gadget 2: Focus Timer, Break Timer & Guided Breathing */}
        <article className="lg:col-span-7 rounded-[30px] ios-liquid-widget p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-2xl ios-glass-subtle">
              {(
                [
                  { id: 'focus', label: 'Fokus', Icon: Timer },
                  { id: 'break', label: 'Istirahat', Icon: Pause },
                  { id: 'breath', label: 'Napas', Icon: Wind },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => switchTimerMode(id)}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl ios-press whitespace-nowrap shrink-0 ${
                    timerMode === id
                      ? 'bg-sky-600 dark:bg-sky-500 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {timerMode === 'breath'
                ? 'Pola 4-4-4 detik'
                : `${completedSessions} sesi selesai`}
            </span>
          </div>

          {timerMode === 'breath' ? (
            <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-8 py-4">
              <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
                <div
                  className={`absolute inset-0 rounded-full bg-teal-500/15 dark:bg-teal-400/20 border border-teal-500/30 transition-transform duration-1000 ease-out ${breathScale}`}
                />
                <div className="relative text-center space-y-0.5">
                  <p className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {breathRunning ? breathSec : '4'}
                  </p>
                  <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {breathRunning ? breathPhase : 'Siap'}
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-center sm:text-left max-w-xs">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold tracking-tight font-display text-slate-900 dark:text-white">
                    Atur Napas Sebelum Ujian
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Tarik napas 4 detik, tahan 4 detik, lalu hembuskan perlahan 4 detik untuk membantu fokus.
                  </p>
                </div>

                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    onClick={() => setBreathRunning((v) => !v)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-2xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-600 text-white ios-press whitespace-nowrap"
                  >
                    {breathRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{breathRunning ? 'Hentikan' : 'Mulai Latihan'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBreathRunning(false);
                      setBreathTick(0);
                    }}
                    aria-label="Reset latihan napas"
                    className="w-11 h-11 rounded-2xl ios-glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-300 ios-press"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col sm:flex-row items-center justify-between gap-6 py-2">
              <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r={ringR}
                    fill="none"
                    strokeWidth="7"
                    className="stroke-slate-300/60 dark:stroke-white/10"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={ringR}
                    fill="none"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    className={`transition-[stroke-dashoffset] duration-300 ${
                      timerMode === 'break'
                        ? 'stroke-teal-500 dark:stroke-teal-400'
                        : 'stroke-sky-500 dark:stroke-sky-400'
                    }`}
                  />
                </svg>
                <div className="absolute text-center">
                  <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatTimerMMSS(secondsLeft)}
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {timerMode === 'break' ? 'Istirahat' : 'Fokus'}
                  </p>
                </div>
              </div>

              <div className="flex-1 w-full space-y-4">
                <div className="space-y-1 text-center sm:text-left">
                  <h2 className="text-lg font-bold tracking-tight font-display text-slate-900 dark:text-white">
                    {timerMode === 'break' ? 'Waktu Jeda Singkat' : 'Timer Belajar & Latihan'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                    Atur durasi cepat untuk latihan esai, membaca materi, atau istirahat mata.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  {(timerMode === 'break' ? [5, 10, 15] : [15, 25, 45]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => applyMinutes(m)}
                      className={`min-h-[40px] min-w-[52px] px-3 rounded-xl text-xs font-semibold tabular-nums ios-press ${
                        lastModeMinutesRef.current === m
                          ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-400/40'
                          : 'ios-glass-subtle text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const val = Number(customMinutes);
                      if (Number.isFinite(val) && val > 0) {
                        applyMinutes(val);
                        setCustomMinutes('');
                      }
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="number"
                      min={1}
                      max={120}
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(e.target.value)}
                      placeholder="Menit"
                      aria-label="Durasi kustom dalam menit"
                      className="w-20 min-h-[40px] px-2.5 text-xs font-mono tabular-nums rounded-xl ios-input text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/60"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] px-3 text-xs font-semibold rounded-xl ios-glass-subtle text-slate-700 dark:text-slate-200 ios-press whitespace-nowrap"
                    >
                      Set
                    </button>
                  </form>
                </div>

                <div className="flex items-center justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (secondsLeft === 0) setSecondsLeft(lastModeMinutesRef.current * 60);
                      setTimerRunning((r) => !r);
                    }}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white ios-press whitespace-nowrap"
                  >
                    {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{timerRunning ? 'Jeda' : secondsLeft === 0 ? 'Ulangi' : 'Mulai'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setSecondsLeft(lastModeMinutesRef.current * 60);
                    }}
                    aria-label="Reset timer"
                    className="w-11 h-11 rounded-2xl ios-glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-300 ios-press"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-200/70 dark:border-white/10">
            Timer tetap berjalan selama halaman terbuka; progres sesi tersimpan di perangkat ini.
          </p>
        </article>
      </div>

      {/* Row 2: Weighted Score & KKM Calculator (6 cols) | Readiness Checklist & Quick Notes (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Gadget 3: Kalkulator Skor & KKM */}
        <article className="lg:col-span-6 rounded-[30px] ios-liquid-widget p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Calculator className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
              <h2 className="text-base font-bold tracking-tight font-display text-slate-900 dark:text-white truncate">
                Kalkulator Skor &amp; KKM
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>KKM</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={kkmValue}
                  onChange={(e) =>
                    setKkmValue(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                  }
                  className="w-16 min-h-[38px] px-2 text-center font-mono tabular-nums text-xs rounded-xl ios-input text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/60"
                />
              </label>
              <button
                type="button"
                onClick={equalizeWeights}
                className="min-h-[38px] px-2.5 text-xs font-semibold rounded-xl ios-glass-subtle text-slate-700 dark:text-slate-200 ios-press whitespace-nowrap"
              >
                Ratakan
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span className="col-span-3">Soal</span>
              <span className="col-span-4 text-right">Bobot Maks</span>
              <span className="col-span-4 text-right">Skor</span>
              <span className="col-span-1" />
            </div>

            {calcRows.map((row, idx) => (
              <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-3 text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums px-1">
                  No. {idx + 1}
                </span>
                <div className="col-span-4">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={row.weight}
                    aria-label={`Bobot maksimal soal ${idx + 1}`}
                    onChange={(e) => {
                      const w = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setCalcRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, weight: w } : r))
                      );
                    }}
                    className="w-full min-h-[40px] px-2.5 text-right font-mono tabular-nums text-xs rounded-xl ios-input text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/60"
                  />
                </div>
                <div className="col-span-4">
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, row.weight)}
                    value={row.score}
                    aria-label={`Skor soal ${idx + 1}`}
                    onChange={(e) => {
                      const sc = Math.max(0, Math.min(Math.max(0, row.weight), Number(e.target.value) || 0));
                      setCalcRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, score: sc } : r))
                      );
                    }}
                    className="w-full min-h-[40px] px-2.5 text-right font-mono tabular-nums text-xs rounded-xl ios-input text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/60"
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={calcRows.length <= 1}
                    onClick={() => removeCalcRow(row.id)}
                    aria-label={`Hapus soal ${idx + 1}`}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-30 ios-press"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={calcRows.length >= 6}
              onClick={addCalcRow}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-xl ios-glass-subtle text-slate-700 dark:text-slate-200 disabled:opacity-40 ios-press whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Soal</span>
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Total bobot: {calcSummary.totalWeight}
            </span>
          </div>

          <div className="mt-auto pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nilai Akhir · {calcSummary.predicate}
              </p>
              <p
                className={`text-3xl font-bold font-mono tabular-nums leading-tight ${
                  calcSummary.passed
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {calcSummary.pct}
              </p>
            </div>
            <div className="text-right text-xs text-slate-600 dark:text-slate-300 tabular-nums space-y-0.5">
              <p>
                Skor: <span className="font-semibold text-slate-900 dark:text-white">{calcSummary.totalScore}/{calcSummary.totalWeight}</span>
              </p>
              <p>
                {calcSummary.passed
                  ? `Melampaui target KKM (${calcSummary.minScoreNeeded})`
                  : `Kurang ${calcSummary.deficit} poin menuju KKM`}
              </p>
            </div>
          </div>
        </article>

        {/* Gadget 4: Exam Readiness Checklist & Local Quick Notes */}
        <article className="lg:col-span-6 rounded-[30px] ios-liquid-widget p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-2xl ios-glass-subtle">
              <button
                type="button"
                onClick={() => setUtilTab('checklist')}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl ios-press whitespace-nowrap shrink-0 ${
                  utilTab === 'checklist'
                    ? 'bg-sky-600 dark:bg-sky-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Kesiapan</span>
              </button>
              <button
                type="button"
                onClick={() => setUtilTab('notes')}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl ios-press whitespace-nowrap shrink-0 ${
                  utilTab === 'notes'
                    ? 'bg-sky-600 dark:bg-sky-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>Catatan Cepat</span>
              </button>
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {utilTab === 'checklist'
                ? `${completedChecklist}/${READINESS_ITEMS.length} siap`
                : `${noteWordCount} kata`}
            </span>
          </div>

          {utilTab === 'checklist' ? (
            <div className="flex-1 flex flex-col gap-3">
              <ul className="space-y-2">
                {READINESS_ITEMS.map((item) => {
                  const checked = Boolean(checkedItems[item.id]);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setCheckedItems((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        className={`w-full min-h-[48px] flex items-center gap-3 px-3.5 py-2.5 text-left rounded-2xl text-xs sm:text-sm font-medium ios-press ${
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

              <div className="mt-auto pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {completedChecklist === READINESS_ITEMS.length
                    ? 'Semua kesiapan sudah dicentang.'
                    : 'Daftar tersimpan otomatis hingga halaman login.'}
                </span>
                {completedChecklist > 0 && (
                  <button
                    type="button"
                    onClick={() => setCheckedItems({})}
                    className="font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-3">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={7}
                placeholder="Tulis pengingat jadwal ujian, ruang kelas, atau poin belajar di sini..."
                aria-label="Catatan cepat lokal"
                className="flex-1 w-full min-h-[196px] p-3.5 text-sm leading-relaxed rounded-2xl ios-input text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500/60"
              />
              <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Tersimpan pribadi di browser perangkat ini.</span>
                {notes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setNotes('')}
                    className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Bersihkan</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
