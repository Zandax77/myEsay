import React from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-[max(1rem,env(safe-area-inset-top))] right-3 left-3 sm:left-auto sm:right-4 z-50 flex flex-col gap-2.5 sm:max-w-sm w-auto sm:w-full pointer-events-none no-print"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
            ? AlertTriangle
            : Info;
        const iconTile =
          t.type === 'success'
            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            : t.type === 'error'
            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            : 'bg-sky-500/15 text-sky-600 dark:text-sky-400';

        return (
          <div
            key={t.id}
            className="pointer-events-auto ios-glass-bar flex items-start gap-3 rounded-2xl p-3.5"
          >
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconTile}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0 pt-0.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {t.title}
              </p>
              {t.message && (
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                  {t.message}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Tutup"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 ios-press"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  onConfirm: () => void | Promise<void>;
}

export function ConfirmModal({
  state,
  onClose,
}: {
  state: ConfirmDialogState | null;
  onClose: () => void;
}) {
  if (!state || !state.open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-md p-3 sm:p-4 no-print">
      <div className="w-full max-w-sm rounded-3xl ios-glass-bar p-6 text-center space-y-5">
        <div className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center bg-sky-500/12 dark:bg-sky-400/15">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center ${
              state.variant === 'danger'
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
            }`}
          >
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
            {state.title}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {state.description}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-2xl ios-glass-subtle text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800/80 ios-press"
          >
            {state.cancelLabel || 'Batal'}
          </button>
          <button
            type="button"
            onClick={async () => {
              onClose();
              await state.onConfirm();
            }}
            className={`min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-2xl text-white shadow-sm ios-press ${
              state.variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600'
            }`}
          >
            {state.confirmLabel || 'Lanjutkan'}
          </button>
        </div>
      </div>
    </div>
  );
}
