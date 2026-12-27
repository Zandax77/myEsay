import React, { useMemo, useState } from 'react';
import {
  Atom,
  Code2,
  CornerDownLeft,
  Globe,
  Indent,
  Search,
  Sigma,
  X,
} from 'lucide-react';

export type SymbolCategoryId = 'math' | 'science' | 'code' | 'general';

interface SymbolEntry {
  value: string;
  label: string;
  keywords: string;
}

interface SymbolCategory {
  id: SymbolCategoryId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tint: string;
  items: SymbolEntry[];
}

const SYMBOL_CATEGORIES: SymbolCategory[] = [
  {
    id: 'math',
    label: 'Matematika',
    icon: Sigma,
    tint: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    items: [
      { value: '±', label: 'Plus Minus', keywords: 'plus minus tambah kurang' },
      { value: '×', label: 'Kali', keywords: 'kali perkalian cross' },
      { value: '÷', label: 'Bagi', keywords: 'bagi pembagian' },
      { value: '·', label: 'Titik Kali (Dot)', keywords: 'dot perkalian titik vektor' },
      { value: '≠', label: 'Tidak Sama Dengan', keywords: 'tidak sama dengan not equal' },
      { value: '≈', label: 'Mendekati / Kira-kira', keywords: 'mendekati approx hampir sama' },
      { value: '≡', label: 'Kongruen / Identik', keywords: 'identik kongruen ekuivalen' },
      { value: '≤', label: 'Kurang Dari Sama Dengan', keywords: 'kurang dari sama dengan leq' },
      { value: '≥', label: 'Lebih Dari Sama Dengan', keywords: 'lebih dari sama dengan geq' },
      { value: '∝', label: 'Sebanding', keywords: 'sebanding proporsional' },
      { value: '∞', label: 'Tak Hingga', keywords: 'infinity tak hingga' },
      { value: '√', label: 'Akar Kuadrat', keywords: 'akar kuadrat sqrt' },
      { value: '∛', label: 'Akar Pangkat Tiga', keywords: 'akar pangkat tiga kubik' },
      { value: '²', label: 'Pangkat 2', keywords: 'kuadrat pangkat dua' },
      { value: '³', label: 'Pangkat 3', keywords: 'kubik pangkat tiga' },
      { value: 'ⁿ', label: 'Pangkat n', keywords: 'pangkat n eksponen' },
      { value: '⁻¹', label: 'Invers (-1)', keywords: 'invers pangkat min satu' },
      { value: '½', label: 'Setengah (1/2)', keywords: 'setengah pecahan' },
      { value: '⅓', label: 'Sepertiga (1/3)', keywords: 'sepertiga pecahan' },
      { value: '¼', label: 'Seperempat (1/4)', keywords: 'seperempat pecahan' },
      { value: '¾', label: 'Tiga Perempat (3/4)', keywords: 'tiga perempat pecahan' },
      { value: '∑', label: 'Sigma (Jumlah)', keywords: 'sigma jumlah deret' },
      { value: '∏', label: 'Pi Kapital (Perkalian)', keywords: 'produk perkalian deret' },
      { value: '∫', label: 'Integral', keywords: 'integral kalkulus' },
      { value: '∂', label: 'Turunan Parsial', keywords: 'parsial turunan diferensial' },
      { value: '∇', label: 'Nabla / Gradien', keywords: 'nabla gradien del vektor' },
      { value: 'Δ', label: 'Delta (Perubahan)', keywords: 'delta selisih perubahan' },
      { value: 'π', label: 'Pi', keywords: 'pi lingkaran' },
      { value: 'θ', label: 'Theta (Sudut)', keywords: 'theta sudut trigonometri' },
      { value: '°', label: 'Derajat', keywords: 'derajat sudut suhu' },
      { value: '∠', label: 'Sudut', keywords: 'sudut geometri' },
      { value: '⊥', label: 'Tegak Lurus', keywords: 'tegak lurus siku' },
      { value: '∥', label: 'Sejajar', keywords: 'sejajar paralel' },
      { value: '△', label: 'Segitiga', keywords: 'segitiga delta' },
      { value: '∈', label: 'Elemen / Anggota', keywords: 'anggota himpunan elemen' },
      { value: '∉', label: 'Bukan Anggota', keywords: 'bukan anggota himpunan' },
      { value: '⊂', label: 'Himpunan Bagian', keywords: 'subset himpunan bagian' },
      { value: '⊆', label: 'Subset Sama Dengan', keywords: 'subset himpunan' },
      { value: '∪', label: 'Gabungan (Union)', keywords: 'union gabungan himpunan' },
      { value: '∩', label: 'Irisan (Intersection)', keywords: 'irisan intersection himpunan' },
      { value: '∅', label: 'Himpunan Kosong', keywords: 'kosong himpunan null' },
      { value: '∀', label: 'Untuk Semua', keywords: 'untuk semua kuantor' },
      { value: '∃', label: 'Ada / Terdapat', keywords: 'terdapat ada kuantor' },
      { value: '∴', label: 'Jadi / Oleh Karena Itu', keywords: 'jadi oleh karena itu maka' },
      { value: '∵', label: 'Karena', keywords: 'karena sebab' },
      { value: '→', label: 'Panah Kanan / Menuju', keywords: 'panah limit fungsi menuju' },
    ],
  },
  {
    id: 'science',
    label: 'Fisika·Kimia',
    icon: Atom,
    tint: 'bg-teal-500/15 text-teal-600 dark:text-teal-400',
    items: [
      { value: 'α', label: 'Alpha', keywords: 'alpha alfa fisika sudut' },
      { value: 'β', label: 'Beta', keywords: 'beta radiasi' },
      { value: 'γ', label: 'Gamma', keywords: 'gamma sinar' },
      { value: 'δ', label: 'Delta Kecil', keywords: 'delta kecil' },
      { value: 'ε', label: 'Epsilon', keywords: 'epsilon permitivitas' },
      { value: 'η', label: 'Eta (Efisiensi)', keywords: 'eta efisiensi viskositas' },
      { value: 'λ', label: 'Lambda (Panjang Gelombang)', keywords: 'lambda gelombang' },
      { value: 'μ', label: 'Mu (Mikro / Koefisien)', keywords: 'mu mikro koefisien gesek' },
      { value: 'ν', label: 'Nu (Frekuensi)', keywords: 'nu frekuensi' },
      { value: 'ρ', label: 'Rho (Massa Jenis)', keywords: 'rho massa jenis resistivitas' },
      { value: 'σ', label: 'Sigma Kecil', keywords: 'sigma tegangan standar deviasi' },
      { value: 'τ', label: 'Tau (Torsi)', keywords: 'tau torsi momen gaya' },
      { value: 'φ', label: 'Phi (Fluks)', keywords: 'phi fluks fase' },
      { value: 'ω', label: 'Omega Kecil (Kecepatan Sudut)', keywords: 'omega kecepatan sudut' },
      { value: 'Ω', label: 'Ohm (Hambatan)', keywords: 'ohm hambatan resistansi listrik' },
      { value: 'Φ', label: 'Phi Kapital (Fluks Magnet)', keywords: 'phi fluks magnet' },
      { value: '℃', label: 'Derajat Celcius', keywords: 'celcius suhu' },
      { value: '℉', label: 'Derajat Fahrenheit', keywords: 'fahrenheit suhu' },
      { value: 'Å', label: 'Angstrom', keywords: 'angstrom jarak atom' },
      { value: 'ℏ', label: 'Konstanta Planck Tereduksi', keywords: 'hbar planck kuantum' },
      { value: '⇌', label: 'Reaksi Kesetimbangan', keywords: 'setimbang bolak balik kimia' },
      { value: '→', label: 'Menghasilkan (Reaksi)', keywords: 'panah reaksi menghasilkan' },
      { value: '↑', label: 'Gas Terlepas', keywords: 'gas naik panah atas' },
      { value: '↓', label: 'Mengendap', keywords: 'endapan turun panah bawah' },
      { value: '₀', label: 'Subskrip 0', keywords: 'subskrip bawah nol kimia' },
      { value: '₁', label: 'Subskrip 1', keywords: 'subskrip bawah satu' },
      { value: '₂', label: 'Subskrip 2 (H₂O/CO₂)', keywords: 'subskrip bawah dua h2o co2 o2' },
      { value: '₃', label: 'Subskrip 3', keywords: 'subskrip bawah tiga' },
      { value: '₄', label: 'Subskrip 4 (SO₄)', keywords: 'subskrip bawah empat' },
      { value: '₅', label: 'Subskrip 5', keywords: 'subskrip bawah lima' },
      { value: '₆', label: 'Subskrip 6', keywords: 'subskrip bawah enam' },
      { value: '₇', label: 'Subskrip 7', keywords: 'subskrip bawah tujuh' },
      { value: '₈', label: 'Subskrip 8', keywords: 'subskrip bawah delapan' },
      { value: '₉', label: 'Subskrip 9', keywords: 'subskrip bawah sembilan' },
      { value: '⁺', label: 'Ion Positif (+)', keywords: 'ion positif muatan kation' },
      { value: '⁻', label: 'Ion Negatif (-)', keywords: 'ion negatif muatan anion' },
      { value: '⁰', label: 'Pangkat 0', keywords: 'superskrip nol derajat' },
      { value: '¹', label: 'Pangkat 1', keywords: 'superskrip satu' },
      { value: '⁴', label: 'Pangkat 4', keywords: 'superskrip empat' },
      { value: '⁵', label: 'Pangkat 5', keywords: 'superskrip lima' },
    ],
  },
  {
    id: 'code',
    label: 'Kode·Logika',
    icon: Code2,
    tint: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
    items: [
      { value: '{', label: 'Kurung Kurawal Buka', keywords: 'kurung kurawal buka brace' },
      { value: '}', label: 'Kurung Kurawal Tutup', keywords: 'kurung kurawal tutup brace' },
      { value: '[', label: 'Kurung Siku Buka', keywords: 'kurung siku array buka' },
      { value: ']', label: 'Kurung Siku Tutup', keywords: 'kurung siku array tutup' },
      { value: '<', label: 'Lebih Kecil / Tag Buka', keywords: 'tag html kurang dari' },
      { value: '>', label: 'Lebih Besar / Tag Tutup', keywords: 'tag html lebih dari' },
      { value: '()', label: 'Tanda Kurung', keywords: 'kurung fungsi parameter' },
      { value: '{}', label: 'Blok Kurawal', keywords: 'blok objek kurawal' },
      { value: '[]', label: 'Array Kosong', keywords: 'array indeks siku' },
      { value: ';', label: 'Titik Koma', keywords: 'titik koma semicolon' },
      { value: ':', label: 'Titik Dua', keywords: 'titik dua tipe objek' },
      { value: '\\', label: 'Backslash', keywords: 'backslash escape' },
      { value: '|', label: 'Pipe / Garis Tegak', keywords: 'pipe garis tegak or' },
      { value: '&', label: 'Ampersand', keywords: 'dan and pointer' },
      { value: '^', label: 'Caret / XOR / Pangkat', keywords: 'caret xor pangkat' },
      { value: '~', label: 'Tilde / Bitwise NOT', keywords: 'tilde bitwise' },
      { value: '`', label: 'Backtick', keywords: 'backtick template string' },
      { value: '_', label: 'Garis Bawah', keywords: 'underscore garis bawah' },
      { value: '=>', label: 'Arrow Function', keywords: 'arrow lambda fungsi' },
      { value: '->', label: 'Pointer / Return Type', keywords: 'panah pointer tipe' },
      { value: '!=', label: 'Tidak Sama (!=)', keywords: 'tidak sama operator' },
      { value: '===', label: 'Identik Ketat (===)', keywords: 'sama identik strict' },
      { value: '&&', label: 'Logika AND (&&)', keywords: 'and logika dan' },
      { value: '||', label: 'Logika OR (||)', keywords: 'or logika atau' },
      { value: '++', label: 'Increment (++)', keywords: 'increment tambah' },
      { value: '--', label: 'Decrement (--)', keywords: 'decrement kurang' },
      { value: '// ', label: 'Komentar Baris', keywords: 'komentar comment' },
      { value: '¬', label: 'Negasi Logika (NOT)', keywords: 'negasi not logika' },
      { value: '∧', label: 'Konjungsi (AND)', keywords: 'konjungsi and logika' },
      { value: '∨', label: 'Disjungsi (OR)', keywords: 'disjungsi or logika' },
      { value: '⊕', label: 'XOR Logika', keywords: 'xor eksklusif' },
      { value: '⇒', label: 'Implikasi (Jika Maka)', keywords: 'implikasi jika maka' },
      { value: '⇔', label: 'Biimplikasi (Jika & Hanya Jika)', keywords: 'biimplikasi ekuivalen' },
    ],
  },
  {
    id: 'general',
    label: 'Lainnya',
    icon: Globe,
    tint: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    items: [
      { value: 'Rp', label: 'Rupiah', keywords: 'rupiah mata uang ekonomi' },
      { value: '$', label: 'Dolar', keywords: 'dollar mata uang' },
      { value: '€', label: 'Euro', keywords: 'euro mata uang' },
      { value: '£', label: 'Poundsterling', keywords: 'pound mata uang' },
      { value: '¥', label: 'Yen', keywords: 'yen mata uang' },
      { value: '‰', label: 'Permil (Per Seribu)', keywords: 'permil persen seribu' },
      { value: '•', label: 'Poin Bullet', keywords: 'bullet poin daftar' },
      { value: '–', label: 'En Dash (Rentang)', keywords: 'dash rentang garis' },
      { value: '—', label: 'Em Dash', keywords: 'em dash garis panjang' },
      { value: '…', label: 'Elipsis', keywords: 'titik tiga elipsis' },
      { value: '✓', label: 'Centang', keywords: 'centang benar cek' },
      { value: '✗', label: 'Silang', keywords: 'silang salah' },
      { value: '§', label: 'Pasal / Section', keywords: 'pasal ayat hukum' },
      { value: '©', label: 'Hak Cipta', keywords: 'copyright hak cipta' },
      { value: '®', label: 'Merek Terdaftar', keywords: 'registered merek' },
      { value: '™', label: 'Trademark', keywords: 'trademark merek' },
      { value: '⁶', label: 'Pangkat 6', keywords: 'superskrip enam' },
      { value: '⁷', label: 'Pangkat 7', keywords: 'superskrip tujuh' },
      { value: '⁸', label: 'Pangkat 8', keywords: 'superskrip delapan' },
      { value: '⁹', label: 'Pangkat 9', keywords: 'superskrip sembilan' },
      { value: '⁺', label: 'Pangkat +', keywords: 'superskrip plus' },
      { value: '⁻', label: 'Pangkat -', keywords: 'superskrip minus' },
      { value: '⁽', label: 'Pangkat (', keywords: 'superskrip kurung buka' },
      { value: '⁾', label: 'Pangkat )', keywords: 'superskrip kurung tutup' },
    ],
  },
];

