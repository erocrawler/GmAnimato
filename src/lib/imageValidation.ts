import sharp from 'sharp';
import { MAX_IMAGE_BYTES, ALLOWED_IMAGE_FORMATS } from './mediaLimits';

export interface ImageProcessResult {
  buffer: Buffer;
  format: string;
  wasConverted: boolean;
  ext: string;
  error?: string;
}

const MAX_INPUT_PIXELS = 40_000_000;

function looksLikeSvg(buffer: Buffer): boolean {
  const head = buffer.subarray(0, Math.min(buffer.length, 2048)).toString('utf8').trimStart().toLowerCase();
  return head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'));
}

/**
 * Validates and converts an image buffer if needed.
 * - Checks size
 * - Rejects SVG payloads
 * - Checks if it's a valid image (with decompression-bomb pixel limit)
 * - Converts to JPEG if not allowed format
 * Returns { buffer, format, wasConverted, filename, error }
 */
export async function validateAndConvertImage(buffer: Buffer): Promise<ImageProcessResult> {
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { buffer, format: '', wasConverted: false, ext: '', error: `file too large (max ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB)` };
  }
  if (looksLikeSvg(buffer)) {
    return { buffer, format: '', wasConverted: false, ext: '', error: 'SVG images are not supported' };
  }
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch (err) {
    return { buffer, format: '', wasConverted: false, ext: '', error: 'invalid image file' };
  }
  if (!meta.format || meta.format === 'svg') {
    return { buffer, format: '', wasConverted: false, ext: '', error: meta.format === 'svg' ? 'SVG images are not supported' : 'unknown image format' };
  }
  if (!ALLOWED_IMAGE_FORMATS.has(meta.format)) {
    // Convert to JPEG
    try {
      const converted = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).jpeg({ quality: 90 }).toBuffer();
      if (converted.length > MAX_IMAGE_BYTES) {
        return { buffer: converted, format: 'jpeg', wasConverted: true, ext: 'jpg', error: `converted file too large (max ${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB)` };
      }
      return { buffer: converted, format: 'jpeg', wasConverted: true, ext: 'jpg' };
    } catch (err) {
      return { buffer, format: '', wasConverted: false, ext: '', error: 'failed to convert image to JPEG' };
    }
  }
  const ext = meta.format;
  return { buffer, format: meta.format, wasConverted: false, ext };
}
