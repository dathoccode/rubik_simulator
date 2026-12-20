import type { FaceColor, FaceKey } from './types';
import { STANDARD_CENTER_COLOR } from './cubeImporter';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

/** Default perceptual reference RGB values for WCA stickers under neutral lighting */
const DEFAULT_REF_RGB: Record<FaceColor, RgbColor> = {
  W: { r: 235, g: 238, b: 242 },
  Y: { r: 235, g: 205, b: 28 },
  G: { r: 22, g: 158, b: 78 },
  B: { r: 20, g: 82, b: 196 },
  R: { r: 206, g: 34, b: 52 },
  O: { r: 236, g: 112, b: 20 },
};

function rgbToHsv(rgb: RgbColor): { h: number; s: number; v: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d > 1e-5) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

/** Perceptual weighted RGB distance (redmean formula — fast & accurate for sticker colors) */
function perceptualDistanceSq(a: RgbColor, b: RgbColor): number {
  const rMean = (a.r + b.r) * 0.5;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
}

/**
 * Classifies a sampled sticker RGB into one of the 6 WCA FaceColors.
 * When center calibration samples from the user's real camera lighting are available,
 * uses calibrated perceptual distance; otherwise uses HSV heuristics + reference distance.
 */
export function classifyStickerRgb(
  sample: RgbColor,
  calibratedRefs?: Partial<Record<FaceColor, RgbColor>>,
): FaceColor {
  const refs: Record<FaceColor, RgbColor> = {
    ...DEFAULT_REF_RGB,
    ...(calibratedRefs ?? {}),
  };

  // If we have all 6 centers calibrated from the actual user camera lighting, nearest perceptual RGB is super accurate!
  const calibratedCount = calibratedRefs ? Object.keys(calibratedRefs).length : 0;
  if (calibratedCount >= 4) {
    let best: FaceColor = 'W';
    let bestDist = Infinity;
    for (const col of ['W', 'Y', 'G', 'B', 'R', 'O'] as const) {
      const d = perceptualDistanceSq(sample, refs[col]);
      if (d < bestDist) {
        bestDist = d;
        best = col;
      }
    }
    return best;
  }

  // Fallback uncalibrated HSV heuristic (robust against warm/cool ambient lighting)
  const { h, s, v } = rgbToHsv(sample);
  if (s < 0.24 && v > 0.45) return 'W';
  if (h >= 190 && h <= 265) return 'B';
  if (h >= 78 && h < 190) return 'G';
  if (h >= 42 && h < 78) return 'Y';
  if (h >= 14 && h < 42) return 'O';
  if (h < 14 || h >= 330) return 'R';

  // Final tie-breaker via perceptual RGB distance
  let best: FaceColor = 'W';
  let bestDist = Infinity;
  for (const col of ['W', 'Y', 'G', 'B', 'R', 'O'] as const) {
    const d = perceptualDistanceSq(sample, refs[col]);
    if (d < bestDist) {
      bestDist = d;
      best = col;
    }
  }
  return best;
}

/**
 * Samples the 3x3 grid of sticker RGB averages from the centered square ROI of a canvas/video frame.
 * Samples the middle 34% patch of each cell to avoid black borders and edge glare.
 */
export function sample3x3RgbFromCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  roiFraction = 0.68,
): RgbColor[] {
  const side = Math.floor(Math.min(width, height) * roiFraction);
  const startX = Math.floor((width - side) / 2);
  const startY = Math.floor((height - side) / 2);
  const cellSize = side / 3;
  const patchMargin = cellSize * 0.32;
  const patchSize = Math.max(4, Math.floor(cellSize - patchMargin * 2));

  const samples: RgbColor[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const px = Math.floor(startX + col * cellSize + patchMargin);
      const py = Math.floor(startY + row * cellSize + patchMargin);
      const data = ctx.getImageData(px, py, patchSize, patchSize).data;

      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      const count = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
      }
      samples.push({
        r: Math.round(rSum / Math.max(1, count)),
        g: Math.round(gSum / Math.max(1, count)),
        b: Math.round(bSum / Math.max(1, count)),
      });
    }
  }
  return samples;
}

/**
 * Re-classifies all scanned faces using the 6 measured center RGB samples (index 4 of each face),
 * locking each center to its canonical WCA face color and classifying all 48 non-center stickers
 * under the exact lighting of the user's room!
 */
export function calibrateAndClassifyScannedFaces(
  rawSamples: Partial<Record<FaceKey, RgbColor[]>>,
): Partial<Record<FaceKey, FaceColor[]>> {
  const calibratedRefs: Partial<Record<FaceColor, RgbColor>> = {};
  for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
    const faceRgb = rawSamples[face];
    if (faceRgb && faceRgb.length === 9) {
      calibratedRefs[STANDARD_CENTER_COLOR[face]] = faceRgb[4];
    }
  }

  const out: Partial<Record<FaceKey, FaceColor[]>> = {};
  for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
    const faceRgb = rawSamples[face];
    if (!faceRgb || faceRgb.length !== 9) continue;
    out[face] = faceRgb.map((rgb, idx) =>
      idx === 4 ? STANDARD_CENTER_COLOR[face] : classifyStickerRgb(rgb, calibratedRefs),
    );
  }
  return out;
}