export function insertTextAtCursor(
  el: HTMLTextAreaElement | HTMLInputElement | null,
  currentValue: string,
  insertion: string,
  onChange: (nextValue: string) => void
): void {
  if (!el) {
    onChange(currentValue + insertion);
    return;
  }

  const start = el.selectionStart ?? currentValue.length;
  const end = el.selectionEnd ?? currentValue.length;
  const nextValue = currentValue.slice(0, start) + insertion + currentValue.slice(end);
  onChange(nextValue);

  const nextCursor =
    insertion === '()' || insertion === '{}' || insertion === '[]'
      ? start + 1
      : start + insertion.length;

  requestAnimationFrame(() => {
    el.focus();
    try {
      el.setSelectionRange(nextCursor, nextCursor);
    } catch {
      // Ignore input types that do not support selection ranges
    }
  });
}

export function SymbolKeyboard({
  open,
  onClose,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  onInsert: (symbol: string) => void;
}) {
  const [activeCat, setActiveCat] = useState<SymbolCategoryId>('math');
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>(['√', '²', '∑', 'Δ', 'Ω', '≤', '≠', '→']);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return SYMBOL_CATEGORIES.find((c) => c.id === activeCat)?.items ?? [];
    }
    const all = SYMBOL_CATEGORIES.flatMap((c) => c.items);
    const seen = new Set<string>();
    return all.filter((item) => {
      const hay = `${item.value} ${item.label} ${item.keywords}`.toLowerCase();
      if (!hay.includes(q) || seen.has(item.value)) return false;
      seen.add(item.value);
      return true;
    });
  }, [activeCat, query]);

  if (!open) return null;

  const handleTap = (symbol: string) => {
    onInsert(symbol);
    setRecent((prev) => [symbol, ...prev.filter((s) => s !== symbol)].slice(0, 8));
  };

  return (
    <div className="mb-2.5 rounded-2xl ios-glass-subtle p-3 space-y-2.5">
      {/* Category Tabs + Search + Close */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {SYMBOL_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = !query.trim() && activeCat === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery('');
                  setActiveCat(cat.id);
                }}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 ios-press ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'ios-input text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-40">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari simbol..."
              aria-label="Cari simbol"
              className="w-full min-h-[34px] pl-8 pr-2.5 py-1 text-xs rounded-xl ios-input text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 select-text"
            />
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleTap('  ')}
            title="Spasi Indentasi (2 spasi)"
            aria-label="Indentasi"
            className="min-h-[34px] min-w-[34px] px-2 rounded-xl ios-input flex items-center justify-center text-slate-600 dark:text-slate-300 ios-press"
          >
            <Indent className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleTap('\n')}
            title="Baris Baru"
            aria-label="Baris Baru"
            className="min-h-[34px] min-w-[34px] px-2 rounded-xl ios-input flex items-center justify-center text-slate-600 dark:text-slate-300 ios-press"
          >
            <CornerDownLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClose}
            aria-label="Tutup Papan Simbol"
            className="min-h-[34px] min-w-[34px] rounded-xl ios-input flex items-center justify-center text-slate-500 hover:text-rose-600 ios-press"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Recent Strip */}
      {!query.trim() && recent.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 shrink-0 mr-0.5">
            Cepat
          </span>
          {recent.map((sym) => (
            <button
              key={`recent-${sym}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleTap(sym)}
              className="min-h-[32px] min-w-[34px] px-2 rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 font-mono text-sm font-semibold hover:bg-sky-500/22 ios-press shrink-0"
            >
              {sym}
            </button>
          ))}
        </div>
      )}

      {/* Symbol Keycaps Grid */}
      {filteredItems.length === 0 ? (
        <p className="py-3 text-center text-xs text-slate-500">Simbol tidak ditemukan.</p>
      ) : (
        <div className="grid grid-cols-7 sm:grid-cols-10 md:grid-cols-12 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
          {filteredItems.map((item) => (
            <button
              key={`${item.value}-${item.label}`}
              type="button"
              title={`${item.value} — ${item.label}`}
              aria-label={item.label}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleTap(item.value)}
              className="min-h-[38px] px-1.5 py-1 rounded-xl ios-input hover:bg-white/95 dark:hover:bg-slate-700/90 text-slate-900 dark:text-slate-100 font-mono text-sm font-semibold flex items-center justify-center ios-press"
            >
              {item.value}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
