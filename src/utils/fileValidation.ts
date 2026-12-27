/**
 * Client-side file upload validation (paired with Supabase Storage bucket MIME/size limits).
 * Checks file size, declared MIME type, extension allowlist, and binary magic bytes.
 */

export const MAX_CAFE_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VERIFICATION_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

const PHOTO_MIME_EXT: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};

const DOC_MIME_EXT: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
};

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  safeExtension?: string;
}

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

async function matchesMagicBytes(file: File, mime: string): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (mime === 'image/jpeg') {
    return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      header.length >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      header.length >= 12 &&
      header[0] === 0x52 && // R
      header[1] === 0x49 && // I
      header[2] === 0x46 && // F
      header[3] === 0x46 && // F
      header[8] === 0x57 && // W
      header[9] === 0x45 && // E
      header[10] === 0x42 && // B
      header[11] === 0x50 // P
    );
  }
  if (mime === 'application/pdf') {
    return (
      header.length >= 4 &&
      header[0] === 0x25 && // %
      header[1] === 0x50 && // P
      header[2] === 0x44 && // D
      header[3] === 0x46 // F
    );
  }
  return false;
}

export async function validateCafePhotoFile(file: File): Promise<FileValidationResult> {
  if (file.size === 0) {
    return { valid: false, error: 'Selected image file is empty.' };
  }
  if (file.size > MAX_CAFE_PHOTO_BYTES) {
    return { valid: false, error: 'Image must be 5 MB or smaller.' };
  }
  const allowedExts = PHOTO_MIME_EXT[file.type];
  if (!allowedExts) {
    return { valid: false, error: 'Only JPEG, PNG, and WebP images are allowed.' };
  }
  const ext = getExtension(file.name);
  if (!allowedExts.includes(ext)) {
    return { valid: false, error: 'File extension does not match the image type.' };
  }
  const sigOk = await matchesMagicBytes(file, file.type);
  if (!sigOk) {
    return { valid: false, error: 'File content does not match a valid JPEG, PNG, or WebP image.' };
  }
  return { valid: true, safeExtension: allowedExts[0] };
}

export async function validateVerificationDocFile(file: File): Promise<FileValidationResult> {
  if (file.size === 0) {
    return { valid: false, error: 'Selected document is empty.' };
  }
  if (file.size > MAX_VERIFICATION_DOC_BYTES) {
    return { valid: false, error: 'Verification document must be 10 MB or smaller.' };
  }
  const allowedExts = DOC_MIME_EXT[file.type];
  if (!allowedExts) {
    return { valid: false, error: 'Upload a PDF, JPEG, or PNG verification document.' };
  }
  const ext = getExtension(file.name);
  if (!allowedExts.includes(ext)) {
    return { valid: false, error: 'File extension does not match the document type.' };
  }
  const sigOk = await matchesMagicBytes(file, file.type);
  if (!sigOk) {
    return { valid: false, error: 'File content does not match a valid PDF, JPEG, or PNG file.' };
  }
  return { valid: true, safeExtension: allowedExts[0] };
}

export function buildSafeStorageObjectKey(folderPrefix: string, safeExtension: string): string {
  const uniqueId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const cleanPrefix = folderPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanExt = safeExtension.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return `${cleanPrefix}/${uniqueId}.${cleanExt}`;
}

export function slugifyCafeName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
}

export function isSafeHttpUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
