const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export const validatePrescriptionFile = (file) => {
  if (!file) {
    return { valid: false, error: 'Please select a file to upload.' };
  }

  const extension = (file.name.split('.').pop() || '').toLowerCase();
  const mimeType = (file.type || '').toLowerCase();
  const isExtensionValid = ALLOWED_EXTENSIONS.includes(extension);
  const isMimeValid = ALLOWED_MIME_TYPES.includes(mimeType) || isExtensionValid;

  if (!isMimeValid) {
    return {
      valid: false,
      error: 'Invalid file format. Please upload a PDF, JPG, or PNG document.',
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File size exceeds 10MB limit. Current size: ${(file.size / (1024 * 1024)).toFixed(2)} MB.`,
    };
  }

  return { valid: true };
};
