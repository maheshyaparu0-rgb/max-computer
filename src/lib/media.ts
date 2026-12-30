import { MAX_VIDEO_BYTES, formatBytes } from './format';

export interface ProcessedMedia {
  kind: 'image' | 'video';
  name: string;
  mimeType: string;
  size: number;
  width?: number | null;
  height?: number | null;
  blob: Blob;
  thumbBlob?: Blob | null;
}

const ALLOWED_IMAGE_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

export async function compressImageToBlobs(file: File): Promise<ProcessedMedia> {
  if (!ALLOWED_IMAGE_UPLOAD_MIMES.has(file.type.toLowerCase())) {
    throw new Error(`Unsupported image format: ${file.name}. Please upload JPG, PNG, WebP, GIF, or AVIF.`);
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error(`Image "${file.name}" is ${formatBytes(file.size)}, which exceeds the 50 MB limit.`);
  }
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image: ${file.name}`));
    };
    image.src = url;
  });

  const renderScaled = (maxDim: number, quality: number) => {
    let { width, height } = img;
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
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return Promise.reject(new Error('Canvas context unavailable for image compression.'));
    }
    ctx.drawImage(img, 0, 0, width, height);
    return new Promise<{ blob: Blob; width: number; height: number }>((res, rej) => {
      canvas.toBlob(
        (blob) => {
          if (blob) return res({ blob, width, height });
          canvas.toBlob(
            (jpegBlob) => {
              if (jpegBlob) return res({ blob: jpegBlob, width, height });
              rej(new Error(`Could not compress image: ${file.name}`));
            },
            'image/jpeg',
            quality
          );
        },
        'image/webp',
        quality
      );
    });
  };

  const main = await renderScaled(1600, 0.8);
  const thumb = await renderScaled(420, 0.72);
  return {
    kind: 'image',
    name: file.name,
    mimeType: main.blob.type || 'image/jpeg',
    size: main.blob.size,
    width: main.width,
    height: main.height,
    blob: main.blob,
    thumbBlob: thumb.blob,
  };
}

export function validateVideoFile(file: File): ProcessedMedia {
  const allowed = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];
  const extMatch = /\.(mp4|webm|ogg|mov)$/i.test(file.name);
  if (!allowed.includes(file.type) && !(file.type === '' && extMatch)) {
    throw new Error(`Unsupported video format (${file.name}). Please upload MP4, WebM, OGG, or MOV.`);
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error(`Video "${file.name}" is ${formatBytes(file.size)}, which exceeds the 50 MB limit.`);
  }
  const inferredMime =
    file.type ||
    (/\.webm$/i.test(file.name)
      ? 'video/webm'
      : /\.ogg$/i.test(file.name)
      ? 'video/ogg'
      : /\.mov$/i.test(file.name)
      ? 'video/quicktime'
      : 'video/mp4');
  return {
    kind: 'video',
    name: file.name,
    mimeType: inferredMime,
    size: file.size,
    blob: file,
    thumbBlob: null,
  };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to encode media blob.'));
    reader.readAsDataURL(blob);
  });
}

const ALLOWED_DATA_URL_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
]);

export async function base64ToBlob(dataUrl: string): Promise<Blob> {
  if (typeof dataUrl !== 'string') {
    throw new Error('Invalid media data in backup file.');
  }
  const match = dataUrl.match(/^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('Backup contains an invalid or unsupported media data URL.');
  }
  const mime = match[1].toLowerCase();
  if (!ALLOWED_DATA_URL_MIMES.has(mime)) {
    throw new Error(`Backup contains a disallowed media type: ${mime}.`);
  }
  const cleanBase64 = match[2].replace(/\s+/g, '');
  const binary = atob(cleanBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Generates crisp, minimalist studio-lit laptop renders for seeded showcase items.
 * Zero neon-slop rings—uses brushed-aluminum chassis geometry, subtle studio
 * backdrop gradients, soft directional contact shadows, and clean display artwork.
 */
export async function generateDemoLaptopImage(
  brand: string,
  model: string,
  palette: { bgTop: string; bgBottom: string; screenA: string; screenB: string; chassis: string; isDarkStudio?: boolean }
): Promise<{ mainBlob: Blob; thumbBlob: Blob }> {
  const W = 960;
  const H = 720; // 4:3 matches product card container cleanly
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Studio cyclorama backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural pedestal plane
  const floorY = 536;
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, H);
  floorGrad.addColorStop(0, palette.isDarkStudio ? 'rgba(255,255,255,0.06)' : 'rgba(11,15,25,0.045)');
  floorGrad.addColorStop(1, palette.isDarkStudio ? 'rgba(255,255,255,0.01)' : 'rgba(11,15,25,0.01)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, W, H - floorY);

  // Hairline horizon rule
  ctx.strokeStyle = palette.isDarkStudio ? 'rgba(255,255,255,0.09)' : 'rgba(11,15,25,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, floorY);
  ctx.lineTo(W, floorY);
  ctx.stroke();

  // Soft elliptical contact shadow under laptop deck
  ctx.save();
  const shadowGrad = ctx.createRadialGradient(W / 2, 548, 30, W / 2, 548, 390);
  shadowGrad.addColorStop(0, palette.isDarkStudio ? 'rgba(0,0,0,0.65)' : 'rgba(11,15,25,0.22)');
  shadowGrad.addColorStop(0.55, palette.isDarkStudio ? 'rgba(0,0,0,0.28)' : 'rgba(11,15,25,0.08)');
  shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(W / 2, 548, 410, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle top-left editorial studio spec watermark (very faint architectural hairline)
  ctx.fillStyle = palette.isDarkStudio ? 'rgba(255,255,255,0.45)' : 'rgba(11,15,25,0.38)';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(brand.toUpperCase(), 54, 64);
  ctx.textAlign = 'right';
  ctx.fillText('VERIFIED HARDWARE', W - 54, 64);

  // Laptop lid outer shell
  const lidX = 186;
  const lidY = 128;
  const lidW = 588;
  const lidH = 376;
  ctx.fillStyle = '#030407';
  ctx.beginPath();
  ctx.roundRect(lidX, lidY, lidW, lidH, [18, 18, 6, 6]);
  ctx.fill();

  // Thin metallic bezel highlight
  ctx.strokeStyle = palette.isDarkStudio ? 'rgba(255,255,255,0.22)' : 'rgba(148,163,184,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Camera dot
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(W / 2, lidY + 11, 3, 0, Math.PI * 2);
  ctx.fill();

  // Display viewport
  const scrX = lidX + 16;
  const scrY = lidY + 20;
  const scrW = lidW - 32;
  const scrH = lidH - 40;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(scrX, scrY, scrW, scrH, 6);
  ctx.clip();

  const scrGrad = ctx.createLinearGradient(scrX, scrY, scrX + scrW, scrY + scrH);
  scrGrad.addColorStop(0, palette.screenA);
  scrGrad.addColorStop(1, palette.screenB);
  ctx.fillStyle = scrGrad;
  ctx.fillRect(scrX, scrY, scrW, scrH);

  // Sculptural abstract light ribbon on screen (Apple/ASUS studio wallpaper feel)
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(scrX + scrW * 0.78, scrY + scrH * 0.18, 280, 170, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(scrX + scrW * 0.18, scrY + scrH * 0.92, 310, 160, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Screen glass diagonal soft sheen
  const sheen = ctx.createLinearGradient(scrX, scrY, scrX + scrW * 0.55, scrY + scrH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(scrX, scrY, scrW, scrH);

  // Crisp editorial typography centered on display
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(brand.toUpperCase(), W / 2, scrY + scrH * 0.43);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(model, W / 2, scrY + scrH * 0.57);

  ctx.restore();

  // Hinge shadow groove
  ctx.fillStyle = '#070A12';
  ctx.beginPath();
  ctx.roundRect(lidX + 18, lidY + lidH - 2, lidW - 36, 9, 3);
  ctx.fill();

  // Aluminum keyboard deck (trapezoidal subtle perspective)
  const deckGrad = ctx.createLinearGradient(110, 504, 850, 540);
  deckGrad.addColorStop(0, palette.chassis);
  deckGrad.addColorStop(0.5, palette.isDarkStudio ? '#334155' : '#E5E7EB');
  deckGrad.addColorStop(1, palette.chassis);
  ctx.fillStyle = deckGrad;
  ctx.beginPath();
  ctx.moveTo(156, 504);
  ctx.lineTo(804, 504);
  ctx.lineTo(870, 536);
  ctx.lineTo(90, 536);
  ctx.closePath();
  ctx.fill();

  // Keyboard tray hint
  ctx.fillStyle = palette.isDarkStudio ? '#0F172A' : '#1E293B';
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(210, 511);
  ctx.lineTo(750, 511);
  ctx.lineTo(772, 524);
  ctx.lineTo(188, 524);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Front lip & machined thumb notch
  ctx.fillStyle = palette.isDarkStudio ? '#1E293B' : '#CBD5E1';
  ctx.beginPath();
  ctx.roundRect(90, 536, 780, 12, [0, 0, 8, 8]);
  ctx.fill();

  ctx.fillStyle = palette.isDarkStudio ? '#0F172A' : '#94A3B8';
  ctx.beginPath();
  ctx.roundRect(W / 2 - 46, 536, 92, 6, [0, 0, 5, 5]);
  ctx.fill();

  // Subtle brand strip reflection on pedestal
  ctx.fillStyle = palette.isDarkStudio ? 'rgba(255,255,255,0.28)' : 'rgba(11,15,25,0.34)';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('MAX COMPUTER · NANDED', W / 2, 636);

  const mainBlob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/webp', 0.88));
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 480;
  tCanvas.height = 360;
  tCanvas.getContext('2d')!.drawImage(canvas, 0, 0, 480, 360);
  const thumbBlob = await new Promise<Blob>((r) => tCanvas.toBlob((b) => r(b!), 'image/webp', 0.78));
  return { mainBlob, thumbBlob };
}
