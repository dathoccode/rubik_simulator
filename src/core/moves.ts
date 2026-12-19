import type {
  ActionId,
  Axis,
  BaseMove,
  DoubleMoveId,
  IntVec3,
  LayerCoord,
  MoveCategory,
  MoveId,
  MoveSpec,
  TurnDir,
  ViewBasis,
} from './types';

interface BaseDef {
  axis: Axis;
  dir: TurnDir;
  layers: readonly LayerCoord[];
  category: MoveCategory;
  countsAsTurn: boolean;
}

/**
 * Right-handed 3D coordinate system (Three.js):
 * +X = R, -X = L, +Y = U, -Y = D, +Z = F, -Z = B.
 * Positive angle (+1) around +A is CCW looking from +A toward origin;
 * Clockwise looking from +A toward origin is -1 (-90 deg).
 */
const BASE_MOVE_DEFS: Record<BaseMove, BaseDef> = {
  // 6 Basic Faces (CW looking directly at the face)
  R: { axis: 'x', dir: -1, layers: [1], category: 'face', countsAsTurn: true },
  L: { axis: 'x', dir: 1, layers: [-1], category: 'face', countsAsTurn: true },
  U: { axis: 'y', dir: -1, layers: [1], category: 'face', countsAsTurn: true },
  D: { axis: 'y', dir: 1, layers: [-1], category: 'face', countsAsTurn: true },
  F: { axis: 'z', dir: -1, layers: [1], category: 'face', countsAsTurn: true },
  B: { axis: 'z', dir: 1, layers: [-1], category: 'face', countsAsTurn: true },

  // 3 Slice Moves (WCA: M follows L, E follows D, S follows F)
  M: { axis: 'x', dir: 1, layers: [0], category: 'slice', countsAsTurn: true },
  E: { axis: 'y', dir: 1, layers: [0], category: 'slice', countsAsTurn: true },
  S: { axis: 'z', dir: -1, layers: [0], category: 'slice', countsAsTurn: true },

  // 6 Wide Moves (2 layers)
  r: { axis: 'x', dir: -1, layers: [0, 1], category: 'wide', countsAsTurn: true },
  l: { axis: 'x', dir: 1, layers: [-1, 0], category: 'wide', countsAsTurn: true },
  u: { axis: 'y', dir: -1, layers: [0, 1], category: 'wide', countsAsTurn: true },
  d: { axis: 'y', dir: 1, layers: [-1, 0], category: 'wide', countsAsTurn: true },
  f: { axis: 'z', dir: -1, layers: [0, 1], category: 'wide', countsAsTurn: true },
  b: { axis: 'z', dir: 1, layers: [-1, 0], category: 'wide', countsAsTurn: true },

  // 3 Whole-Cube Rotations (x follows R, y follows U, z follows F)
  x: { axis: 'x', dir: -1, layers: [-1, 0, 1], category: 'rotation', countsAsTurn: false },
  y: { axis: 'y', dir: -1, layers: [-1, 0, 1], category: 'rotation', countsAsTurn: false },
  z: { axis: 'z', dir: -1, layers: [-1, 0, 1], category: 'rotation', countsAsTurn: false },
};

export const BASE_MOVES: readonly BaseMove[] = [
  'R', 'L', 'U', 'D', 'F', 'B',
  'M', 'E', 'S',
  'r', 'l', 'u', 'd', 'f', 'b',
  'x', 'y', 'z',
];

export const DOUBLE_MOVES: readonly DoubleMoveId[] = ['R2', 'L2', 'U2', 'D2', 'F2', 'B2', 'M2'];

export const ACTION_IDS: readonly ActionId[] = [
  'act:scramble',
  'act:reset',
  'act:undo',
  'act:redo',
  'act:smash',
  'act:resetCamera',
];

export const IDENTITY_BASIS: ViewBasis = {
  R: [1, 0, 0],
  U: [0, 1, 0],
  F: [0, 0, 1],
};

const moveMap = {} as Record<MoveId, MoveSpec>;
const moveBySpecKey = new Map<string, MoveId>();

function makeSpecKey(axis: Axis, dir: TurnDir, layers: readonly LayerCoord[]): string {
  const sorted = [...layers].sort((a, b) => a - b);
  return `${axis}:${dir}:${sorted.join(',')}`;
}

