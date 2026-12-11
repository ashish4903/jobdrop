// Shrinks a poster in the browser before upload: at most 1200 px wide/tall,
// WebP, under 200 KB. Re-encoding also drops photo metadata such as location.
const MAX_SIDE = 1200;
const MAX_BYTES = 200 * 1024;

const toBlob = (canvas, quality) =>
  new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));

export async function compressImage(file) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('Use a PNG, JPG or WebP image.');
  if (file.size > 15 * 1024 * 1024) throw new Error('That image is over 15 MB.');
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.58]) {
      const blob = await toBlob(canvas, quality);
      if (blob && blob.type === 'image/webp' && blob.size <= MAX_BYTES) {
        bitmap.close?.();
        return blob;
      }
    }
    scale *= 0.8;
  }
  bitmap.close?.();
  throw new Error("Couldn't make this image small enough. Try a smaller one.");
}
