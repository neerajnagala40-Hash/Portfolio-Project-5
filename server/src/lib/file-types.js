// Decides what an uploaded file really is from its first bytes ("magic
// bytes"), never from its name or the Content-Type the browser sent: both are
// chosen by the uploader. Only an allow-list is accepted (PDF, PNG, JPEG,
// plain text). Pure, so it is unit-tested without uploading anything.
const SIGNATURES = [
  { type: 'application/pdf', ext: 'pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
  { type: 'image/png', ext: 'png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: 'image/jpeg', ext: 'jpg', bytes: [0xff, 0xd8, 0xff] }
];

export const ALLOWED_DESCRIPTION = 'PDF, PNG, JPEG or plain text';

function startsWith(buffer, bytes) {
  return buffer.length >= bytes.length && bytes.every(function same(byte, i) { return buffer[i] === byte; });
}

// Plain text: valid UTF-8 and no control characters other than tab, newline
// and carriage return. (A NUL byte means binary; HTML/SVG would pass as text,
// but it is always served as text/plain + attachment, so it never renders.)
function isPlainText(buffer) {
  if (buffer.length === 0) return false;
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return false;
  }
  return !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text);
}

export function detectFileType(buffer) {
  for (const signature of SIGNATURES) {
    if (startsWith(buffer, signature.bytes)) return { type: signature.type, ext: signature.ext };
  }
  if (isPlainText(buffer)) return { type: 'text/plain', ext: 'txt' };
  return null;
}

// A filename that is safe to store and to put in a Content-Disposition header:
// no folders, no control characters or quotes, at most 120 characters, and
// an extension that matches the detected type.
export function safeFilename(original, ext) {
  const base = String(original || '').split(/[\\/]/).pop()
    .replace(/[\u0000-\u001F\u007F"]/g, '')
    .trim();
  const withoutExt = base.replace(/\.[^.]*$/, '').slice(0, 110) || 'file';
  return `${withoutExt}.${ext}`;
}

// Content-Disposition with an ASCII fallback and the UTF-8 name (RFC 6266),
// so "Résumé.pdf" downloads with its accents in every browser.
export function contentDisposition(filename) {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/[\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
