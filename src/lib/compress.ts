// Client-side canvas receipt/bill compression targeting <= ~180 KB JPEG

export interface CompressionResult {
  dataUrl: string;
  sizeBytes: number;
  originalSizeBytes: number;
  width: number;
  height: number;
  grayscale: boolean;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] ?? '';
  return Math.floor((base64.length * 3) / 4);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export async function compressReceiptImage(
  file: File,
  options: { maxDim?: number; targetBytes?: number; grayscale?: boolean } = {}
): Promise<CompressionResult> {
  const maxDim = options.maxDim ?? 1000;
  const targetBytes = options.targetBytes ?? 180 * 1024;
  const grayscale = Boolean(options.grayscale);

  const originalDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(originalDataUrl);

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  // Fill white background for PNG transparency
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // Optional B&W high-contrast bill mode for sharper text & smaller file sizes
  if (grayscale) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      // Gentle contrast curve to make ink crisp against paper
      const contrasted = Math.max(0, Math.min(255, (lum - 128) * 1.45 + 135));
      data[i] = contrasted;
      data[i + 1] = contrasted;
      data[i + 2] = contrasted;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Iterative JPEG quality drop until <= targetBytes
  let quality = 0.82;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let sizeBytes = estimateDataUrlBytes(dataUrl);

  while (sizeBytes > targetBytes && quality > 0.32) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    sizeBytes = estimateDataUrlBytes(dataUrl);
  }

  // If still above target on very dense photo, scale down slightly once more
  if (sizeBytes > targetBytes && (canvas.width > 720 || canvas.height > 720)) {
    const factor = 0.78;
    const scaled = document.createElement('canvas');
    scaled.width = Math.max(1, Math.round(canvas.width * factor));
    scaled.height = Math.max(1, Math.round(canvas.height * factor));
    const sCtx = scaled.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#ffffff';
      sCtx.fillRect(0, 0, scaled.width, scaled.height);
      sCtx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
      width = scaled.width;
      height = scaled.height;
      dataUrl = scaled.toDataURL('image/jpeg', 0.62);
      sizeBytes = estimateDataUrlBytes(dataUrl);
    }
  }

  return {
    dataUrl,
    sizeBytes,
    originalSizeBytes: file.size,
    width,
    height,
    grayscale,
  };
}
