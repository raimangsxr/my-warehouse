/** Item photos accepted by the upload endpoint: type and size checked before uploading. */
export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
const SUPPORTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif'
]);
const SUPPORTED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);

/** `accept` attribute for the item photo inputs. */
export const ITEM_PHOTO_ACCEPT = 'image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif';

/** Returns the error to show for an unusable photo, or null when it can be uploaded. */
export function validateItemPhoto(file: File): string | null {
  if (!isSupportedImageFile(file)) {
    return 'Formato no soportado. Usa PNG, JPG, WEBP, HEIC o HEIF.';
  }
  if (file.size <= 0) {
    return 'La imagen seleccionada está vacía. Repite la captura.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return 'La imagen es demasiado grande. Máximo 10MB.';
  }
  return null;
}

function isSupportedImageFile(file: File): boolean {
  const normalizedType = (file.type || '').toLowerCase();
  if (SUPPORTED_IMAGE_TYPES.has(normalizedType)) {
    return true;
  }
  if (normalizedType && normalizedType !== 'application/octet-stream') {
    return false;
  }
  const extension = fileExtension(file.name);
  return !!extension && SUPPORTED_IMAGE_EXTENSIONS.has(extension);
}

function fileExtension(fileName: string): string | null {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === fileName.length - 1) {
    return null;
  }
  return fileName.slice(lastDot + 1).toLowerCase();
}
