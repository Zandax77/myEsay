import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  GraduationCap,
  KeyRound,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import { PWAInstallButton } from './PWAControls.tsx';
import type { SchoolProfile } from '../../shared/types.ts';

const HERO_ILLUSTRATION = '/src/assets/images/illust_hero_rubric_1798372100713.jpg';

const FEATURE_TILES = [
  {
    id: 'ai',
    title: 'Koreksi Kunci & Rubrik',
    caption: 'Evaluasi teks terukur',
    image: '/src/assets/images/illust_key_rubric_1798372099956.jpg',
    span: 'lg:col-span-7',
    aspect: 'aspect-[16/10] sm:aspect-[16/9] lg:aspect-[16/9]',
    Icon: KeyRound,
    tint: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
  },
  {
    id: 'shield',
    title: 'Ruang Ujian Aman',
    caption: 'Layar penuh & anti-salin',
    image: '/src/assets/images/illust_exam_shield_1798371415307.jpg',
    span: 'lg:col-span-5',
    aspect: 'aspect-[4/3] lg:aspect-[16/12]',
    Icon: ShieldCheck,
    tint: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
  },
  {
    id: 'verify',
    title: 'Verifikasi & Laporan',
    caption: 'Kendali akhir di tangan guru',
    image: '/src/assets/images/illust_teacher_verify_1798371417143.jpg',
    span: 'lg:col-span-5',
    aspect: 'aspect-[4/3] lg:aspect-[16/12]',
    Icon: BarChart3,
    tint: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'pwa',
    title: 'Siap HP & Laptop',
    caption: 'Pasang cepat sebagai aplikasi',
    image: '/src/assets/images/illust_mobile_pwa_1798371416192.jpg',
    span: 'lg:col-span-7',
    aspect: 'aspect-[16/10] sm:aspect-[16/9] lg:aspect-[16/9]',
    Icon: Smartphone,
    tint: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
  },
] as const;

const FLOW_STEPS = [
  { num: '01', label: 'Soal & Kunci' },
  { num: '02', label: 'Ujian' },
  { num: '03', label: 'Koreksi AI' },
  { num: '04', label: 'Rilis Nilai' },
] as const;

function GlassIllustration({
  src,
  alt,
  className,
  fallbackIcon: FallbackIcon,
  fallbackTint,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackIcon: React.ComponentType<{ className?: string }>;
  fallbackTint: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center bg-gradient-to-br from-sky-100/80 via-white/60 to-teal-100/80 dark:from-slate-800/80 dark:via-slate-900/60 dark:to-sky-950/60 ${className ?? ''}`}
      >
        <div className={`w-16 h-16 rounded-3xl flex items-center justify-center ${fallbackTint}`}>
          <FallbackIcon className="w-8 h-8" />
        </div>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] dark:brightness-90 dark:contrast-105 ${className ?? ''}`}
    />
  );
}

export function LandingPage({
  darkMode,
  schoolProfile,
  onToggleDarkMode,
  onEnterLogin,
}: {
  darkMode: boolean;
  schoolProfile: SchoolProfile;
  onToggleDarkMode: () => void;
  onEnterLogin: () => void;
}) {
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [schoolProfile.logoUrl]);

  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col text-slate-900 dark:text-slate-100">
      {/* Minimalist Liquid Glass Header */}
      <div className="pt-safe-top px-3 sm:px-6 lg:px-8 sticky top-0 z-30">
        <header className="max-w-6xl mx-auto rounded-[22px] ios-liquid-bar px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#beranda"
            className="flex items-center gap-2.5 min-w-0 whitespace-nowrap shrink-0"
          >
            <span className="w-9 h-9 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 overflow-hidden">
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
            </span>
            <span className="text-sm sm:text-base font-bold tracking-tight font-display truncate">
              {schoolProfile.schoolName}
            </span>
          </a>

          <nav
            aria-label="Navigasi Halaman"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#fitur"
              className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              Fitur
            </a>
            <a
              href="#alur"
              className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              Alur
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              aria-label={darkMode ? 'Mode Terang' : 'Mode Gelap'}
              className="w-10 h-10 rounded-2xl ios-liquid-chip flex items-center justify-center hover:bg-white/85 dark:hover:bg-white/15 ios-press shrink-0"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-500" />
              ) : (
                <Moon className="w-4 h-4 text-sky-600" />
              )}
            </button>
            <button
              type="button"
              onClick={onEnterLogin}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white shadow-sm ios-press whitespace-nowrap shrink-0"
            >
              <span>Masuk</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </header>
      </div>

      <main className="flex-1">
        {/* Visual-First Minimalist Hero */}
        <section
          id="beranda"
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-14 pb-10 sm:pb-16"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-5 text-center lg:text-left">
              <h1 className="text-[clamp(2.4rem,4.8vw,3.75rem)] font-bold tracking-tight font-display text-slate-900 dark:text-white leading-[1.06] [text-wrap:balance]">
                Ujian Esai Cerdas
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
                Koreksi AI · Kunci Jawaban · Verifikasi Guru
              </p>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
                <button
                  type="button"
                  onClick={onEnterLogin}
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white shadow-sm ios-press whitespace-nowrap"
                >
                  <span>Masuk Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <PWAInstallButton />
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="group rounded-[32px] ios-glass p-2.5 sm:p-3 overflow-hidden">
                <div className="aspect-[16/9] rounded-[24px] overflow-hidden bg-[#eaf0f8] dark:bg-slate-900">
                  <GlassIllustration
                    src={HERO_ILLUSTRATION}
                    alt="Ilustrasi koreksi esai berdasarkan kunci jawaban dan rubrik"
                    fallbackIcon={KeyRound}
                    fallbackTint="bg-sky-500/15 text-sky-600 dark:text-sky-400"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Minimal Illustration-First Bento Grid */}
        <section
          id="fitur"
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 sm:gap-5">
            {FEATURE_TILES.map((tile) => (
              <article
                key={tile.id}
                className={`group ${tile.span} rounded-[30px] ios-liquid-widget p-2.5 sm:p-3 flex flex-col gap-3 overflow-hidden`}
              >
                <div className={`w-full ${tile.aspect} rounded-[22px] overflow-hidden bg-[#eaf0f8] dark:bg-slate-900`}>
                  <GlassIllustration
                    src={tile.image}
                    alt={tile.title}
                    fallbackIcon={tile.Icon}
                    fallbackTint={tile.tint}
                  />
                </div>
                <div className="px-2.5 pb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-3">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight font-display text-slate-900 dark:text-white truncate">
                    {tile.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-right truncate">
                    {tile.caption}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Compact 4-Step Visual Flow Strip */}
        <section
          id="alur"
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14"
        >
          <div className="rounded-[30px] ios-glass px-6 sm:px-8 py-6 sm:py-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-8 flex-1">
              {FLOW_STEPS.map((step) => (
                <div key={step.num} className="space-y-1">
                  <span className="text-xs font-mono font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                    {step.num}
                  </span>
                  <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {step.label}
                  </p>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onEnterLogin}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white shadow-sm ios-press whitespace-nowrap shrink-0"
            >
              <span>Mulai</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="pb-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
              {schoolProfile.schoolName}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{year}</span>
          </div>
          <button
            type="button"
            onClick={onEnterLogin}
            className="font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
          >
            Masuk
          </button>
        </div>
      </footer>
    </div>
  );
}
