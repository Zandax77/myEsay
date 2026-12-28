import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

export const MAX_MATERIAL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_MATERIAL_TEXT_CHARS = 60_000;

export type MaterialFileType = 'text' | 'txt' | 'md' | 'pdf' | 'docx';

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractMaterialTextFromBase64(params: {
  fileName: string;
  base64Data: string;
}): Promise<{
  text: string;
  fileType: Exclude<MaterialFileType, 'text'>;
  truncated: boolean;
  charCount: number;
}> {
  const safeName = String(params.fileName || '').trim().slice(0, 180);
  const lower = safeName.toLowerCase();

  let fileType: Exclude<MaterialFileType, 'text'>;
  if (lower.endsWith('.pdf')) {
    fileType = 'pdf';
  } else if (lower.endsWith('.docx')) {
    fileType = 'docx';
  } else if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    fileType = 'md';
  } else if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
    fileType = 'txt';
  } else {
    throw new Error('Format berkas tidak didukung. Gunakan PDF (teks), DOCX, TXT, atau MD.');
  }

  const rawInput = String(params.base64Data || '').trim();
  const base64Clean = rawInput.includes(',') ? rawInput.split(',').pop() || '' : rawInput;
  if (!base64Clean) {
    throw new Error('Isi berkas kosong.');
  }

  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    throw new Error('Berkas tidak dapat dibaca atau kosong.');
  }
  if (buffer.length > MAX_MATERIAL_FILE_BYTES) {
    throw new Error('Ukuran berkas melebihi batas maksimal 5 MB.');
  }

  let extracted = '';
  if (fileType === 'txt' || fileType === 'md') {
    extracted = buffer.toString('utf-8');
  } else if (fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    extracted = result.value || '';
  } else if (fileType === 'pdf') {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const { text } = await extractText(pdf, { mergePages: true });
    extracted = Array.isArray(text) ? text.join('\n\n') : String(text || '');
  }

  const cleaned = normalizeExtractedText(extracted);
  if (cleaned.length < 30) {
    throw new Error(
      fileType === 'pdf'
        ? 'Teks pada PDF terlalu sedikit atau berupa hasil scan gambar. Gunakan PDF berbasis teks atau tempel teks materi secara manual.'
        : 'Teks materi di dalam berkas terlalu sedikit (minimal 30 karakter).'
    );
  }

  const truncated = cleaned.length > MAX_MATERIAL_TEXT_CHARS;
  const finalText = truncated ? cleaned.slice(0, MAX_MATERIAL_TEXT_CHARS) : cleaned;
  return {
    text: finalText,
    fileType,
    truncated,
    charCount: finalText.length,
  };
}
