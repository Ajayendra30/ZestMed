const MAX_MEDICINE_IMAGE_SIZE = 10 * 1024 * 1024;
const MIME_BY_EXTENSION = {
  jpg: ['image/jpeg', 'image/jpg'],
  jpeg: ['image/jpeg', 'image/jpg'],
  png: ['image/png'],
  webp: ['image/webp'],
};

export const validateMedicineImageFile = (file) => {
  if (!file) return { valid: false, error: 'Please select a medicine image to upload.' };

  const extension = String(file.name || '').split('.').pop().toLowerCase();
  const allowedMimeTypes = MIME_BY_EXTENSION[extension];
  const mimeType = String(file.type || '').toLowerCase();
  if (!allowedMimeTypes || (mimeType && !allowedMimeTypes.includes(mimeType))) {
    return { valid: false, error: 'Invalid image format. Upload a JPG, JPEG, PNG, or WebP image.' };
  }

  if (!Number.isFinite(Number(file.size)) || Number(file.size) <= 0) {
    return { valid: false, error: 'The selected image is empty or could not be read.' };
  }

  if (Number(file.size) > MAX_MEDICINE_IMAGE_SIZE) {
    return { valid: false, error: 'Medicine images must not exceed 10 MB.' };
  }

  return { valid: true };
};
