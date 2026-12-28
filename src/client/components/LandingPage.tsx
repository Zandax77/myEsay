import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  GraduationCap,
  KeyRound,
  Moon,
  Sun,
} from 'lucide-react';
import { PWAInstallButton } from './PWAControls.tsx';
import { LandingGadgets } from './LandingGadgets.tsx';
import type { SchoolProfile } from '../../shared/types.ts';

const HERO_ILLUSTRATION = '/src/assets/images/illust_hero_rubric_1798372100713.jpg';

function GlassIllustration({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center bg-gradient-to-br from-sky-100/80 via-white/60 to-teal-100/80 dark:from-slate-800/80 dark:via-slate-900/60 dark:to-sky-950/60 ${className ?? ''}`}
      >
        <div className="w-16 h-16 rounded-3xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
          <KeyRound className="w-8 h-8" />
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
      className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02] dark:brightness-90 dark:contrast-105 ${className ?? ''}`}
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
      {/* Minimalist Liquid Glass Header (3 zones) */}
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
              href="#beranda"
              className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              Beranda
            </a>
            <a
              href="#gadget"
              className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0"
            >
              Alat Bantu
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
        {/* Clean Minimal Hero */}
        <section
          id="beranda"
          className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-10 pb-6 sm:pb-10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-4 text-center lg:text-left">
              <h1 className="text-[clamp(2.25rem,4.5vw,3.5rem)] font-bold tracking-tight font-display text-slate-900 dark:text-white leading-[1.06] [text-wrap:balance]">
                {schoolProfile.schoolName || 'EvaluaAI'}
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
                {schoolProfile.schoolTagline || 'Portal ujian esai sekolah'}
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
                    alt={`Ilustrasi portal ujian ${schoolProfile.schoolName}`}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Utility Gadgets (replacing feature info cards) */}
        <LandingGadgets schoolName={schoolProfile.schoolName} />

        {/* Quiet Entry Callout */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pb-12">
          <div className="rounded-[28px] ios-glass px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Siap memulai sesi?
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Masuk menggunakan akun email atau NIS / NIP terdaftar.
              </p>
            </div>
            <button
              type="button"
              onClick={onEnterLogin}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-white shadow-sm ios-press whitespace-nowrap shrink-0"
            >
              <span>Masuk Sekarang</span>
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