for (const base of BASE_MOVES) {
  const def = BASE_MOVE_DEFS[base];
  const cwId: MoveId = base;
  const ccwId: MoveId = `${base}'`;

  moveMap[cwId] = {
    id: cwId,
    base,
    prime: false,
    inverse: ccwId,
    axis: def.axis,
    dir: def.dir,
    layers: def.layers,
    category: def.category,
    countsAsTurn: def.countsAsTurn,
  };
  moveBySpecKey.set(makeSpecKey(def.axis, def.dir, def.layers), cwId);

  const ccwDir = (def.dir === 1 ? -1 : 1) as TurnDir;
  moveMap[ccwId] = {
    id: ccwId,
    base,
    prime: true,
    inverse: cwId,
    axis: def.axis,
    dir: ccwDir,
    layers: def.layers,
    category: def.category,
    countsAsTurn: def.countsAsTurn,
  };
  moveBySpecKey.set(makeSpecKey(def.axis, ccwDir, def.layers), ccwId);
}

export const MOVES: Readonly<Record<MoveId, MoveSpec>> = moveMap;

export const ALL_MOVE_IDS: readonly MoveId[] = Object.keys(MOVES) as MoveId[];

export function getMoveSpec(id: MoveId): MoveSpec {
  return MOVES[id];
}

export function getInverseMove(id: MoveId): MoveId {
  return MOVES[id].inverse;
}

export function findMoveBySpec(
  axis: Axis,
  dir: TurnDir,
  layers: readonly LayerCoord[],
): MoveId | null {
  return moveBySpecKey.get(makeSpecKey(axis, dir, layers)) ?? null;
}

export function resolveDoubleMove(id: DoubleMoveId): [MoveId, MoveId] {
  const base = id[0] as MoveId;
  return [base, base];
}

function vecToAxisSign(v: IntVec3): { axis: Axis; sign: TurnDir } {
  if (v[0] !== 0) return { axis: 'x', sign: (v[0] > 0 ? 1 : -1) as TurnDir };
  if (v[1] !== 0) return { axis: 'y', sign: (v[1] > 0 ? 1 : -1) as TurnDir };
  return { axis: 'z', sign: (v[2] > 0 ? 1 : -1) as TurnDir };
}

/**
 * Maps a logical view-relative move (R, U, F, M, r, x...) into the exact physical world MoveId
 * given the camera's snapped orthonormal basis { R, U, F } in SO(3).
 */
export function mapViewRelativeMove(moveId: MoveId, basis: ViewBasis): MoveId {
  const spec = MOVES[moveId];
  const worldVec = spec.axis === 'x' ? basis.R : spec.axis === 'y' ? basis.U : basis.F;
  const { axis: worldAxis, sign: axisSign } = vecToAxisSign(worldVec);
  const worldDir = (spec.dir * axisSign) as TurnDir;
  const worldLayers = spec.layers.map((c) => {
    const mapped = c * axisSign;
    return (mapped === 0 ? 0 : mapped) as LayerCoord;
  });

  return findMoveBySpec(worldAxis, worldDir, worldLayers) ?? moveId;
}

/**
 * Parse a standard WCA / speedcubing notation string (e.g. "R U R' U' R2 Fw'")
 * into elementary quarter-turn MoveIds.
 */
export function parseNotation(notation: string): MoveId[] {
  const tokens = notation
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);

  const result: MoveId[] = [];
  for (const raw of tokens) {
    let token = raw.replace(/[’`]/g, "'");
    let count = 1;
    let prime = false;

    if (token.endsWith('2')) {
      count = 2;
      token = token.slice(0, -1);
    }
    if (token.endsWith("'")) {
      prime = true;
      token = token.slice(0, -1);
    }
    if (token.endsWith('2')) {
      count = 2;
      token = token.slice(0, -1);
    }

    // Support Rw/Lw/Uw/Dw/Fw/Bw aliases
    if (token.length === 2 && token[1].toLowerCase() === 'w') {
      token = token[0].toLowerCase();
    }

    if (!(token in BASE_MOVE_DEFS)) {
      throw new Error(`Unknown Rubik move token: "${raw}"`);
    }

    const base = token as BaseMove;
    const moveId: MoveId = prime ? `${base}'` : base;
    for (let i = 0; i < count; i++) {
      result.push(moveId);
    }
  }
  return result;
}

export interface NotationValidationResult {
  ok: boolean;
  moves: MoveId[];
  normalized: string;
  error?: string;
}

export function validateNotation(input: string): NotationValidationResult {
  const cleaned = input.trim();
  if (!cleaned) {
    return { ok: false, moves: [], normalized: '', error: 'Empty notation' };
  }
  try {
    const moves = parseNotation(cleaned);
    const normalized = cleaned.replace(/[’`]/g, "'").split(/[\s,]+/).filter(Boolean).join(' ');
    return { ok: true, moves, normalized };
  } catch (err) {
    return {
      ok: false,
      moves: [],
      normalized: '',
      error: err instanceof Error ? err.message : 'Invalid notation',
    };
  }
}
