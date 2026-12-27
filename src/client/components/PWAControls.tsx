import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA.ts';

export function PWAInstallButton({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Pasang Aplikasi"
        aria-label="Pasang Aplikasi"
        className={
          compact
            ? 'min-h-[40px] min-w-[40px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 rounded-2xl ios-liquid-chip text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-white/85 dark:hover:bg-white/15 ios-press whitespace-nowrap shrink-0'
            : 'min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-xs font-semibold text-white shadow-sm ios-press whitespace-nowrap shrink-0'
        }
      >
        {isIOS && !isInstallable ? (
          <Smartphone className="w-4 h-4 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isIOS && !isInstallable ? 'Pasang iOS' : 'Pasang App'}
        </span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-[28px] ios-liquid-modal p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="ios-install-title"
                    className="text-base font-bold text-slate-900 dark:text-white"
                  >
                    Pasang di iPhone / iPad
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Buka penuh seperti aplikasi bawaan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-500 dark:text-slate-300 ios-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-200">
              <li className="flex items-center gap-3 rounded-2xl ios-glass-subtle px-3.5 py-3">
                <span className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" />
                </span>
                <span>
                  Ketuk tombol <span className="font-semibold">Bagikan (Share)</span> di bilah Safari.
                </span>
              </li>
              <li className="flex items-center gap-3 rounded-2xl ios-glass-subtle px-3.5 py-3">
                <span className="w-8 h-8 rounded-xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <PlusSquare className="w-4 h-4" />
                </span>
                <span>
                  Pilih <span className="font-semibold">Tambahkan ke Layar Utama</span>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 text-sm font-semibold text-white ios-press"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 lg:bottom-4 left-3 right-3 sm:right-auto z-50 ios-liquid-bar rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200 border border-amber-400/40 no-print"
    >
      <span className="w-7 h-7 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
        <WifiOff className="w-4 h-4" />
      </span>
      <span className="truncate">Mode Offline — Menunggu koneksi internet</span>
    </div>
  );
}
