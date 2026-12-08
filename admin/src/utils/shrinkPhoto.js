/**
 * Shrink a picked photo in the browser before upload: longest side ≤ maxSide,
 * JPEG, lowering quality until it fits maxBytes. Returns a data URL.
 */
export async function shrinkPhoto(file, { maxSide = 1280, maxBytes = 280 * 1024 } = {}) {
  if (!file || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type || 'image/jpeg')) {
    throw new Error('Please choose a photo (JPG, PNG or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) throw new Error('This photo is too big. Please choose a smaller one.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not open this photo.'));
      i.src = url;
    });
    let w = img.naturalWidth, h = img.naturalHeight;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    w = Math.round(w * scale); h = Math.round(h * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    for (const q of [0.85, 0.75, 0.65, 0.55, 0.45, 0.35]) {
      const data = canvas.toDataURL('image/jpeg', q);
      if ((data.length - 23) * 0.75 <= maxBytes) return data;
    }
    // still too big: halve the size once more
    const c2 = document.createElement('canvas');
    c2.width = Math.round(w / 2); c2.height = Math.round(h / 2);
    c2.getContext('2d').drawImage(canvas, 0, 0, c2.width, c2.height);
    return c2.toDataURL('image/jpeg', 0.6);
  } finally {
    URL.revokeObjectURL(url);
  }
}
