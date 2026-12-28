import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { ConfirmDialogState, ToastItem } from './ToastAndModal.tsx';
import type { LearningMaterial, SchoolClass, Subject } from '../../shared/types.ts';

export interface EnrichedMaterial extends LearningMaterial {
  subjectName: string;
  className: string;
  teacherName: string;
  charCount: number;
}

interface MaterialsManagerProps {
  materials: EnrichedMaterial[];
  subjects: Subject[];
  classes: SchoolClass[];
  defaultSubjectId?: string;
  loading: boolean;
  onReload: () => Promise<void>;
  onNotify: (type: ToastItem['type'], title: string, message?: string) => void;
  onAskConfirm: (state: ConfirmDialogState) => void;
  onGenerateFromMaterial?: (materialId: string) => void;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas lokal.'));
    reader.readAsDataURL(file);
  });
}

const FILE_TYPE_LABEL: Record<LearningMaterial['sourceFileType'], string> = {
  text: 'Teks Manual',
  txt: 'TXT / CSV',
  md: 'Markdown',
  pdf: 'PDF Teks',
  docx: 'DOCX',
};

export function MaterialsManager({
  materials,
  subjects,
  classes,
  defaultSubjectId,
  loading,
  onReload,
  onNotify,
  onAskConfirm,
  onGenerateFromMaterial,
}: MaterialsManagerProps) {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EnrichedMaterial | null>(null);
  const [previewMaterial, setPreviewMaterial] = useState<EnrichedMaterial | null>(null);

  // Form states
  const [subjectId, setSubjectId] = useState('');
  const [classId, setClassId] = useState('');
  const [chapterNumber, setChapterNumber] = useState(1);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contentText, setContentText] = useState('');
  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [sourceFileType, setSourceFileType] = useState<LearningMaterial['sourceFileType']>('text');
  const [isPublishedToStudents, setIsPublishedToStudents] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const groupedBySubject = useMemo(() => {
    const map = new Map<string, { subjectName: string; items: EnrichedMaterial[] }>();
    for (const m of filtered) {
      const existing = map.get(m.subjectId);
      if (existing) {
        existing.items.push(m);
      } else {
        map.set(m.subjectId, { subjectName: m.subjectName, items: [m] });
      }
    }
    return Array.from(map.entries()).map(([id, group]) => ({
      subjectId: id,
      subjectName: group.subjectName,
      items: group.items.sort((a, b) => a.chapterNumber - b.chapterNumber),
    }));
  }, [filtered]);

  const openCreateModal = () => {
    const initialSubject = subjectFilter || defaultSubjectId || subjects[0]?.id || '';
    const maxChapter = materials
      .filter((m) => m.subjectId === initialSubject)
      .reduce((max, m) => Math.max(max, m.chapterNumber), 0);
    setEditing(null);
    setSubjectId(initialSubject);
    setClassId('');
    setChapterNumber(maxChapter + 1);
    setTitle('');
    setDescription('');
    setContentText('');
    setSourceFileName(null);
    setSourceFileType('text');
    setIsPublishedToStudents(true);
    setModalOpen(true);
  };

  const openEditModal = (m: EnrichedMaterial) => {
    setEditing(m);
    setSubjectId(m.subjectId);
    setClassId(m.classId || '');
    setChapterNumber(m.chapterNumber);
    setTitle(m.title);
    setDescription(m.description);
    setContentText(m.contentText);
    setSourceFileName(m.sourceFileName);
    setSourceFileType(m.sourceFileType);
    setIsPublishedToStudents(m.isPublishedToStudents);
    setModalOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      onNotify('error', 'Berkas terlalu besar', 'Ukuran berkas maksimal 5 MB.');
      return;
    }

    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.pdf') &&
      !lower.endsWith('.docx') &&
      !lower.endsWith('.txt') &&
      !lower.endsWith('.md') &&
      !lower.endsWith('.markdown') &&
      !lower.endsWith('.csv')
    ) {
      onNotify(
        'error',
        'Format belum didukung',
        'Gunakan PDF (teks), DOCX, TXT, MD, atau CSV.'
      );
      return;
    }

    setExtracting(true);
    try {
      const base64Data = await fileToBase64(file);
      const res = await apiRequest<{
        text: string;
        fileType: Exclude<LearningMaterial['sourceFileType'], 'text'>;
        truncated: boolean;
        charCount: number;
      }>('/api/materials/extract', {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });

      setContentText(res.text);
      setSourceFileName(file.name);
      setSourceFileType(res.fileType);
      if (!title.trim()) {
        const suggested = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        setTitle(suggested.slice(0, 120));
      }
      onNotify(
        res.truncated ? 'info' : 'success',
        'Teks berhasil diekstrak',
        res.truncated
          ? `${res.charCount.toLocaleString('id-ID')} karakter pertama dimuat (batas 60.000 karakter/bab).`
          : `${res.charCount.toLocaleString('id-ID')} karakter siap disimpan.`
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal membaca berkas',
        err instanceof Error ? err.message : 'Pastikan berkas tidak rusak atau berupa scan gambar.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectId) {
      onNotify('error', 'Mata pelajaran wajib dipilih');
      return;
    }
    if (title.trim().length < 3) {
      onNotify('error', 'Judul bab minimal 3 karakter');
      return;
    }
    if (contentText.trim().length < 30) {
      onNotify('error', 'Isi materi minimal 30 karakter');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        subjectId,
        classId: classId || null,
        chapterNumber: Math.max(1, Number(chapterNumber) || 1),
        title: title.trim(),
        description: description.trim(),
        contentText: contentText.trim(),
        sourceFileName,
        sourceFileType,
        isPublishedToStudents,
      };
      if (editing) {
        await apiRequest(`/api/materials/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Bab diperbarui', `Bab ${payload.chapterNumber}: ${payload.title}`);
      } else {
        await apiRequest('/api/materials', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onNotify('success', 'Bab ditambahkan', `Bab ${payload.chapterNumber}: ${payload.title}`);
      }
      setModalOpen(false);
      await onReload();
    } catch (err) {
      onNotify('error', 'Gagal menyimpan materi', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (m: EnrichedMaterial) => {
    setTogglingId(m.id);
    try {
      const next = !m.isPublishedToStudents;
      await apiRequest(`/api/materials/${m.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isPublishedToStudents: next }),
      });
      onNotify(
        'success',
        next ? 'Dibagikan ke siswa' : 'Disembunyikan dari siswa',
        `Bab ${m.chapterNumber}: ${m.title}`
      );
      await onReload();
    } catch (err) {
      onNotify('error', 'Gagal mengubah status', err instanceof Error ? err.message : undefined);
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (m: EnrichedMaterial) => {
    try {
      await apiRequest(`/api/materials/${m.id}`, { method: 'DELETE' });
      onNotify('success', 'Bab dihapus', `Bab ${m.chapterNumber}: ${m.title}`);
      await onReload();
    } catch (err) {
      onNotify('error', 'Gagal menghapus bab', err instanceof Error ? err.message : undefined);
    }
  };

  const publishedCount = materials.filter((m) => m.isPublishedToStudents).length;

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="rounded-3xl ios-glass p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-2xl bg-sky-500/15 dark:bg-sky-400/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight">
              Bahan Belajar per Bab
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              {materials.length} bab tersimpan · {publishedCount} dibagikan ke siswa · Mendukung PDF teks, DOCX, TXT &amp; MD
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm ios-press shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Bab</span>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-3xl ios-glass p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari judul bab, ringkasan, atau isi materi..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-2xl ios-input text-sm"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="sm:w-64 min-h-[44px] px-3.5 py-2.5 rounded-2xl ios-input text-sm"
        >
          <option value="">Semua Mata Pelajaran</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Material List */}
      {loading ? (
        <div className="rounded-3xl ios-glass p-10 text-center text-sm text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Memuat bahan belajar...</span>
        </div>
      ) : groupedBySubject.length === 0 ? (
        <div className="rounded-3xl ios-glass p-10 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto">
            <BookOpen className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Belum ada bab bahan belajar
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Unggah PDF teks, DOCX, TXT/MD, atau tempel ringkasan materi per bab agar bisa dipakai membuat soal otomatis dan dibagikan ke siswa.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold ios-press"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Bab Pertama</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedBySubject.map((group) => (
            <section key={group.subjectId} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  {group.subjectName}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {group.items.length} bab
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.items.map((m) => (
                  <article
                    key={m.id}
                    className="rounded-3xl ios-glass p-5 flex flex-col gap-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                          <span>Bab {m.chapterNumber}</span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            {m.className}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            {FILE_TYPE_LABEL[m.sourceFileType]}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-slate-900 dark:text-white mt-1 leading-snug">
                          {m.title}
                        </h4>
                      </div>
                      <button
                        type="button"
                        disabled={togglingId === m.id}
                        onClick={() => handleTogglePublish(m)}
                        title={
                          m.isPublishedToStudents
                            ? 'Tampil untuk siswa — klik untuk sembunyikan'
                            : 'Draf pribadi — klik untuk bagikan ke siswa'
                        }
                        className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 ios-press ${
                          m.isPublishedToStudents
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-900/5 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {m.isPublishedToStudents ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                        <span>{m.isPublishedToStudents ? 'Dibagikan' : 'Draf'}</span>
                      </button>
                    </div>

                    {m.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {m.description}
                      </p>
                    )}

                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>{m.charCount.toLocaleString('id-ID')} karakter</span>
                      {m.sourceFileName && (
                        <>
                          <span>·</span>
                          <span className="truncate max-w-[180px]">{m.sourceFileName}</span>
                        </>
                      )}
                    </div>

                    <div className="mt-auto pt-3 border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center gap-2">
                      {onGenerateFromMaterial && (
                        <button
                          type="button"
                          onClick={() => onGenerateFromMaterial(m.id)}
                          className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold ios-press"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Buat Soal AI</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewMaterial(m)}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl ios-glass-subtle text-xs font-semibold text-slate-700 dark:text-slate-200 ios-press"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Baca</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(m)}
                        title="Edit Bab"
                        aria-label="Edit Bab"
                        className="min-h-[40px] w-10 inline-flex items-center justify-center rounded-2xl ios-glass-subtle text-slate-700 dark:text-slate-200 ios-press"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onAskConfirm({
                            open: true,
                            title: `Hapus Bab ${m.chapterNumber}: "${m.title}"?`,
                            description:
                              'Soal yang sudah tersimpan di Bank Soal tidak ikut terhapus, namun bab ini tidak lagi tampil untuk siswa atau generator AI.',
                            confirmLabel: 'Hapus Bab',
                            variant: 'danger',
                            onConfirm: () => handleDelete(m),
                          })
                        }
                        title="Hapus Bab"
                        aria-label="Hapus Bab"
                        className="min-h-[40px] w-10 inline-flex items-center justify-center rounded-2xl ios-glass-subtle text-rose-600 dark:text-rose-400 ios-press"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Create / Edit Material Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl ios-liquid-modal overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {editing ? `Edit Bab ${editing.chapterNumber}` : 'Tambah Bab Bahan Belajar'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-500 dark:text-slate-300 ios-press"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Mata Pelajaran
                  </span>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl ios-input text-sm"
                  >
                    <option value="">Pilih Mata Pelajaran</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Nomor Bab
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={chapterNumber}
                    onChange={(e) => setChapterNumber(Math.max(1, Number(e.target.value) || 1))}
                    required
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl ios-input text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Judul Bab
                  </span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                    maxLength={140}
                    placeholder="Contoh: Normalisasi & Integritas Basis Data"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl ios-input text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Target Kelas (Opsional)
                  </span>
                  <select
                    value={classId}
                    onChange={(e) => setClassId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl ios-input text-sm"
                  >
                    <option value="">Semua Kelas</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Ringkasan Singkat (Opsional)
                </span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={400}
                  placeholder="Pokok bahasan utama pada bab ini..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl ios-input text-sm"
                />
              </label>

              {/* File Extract Bar */}
              <div className="rounded-2xl ios-glass-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Unggah Dokumen Materi (Maks. 5 MB)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {sourceFileName
                      ? `Sumber: ${sourceFileName} (${FILE_TYPE_LABEL[sourceFileType]})`
                      : 'PDF teks, DOCX, TXT, MD, atau CSV. Teks diekstrak aman di memori.'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.markdown,.csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/80 dark:bg-white/10 text-sky-700 dark:text-sky-300 text-xs font-semibold ios-press"
                  >
                    {extracting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileUp className="w-4 h-4" />
                    )}
                    <span>{extracting ? 'Membaca...' : 'Pilih Berkas'}</span>
                  </button>
                </div>
              </div>

              <label className="block space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Isi Teks Materi
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {contentText.length.toLocaleString('id-ID')} / 60.000
                  </span>
                </div>
                <textarea
                  rows={8}
                  value={contentText}
                  onChange={(e) => setContentText(e.target.value)}
                  required
                  maxLength={60000}
                  placeholder="Tempel teks bahan belajar atau unggah dokumen di atas..."
                  className="w-full px-3.5 py-3 rounded-2xl ios-input text-sm leading-relaxed"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-2xl ios-glass-subtle p-3.5 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Bagikan ke Siswa
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Siswa pada kelas target dapat membaca bab ini di tab Materi dan tautan remedial nilai.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={isPublishedToStudents}
                  onChange={(e) => setIsPublishedToStudents(e.target.checked)}
                  className="w-5 h-5 accent-sky-600 shrink-0"
                />
              </label>

              <div className="pt-2 pb-safe flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-2xl ios-glass-subtle text-sm font-semibold text-slate-700 dark:text-slate-200 ios-press"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || extracting}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold ios-press"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editing ? 'Simpan Perubahan' : 'Simpan Bab'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Reader Modal */}
      {previewMaterial && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setPreviewMaterial(null)}
        >
          <div
            className="w-full sm:max-w-3xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl ios-liquid-modal overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200/60 dark:border-white/10 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                  {previewMaterial.subjectName} · Bab {previewMaterial.chapterNumber} · {previewMaterial.className}
                </p>
                <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                  {previewMaterial.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                aria-label="Tutup"
                className="w-9 h-9 rounded-xl ios-glass-subtle flex items-center justify-center text-slate-500 dark:text-slate-300 ios-press shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 sm:p-6 pb-safe">
              {previewMaterial.description && (
                <p className="text-sm text-slate-600 dark:text-slate-300 italic mb-4 pb-4 border-b border-slate-200/60 dark:border-white/10">
                  {previewMaterial.description}
                </p>
              )}
              <div className="text-sm sm:text-[15px] leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap">
                {previewMaterial.contentText}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
