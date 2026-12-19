import { getMoveSpec } from './moves';
import type { Axis, CubieState, FaceColor, FaceKey, LayerCoord, MoveId, TurnDir } from './types';

const FACE_NORMALS: Record<FaceKey, readonly [number, number, number]> = {
  R: [1, 0, 0],
  L: [-1, 0, 0],
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
};

function normalToFace(nx: number, ny: number, nz: number): FaceKey {
  if (nx === 1) return 'R';
  if (nx === -1) return 'L';
  if (ny === 1) return 'U';
  if (ny === -1) return 'D';
  if (nz === 1) return 'F';
  return 'B';
}

export function rotateVec90(
  x: number,
  y: number,
  z: number,
  axis: Axis,
  dir: TurnDir,
): [LayerCoord, LayerCoord, LayerCoord] {
  let nx = x;
  let ny = y;
  let nz = z;

  if (axis === 'x') {
    ny = -dir * z;
    nz = dir * y;
  } else if (axis === 'y') {
    nx = dir * z;
    nz = -dir * x;
  } else {
    nx = -dir * y;
    ny = dir * x;
  }

  // Normalize -0 to 0
  return [
    (nx === 0 ? 0 : nx) as LayerCoord,
    (ny === 0 ? 0 : ny) as LayerCoord,
    (nz === 0 ? 0 : nz) as LayerCoord,
  ];
}

// Precompute rotated face mappings for all 6 (axis, dir) combinations for O(1) turn application
type FaceRotationMap = Record<FaceKey, FaceKey>;
const FACE_ROTATION_TABLES: Record<`${Axis}:${TurnDir}`, FaceRotationMap> = {} as Record<
  `${Axis}:${TurnDir}`,
  FaceRotationMap
>;

for (const axis of ['x', 'y', 'z'] as const) {
  for (const dir of [-1, 1] as const) {
    const table = {} as FaceRotationMap;
    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
      const [vx, vy, vz] = FACE_NORMALS[face];
      const [rx, ry, rz] = rotateVec90(vx, vy, vz, axis, dir);
      table[face] = normalToFace(rx, ry, rz);
    }
    FACE_ROTATION_TABLES[`${axis}:${dir}`] = table;
  }
}

export class CubeState {
  public cubies: CubieState[];

  constructor(cubies?: CubieState[]) {
    this.cubies = cubies ?? CubeState.createSolvedCubies();
  }

  public static createSolvedCubies(): CubieState[] {
    const cubies: CubieState[] = [];
    let id = 0;
    for (const x of [-1, 0, 1] as const) {
      for (const y of [-1, 0, 1] as const) {
        for (const z of [-1, 0, 1] as const) {
          cubies.push({
            id: id++,
            x,
            y,
            z,
            stickers: {
              U: y === 1 ? 'W' : null,
              D: y === -1 ? 'Y' : null,
              F: z === 1 ? 'G' : null,
              B: z === -1 ? 'B' : null,
              R: x === 1 ? 'R' : null,
              L: x === -1 ? 'O' : null,
            },
          });
        }
      }
    }
    return cubies;
  }

  public reset(): void {
    this.cubies = CubeState.createSolvedCubies();
  }

  public clone(): CubeState {
    return new CubeState(
      this.cubies.map((c) => ({
        id: c.id,
        x: c.x,
        y: c.y,
        z: c.z,
        stickers: { ...c.stickers },
      })),
    );
  }

  public applyMove(moveId: MoveId): void {
    const spec = getMoveSpec(moveId);
    const faceMap = FACE_ROTATION_TABLES[`${spec.axis}:${spec.dir}`];

    for (let i = 0; i < this.cubies.length; i++) {
      const c = this.cubies[i];
      const coord = spec.axis === 'x' ? c.x : spec.axis === 'y' ? c.y : c.z;
      if (!spec.layers.includes(coord)) continue;

      const [nx, ny, nz] = rotateVec90(c.x, c.y, c.z, spec.axis, spec.dir);
      c.x = nx;
      c.y = ny;
      c.z = nz;

      const prev = c.stickers;
      c.stickers = {
        U: null,
        D: null,
        F: null,
        B: null,
        R: null,
        L: null,
      };
      c.stickers[faceMap.U] = prev.U;
      c.stickers[faceMap.D] = prev.D;
      c.stickers[faceMap.F] = prev.F;
      c.stickers[faceMap.B] = prev.B;
      c.stickers[faceMap.R] = prev.R;
      c.stickers[faceMap.L] = prev.L;
    }
  }

  public applyMoves(moves: readonly MoveId[]): void {
    for (let i = 0; i < moves.length; i++) {
      this.applyMove(moves[i]);
    }
  }

