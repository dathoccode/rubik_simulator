import type { CubeState } from '../core/cubeState';
import type { FaceColor } from '../core/types';
import { DEFAULT_WCA_COLORS } from './cubeScene';

/**
 * Ultra-lightweight isometric 2D Canvas renderer for the live opponent mini-cube
 * during 1v1 online matches (<0.1ms per update, zero extra WebGL context!).
 */
export function renderMiniCube2D(
  canvas: HTMLCanvasElement,
  state: CubeState,
  palette: Record<FaceColor, string> = DEFAULT_WCA_COLORS,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const s = Math.min(w, h) * 0.135; // Sticker unit vector
  const cos30 = 0.8660254;
  const sin30 = 0.5;

  // Isometric basis vectors in 2D screen space
  const dxX = s * cos30;
  const dyX = s * sin30;
  const dxZ = -s * cos30;
  const dyZ = s * sin30;

  // Map cubies by coordinate for fast lookup
  const byPos = new Map<string, (typeof state.cubies)[number]>();
  for (const c of state.cubies) {
    byPos.set(`${c.x},${c.y},${c.z}`, c);
  }

  const drawQuad = (pts: [number, number][], fill: string) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.lineTo(pts[3][0], pts[3][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  };

  // Top face (U, y=+1): grid (col = x ∈ -1..1, row = z ∈ -1..1)
  // Origin of U face top vertex is at (cx, cy - 3*s)
  const topOriginX = cx;
  const topOriginY = cy - 3 * s;

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x = col - 1;
      const z = row - 1;
      const color = byPos.get(`${x},1,${z}`)?.stickers.U ?? 'W';
      const x0 = topOriginX + col * dxX + row * dxZ;
      const y0 = topOriginY + col * dyX + row * dyZ;
      drawQuad(
        [
          [x0, y0],
          [x0 + dxX, y0 + dyX],
          [x0 + dxX + dxZ, y0 + dyX + dyZ],
          [x0 + dxZ, y0 + dyZ],
        ],
        palette[color],
      );
    }
  }

  // Front face (F, z=+1) — rendered on left-front in isometric view
  const frontOriginX = topOriginX + 3 * dxZ;
  const frontOriginY = topOriginY + 3 * dyZ;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x = col - 1;
      const y = 1 - row;
      const color = byPos.get(`${x},${y},1`)?.stickers.F ?? 'G';
      const x0 = frontOriginX + col * dxX;
      const y0 = frontOriginY + col * dyX + row * s;
      drawQuad(
        [
          [x0, y0],
          [x0 + dxX, y0 + dyX],
          [x0 + dxX, y0 + dyX + s],
          [x0, y0 + s],
        ],
        palette[color],
      );
    }
  }

  // Right face (R, x=+1) — rendered on right-front in isometric view
  const rightOriginX = topOriginX + 3 * dxX + 3 * dxZ;
  const rightOriginY = topOriginY + 3 * dyX + 3 * dyZ;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const z = 1 - col;
      const y = 1 - row;
      const color = byPos.get(`1,${y},${z}`)?.stickers.R ?? 'R';
      const x0 = rightOriginX - col * dxZ;
      const y0 = rightOriginY - col * dyZ + row * s;
      drawQuad(
        [
          [x0, y0],
          [x0 - dxZ, y0 - dyZ],
          [x0 - dxZ, y0 - dyZ + s],
          [x0, y0 + s],
        ],
        palette[color],
      );
    }
  }
}
