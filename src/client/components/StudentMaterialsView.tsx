import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Clock, Search, X } from 'lucide-react';
import type { EnrichedMaterial } from './MaterialsManager.tsx';

interface StudentMaterialsViewProps {
  materials: EnrichedMaterial[];
  initialSubjectId?: string;
}

function estimateReadingMinutes(charCount: number): number {
  const words = Math.max(1, Math.round(charCount / 6));
  return Math.max(1, Math.ceil(words / 180));
}

export function StudentMaterialsView({
  materials,
  initialSubjectId = '',
}: StudentMaterialsViewProps) {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId);
  const [reading, setReading] = useState<EnrichedMaterial | null>(null);

  useEffect(() => {
    setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);

  const subjectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of materials) {
      map.set(m.subjectId, m.subjectName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [materials]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (subjectFilter && m.subjectId !== subjectFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.subjectName.toLowerCase().includes(q) ||
        m.contentText.toLowerCase().includes(q)
      );
    });
  }, [materials, search, subjectFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, { subjectName: string; items: EnrichedMaterial[] }>();
    for (const m of filtered) {
      const existing = map.get(m.subjectId);
      if (existing) {
        existing.items.push(m);
      } else {
        map.set(m.subjectId, { subjectName: m.subjectName, items: [m] });
      }
    }
    return Array.from(map.entries()).map(([id, g]) => ({
      subjectId: id,
      subjectName: g.subjectName,
      items: g.items.sort((a, b) => a.chapterNumber - b.chapterNumber),
    }));
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div className="rounded-3xl ios-glass p-5 sm:p-6 flex items-start gap-3.5">
        <span className="w-11 h-11 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
          <BookOpen className="w-5 h-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight">
            Materi Belajar
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            {materials.length} bab dibagikan oleh guru untuk kelas Anda
          </p>
        </div>
      </div>

      <div className="rounded-3xl ios-glass p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul bab atau topik materi..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-2xl ios-input text-sm"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="sm:w-64 min-h-[44px] px-3.5 py-2.5 rounded-2xl ios-input text-sm"
        >
          <option value="">Semua Mata Pelajaran</option>
          {subjectOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-3xl ios-glass p-10 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Belum ada materi tersedia
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Guru belum membagikan bab materi untuk filter yang dipilih.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map((g) => (
            <section key={g.subjectId} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {g.subjectName}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {g.items.length} bab
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {g.items.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setReading(m)}
                    className="text-left rounded-3xl ios-glass p-5 flex flex-col gap-2.5 hover:bg-white/75 dark:hover:bg-white/10 transition ios-press"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="text-sky-700 dark:text-sky-300">
                        Bab {m.chapterNumber}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
                        <Clock className="w-3.5 h-3.5" />
                        {estimateReadingMinutes(m.charCount)} mnt baca
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                      {m.title}
                    </h4>
                    {m.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {m.description}
                      </p>
                    )}
                    <p className="mt-auto pt-2 text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                      Baca Bab →
                    </p>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Distraction-free iOS Liquid Glass Reader Modal */}
      {reading && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-md p-0 sm:p-4"
          onClick={() => setReading(null)}
        >
          <article
            className="w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl ios-liquid-modal overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                  {reading.subjectName} · Bab {reading.chapterNumber}
                </p>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-0.5 leading-snug">
                  {reading.title}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Guru: {reading.teacherName} · ±{estimateReadingMinutes(reading.charCount)} menit baca
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReading(null)}
                aria-label="Tutup Reader"
                className="w-10 h-10 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-600 dark:text-slate-200 ios-press shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </header>

            <div className="overflow-y-auto px-5 sm:px-8 py-6 pb-safe space-y-5">
              {reading.description && (
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pb-4 border-b border-slate-200/60 dark:border-white/10">
                  {reading.description}
                </p>
              )}
              <div className="text-[15px] sm:text-base leading-[1.85] text-slate-800 dark:text-slate-100 whitespace-pre-wrap max-w-[68ch]">
                {reading.contentText}
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