  /**
   * Orientation-independent solved check:
   * Every outer face (U, D, F, B, R, L) must have all 9 stickers matching the same color.
   */
  public isSolved(): boolean {
    let uColor: FaceColor | null = null;
    let dColor: FaceColor | null = null;
    let fColor: FaceColor | null = null;
    let bColor: FaceColor | null = null;
    let rColor: FaceColor | null = null;
    let lColor: FaceColor | null = null;

    for (let i = 0; i < this.cubies.length; i++) {
      const c = this.cubies[i];
      if (c.y === 1) {
        const col = c.stickers.U;
        if (!col) return false;
        if (uColor === null) uColor = col;
        else if (uColor !== col) return false;
      }
      if (c.y === -1) {
        const col = c.stickers.D;
        if (!col) return false;
        if (dColor === null) dColor = col;
        else if (dColor !== col) return false;
      }
      if (c.z === 1) {
        const col = c.stickers.F;
        if (!col) return false;
        if (fColor === null) fColor = col;
        else if (fColor !== col) return false;
      }
      if (c.z === -1) {
        const col = c.stickers.B;
        if (!col) return false;
        if (bColor === null) bColor = col;
        else if (bColor !== col) return false;
      }
      if (c.x === 1) {
        const col = c.stickers.R;
        if (!col) return false;
        if (rColor === null) rColor = col;
        else if (rColor !== col) return false;
      }
      if (c.x === -1) {
        const col = c.stickers.L;
        if (!col) return false;
        if (lColor === null) lColor = col;
        else if (lColor !== col) return false;
      }
    }
    return true;
  }

  /** Returns a compact deterministic fingerprint of all 54 stickers (useful for tests). */
  public getFaceletSignature(): string {
    const faces: FaceKey[] = ['U', 'R', 'F', 'D', 'L', 'B'];
    const byPos = new Map<string, CubieState>();
    for (const c of this.cubies) {
      byPos.set(`${c.x},${c.y},${c.z}`, c);
    }

    const out: string[] = [];
    for (const face of faces) {
      for (const a of [-1, 0, 1] as const) {
        for (const b of [-1, 0, 1] as const) {
          let x = 0;
          let y = 0;
          let z = 0;
          if (face === 'U') {
            x = b;
            y = 1;
            z = a;
          } else if (face === 'D') {
            x = b;
            y = -1;
            z = -a;
          } else if (face === 'F') {
            x = b;
            y = -a;
            z = 1;
          } else if (face === 'B') {
            x = -b;
            y = -a;
            z = -1;
          } else if (face === 'R') {
            x = 1;
            y = -a;
            z = -b;
          } else {
            x = -1;
            y = -a;
            z = b;
          }
          out.push(byPos.get(`${x},${y},${z}`)?.stickers[face] ?? '.');
        }
      }
    }
    return out.join('');
  }
}

export interface ScrambleResult {
  notation: string;
  tokens: string[];
  quarterMoves: MoveId[];
}

const SCRAMBLE_FACES = ['R', 'L', 'U', 'D', 'F', 'B'] as const;
const FACE_AXIS_INDEX: Record<(typeof SCRAMBLE_FACES)[number], number> = {
  R: 0,
  L: 0,
  U: 1,
  D: 1,
  F: 2,
  B: 2,
};
const MODIFIERS = ['', "'", '2'] as const;

/**
 * Generates a WCA-style 20-move random-move 3x3 scramble with no redundant consecutive
 * same-face or parallel-axis back-to-back cancellations (e.g. avoids R R' and R L R).
 */
export function generateScramble(length = 20, rng: () => number = Math.random): ScrambleResult {
  const tokens: string[] = [];
  const quarterMoves: MoveId[] = [];
  let lastFace: (typeof SCRAMBLE_FACES)[number] | null = null;
  let lastAxis = -1;
  let secondLastAxis = -1;

  for (let i = 0; i < length; i++) {
    const candidates = SCRAMBLE_FACES.filter((face) => {
      if (face === lastFace) return false;
      const axis = FACE_AXIS_INDEX[face];
      // Prevent R -> L -> R redundant same-axis triple
      if (axis === lastAxis && axis === secondLastAxis) return false;
      return true;
    });

    const face = candidates[Math.floor(rng() * candidates.length)];
    const mod = MODIFIERS[Math.floor(rng() * MODIFIERS.length)];
    tokens.push(`${face}${mod}`);

    if (mod === '2') {
      quarterMoves.push(face, face);
    } else if (mod === "'") {
      quarterMoves.push(`${face}'` as MoveId);
    } else {
      quarterMoves.push(face);
    }

    secondLastAxis = lastAxis;
    lastAxis = FACE_AXIS_INDEX[face];
    lastFace = face;
  }

  return {
    notation: tokens.join(' '),
    tokens,
    quarterMoves,
  };
}
