// Photo resizing in the browser. Re-encoding to JPEG also strips EXIF data (including GPS location).

export const MAX_SIDE = 1600;
export const MAX_PHOTOS = 6;
export const PHOTO_ERROR = 'Couldn’t read this photo. Try a JPEG or PNG.';

export function fitSize(w, h, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

export async function resizeImage(file) {
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch (e) {
    throw new Error('unsupported');
  }
  const { w, h } = fitSize(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  if (!blob) throw new Error('unsupported');
  return blob;
}

/** The centre square of a w × h image (profile pictures). */
export function squareCrop(w, h) {
  const size = Math.min(w, h);
  return { sx: Math.round((w - size) / 2), sy: Math.round((h - size) / 2), size };
}

export const AVATAR_SIDE = 512;

/** Crop to the centre square and resize to 512 px (JPEG, EXIF stripped). */
export async function resizeAvatar(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('unsupported'); }
  const { sx, sy, size } = squareCrop(bmp.width, bmp.height);
  const side = Math.min(AVATAR_SIDE, size);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  canvas.getContext('2d').drawImage(bmp, sx, sy, size, size, 0, 0, side, side);
  bmp.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('unsupported');
  return blob;
}
