import { CubeState } from './cubeState';
import { computeLiveSolveHint } from './liveHint';
import { parseNotation } from './moves';
import type { FaceColor, FaceKey, MoveId } from './types';
import {
  CFOP_ALGORITHMS,
  getCfopMoves,
  type CfopAlgorithm,
} from '../tutorial/cfopAlgorithms';

export type CfopStage = 'solved' | 'pll' | 'oll' | 'f2l' | 'cross';

export interface CfopMatchedAlgorithm {
  algorithmId: string;
  category: 'f2l' | 'oll' | 'pll';
  matchKind: 'exact' | 'two-look' | 'preview';
  /** Rotation / AUF setup prefix before executing the algorithm (e.g. "U", "y U'", "") */
  setupHint: string;
  reasonVi: string;
  reasonEn: string;
}

export interface CfopAnalysisResult {
  stage: CfopStage;
  recommendedCategory: 'f2l' | 'oll' | 'pll';
  orientMoves: string;
  crossSolvedCount: number;
  f2lSolvedCount: number;
  ollSolved: boolean;
  pllSkip: boolean;
  summaryVi: string;
  summaryEn: string;
  matches: CfopMatchedAlgorithm[];
}

const PRE_AUFS: readonly string[] = ['', 'U', 'U2', "U'"];
const Y_ROTS: readonly string[] = ['', 'y', 'y2', "y'"];
const ORIENT_CANDIDATES: readonly string[] = ['', 'x2', 'x', "x'", 'z', "z'"];

const COLOR_NAME_VI: Record<FaceColor, string> = {
  W: 'Trắng',
  Y: 'Vàng',
  G: 'Xanh lá',
  B: 'Xanh dương',
  R: 'Đỏ',
  O: 'Cam',
};

const COLOR_NAME_EN: Record<FaceColor, string> = {
  W: 'White',
  Y: 'Yellow',
  G: 'Green',
  B: 'Blue',
  R: 'Red',
  O: 'Orange',
};

const F2L_ALGS: readonly CfopAlgorithm[] = CFOP_ALGORITHMS.filter((a) => a.category === 'f2l');
const OLL_ALGS: readonly CfopAlgorithm[] = CFOP_ALGORITHMS.filter((a) => a.category === 'oll');
const PLL_ALGS: readonly CfopAlgorithm[] = CFOP_ALGORITHMS.filter((a) => a.category === 'pll');

const algMovesCache = new Map<string, MoveId[]>();
function getCachedAlgMoves(alg: CfopAlgorithm): MoveId[] {
  let moves = algMovesCache.get(alg.id);
  if (!moves) {
    moves = getCfopMoves(alg);
    algMovesCache.set(alg.id, moves);
  }
  return moves;
}

function cubieAt(state: CubeState, x: number, y: number, z: number) {
  return state.cubies.find((c) => c.x === x && c.y === y && c.z === z)!;
}

function getCenters(state: CubeState): Record<FaceKey, FaceColor> {
  return {
    U: cubieAt(state, 0, 1, 0).stickers.U!,
    D: cubieAt(state, 0, -1, 0).stickers.D!,
    F: cubieAt(state, 0, 0, 1).stickers.F!,
    B: cubieAt(state, 0, 0, -1).stickers.B!,
    R: cubieAt(state, 1, 0, 0).stickers.R!,
    L: cubieAt(state, -1, 0, 0).stickers.L!,
  };
}

function countSolvedCrossEdges(state: CubeState): number {
  const c = getCenters(state);
  const checks: [number, number, FaceKey][] = [
    [0, 1, 'F'],
    [1, 0, 'R'],
    [0, -1, 'B'],
    [-1, 0, 'L'],
  ];
  let count = 0;
  for (const [x, z, side] of checks) {
    const edge = cubieAt(state, x, -1, z);
    if (edge.stickers.D === c.D && edge.stickers[side] === c[side]) {
      count++;
    }
  }
  return count;
}

interface SlotDef {
  x: -1 | 1;
  z: -1 | 1;
  sideX: 'R' | 'L';
  sideZ: 'F' | 'B';
}

const F2L_SLOTS: readonly SlotDef[] = [
  { x: 1, z: 1, sideX: 'R', sideZ: 'F' },   // FR
  { x: 1, z: -1, sideX: 'R', sideZ: 'B' },  // BR
  { x: -1, z: -1, sideX: 'L', sideZ: 'B' }, // BL
  { x: -1, z: 1, sideX: 'L', sideZ: 'F' },  // FL
];

function isSlotSolved(state: CubeState, slot: SlotDef, c: Record<FaceKey, FaceColor>): boolean {
  const corner = cubieAt(state, slot.x, -1, slot.z);
  const edge = cubieAt(state, slot.x, 0, slot.z);
  return (
    corner.stickers.D === c.D &&
    corner.stickers[slot.sideX] === c[slot.sideX] &&
    corner.stickers[slot.sideZ] === c[slot.sideZ] &&
    edge.stickers[slot.sideX] === c[slot.sideX] &&
    edge.stickers[slot.sideZ] === c[slot.sideZ]
  );
}

function getSolvedSlotMask(state: CubeState): boolean[] {
  const c = getCenters(state);
  return F2L_SLOTS.map((slot) => isSlotSolved(state, slot, c));
}

function countSolvedF2lSlots(state: CubeState): number {
  return getSolvedSlotMask(state).filter(Boolean).length;
}

function isOllOriented(state: CubeState): boolean {
  const uColor = cubieAt(state, 0, 1, 0).stickers.U!;
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      if (cubieAt(state, x, 1, z).stickers.U !== uColor) return false;
    }
  }
  return true;
}

function isSolvedUpToAuf(state: CubeState): boolean {
  for (const post of PRE_AUFS) {
    const test = state.clone();
    if (post) test.applyMoves(parseNotation(post));
    if (test.isSolved()) return true;
  }
  return false;
}

function joinSetup(parts: readonly string[]): string {
  return parts.filter(Boolean).join(' ').trim();
}

/**
 * Picks the best whole-cube orientation placing the most complete Cross/F2L face on D (Bottom),
 * defaulting to White on Bottom (standard CFOP) on ties.
 */
function pickBestCfopOrientation(cubeState: CubeState): {
  norm: CubeState;
  orientMoves: string;
  crossSolved: number;
  f2lSolved: number;
} {
  let bestNorm = cubeState.clone();
  let bestOrient = '';
  let bestCross = 0;
  let bestF2l = 0;
  let bestScore = -1;

  for (const orient of ORIENT_CANDIDATES) {
    const candidate = cubeState.clone();
    if (orient) candidate.applyMoves(parseNotation(orient));
    const cross = countSolvedCrossEdges(candidate);
    const f2l = cross === 4 ? countSolvedF2lSlots(candidate) : 0;
    const dColor = cubieAt(candidate, 0, -1, 0).stickers.D!;

    const score =
      f2l * 1000 +
      cross * 100 +
      (dColor === 'W' ? 20 : 0) +
      (orient === '' ? 4 : 0);

    if (score > bestScore) {
      bestScore = score;
      bestNorm = candidate;
      bestOrient = orient;
      bestCross = cross;
      bestF2l = f2l;
    }
  }

  return { norm: bestNorm, orientMoves: bestOrient, crossSolved: bestCross, f2lSolved: bestF2l };
}

/** Exact 21/21 WCA PLL recognition up to pre-AUF and post-AUF. */
function detectPllMatches(norm: CubeState, orientMoves: string): {
  pllSkip: boolean;
  matches: CfopMatchedAlgorithm[];
} {
  if (isSolvedUpToAuf(norm)) {
    return { pllSkip: true, matches: [] };
  }

  const matches: CfopMatchedAlgorithm[] = [];
  for (const alg of PLL_ALGS) {
    const algMoves = getCachedAlgMoves(alg);
    for (const pre of PRE_AUFS) {
      const test = norm.clone();
      if (pre) test.applyMoves(parseNotation(pre));
      test.applyMoves(algMoves);
      if (isSolvedUpToAuf(test)) {
        const setupHint = joinSetup([orientMoves, pre]);
        matches.push({
          algorithmId: alg.id,
          category: 'pll',
          matchKind: 'exact',
          setupHint,
          reasonVi: setupHint
            ? `Khớp chính xác PLL hiện tại (xoay ${setupHint} trước khi chạy)`
            : 'Khớp chính xác PLL hiện tại — chạy trực tiếp để giải xong!',
          reasonEn: setupHint
            ? `Exact PLL match (do ${setupHint} first)`
            : 'Exact PLL match — run directly to solve!',
        });
        break;
      }
    }
  }
  return { pllSkip: false, matches };
}

/** Exact 1-Look OLL + guaranteed 2-Look OLL fallback (covers 100% of all 57 WCA OLLs). */
function detectOllMatches(norm: CubeState, orientMoves: string): CfopMatchedAlgorithm[] {
  const exactMatches: CfopMatchedAlgorithm[] = [];

  for (const alg of OLL_ALGS) {
    const algMoves = getCachedAlgMoves(alg);
    for (const pre of PRE_AUFS) {
      const test = norm.clone();
      if (pre) test.applyMoves(parseNotation(pre));
      test.applyMoves(algMoves);
      if (
        isOllOriented(test) &&
        countSolvedCrossEdges(test) === 4 &&
        countSolvedF2lSlots(test) === 4
      ) {
        const setupHint = joinSetup([orientMoves, pre]);
        exactMatches.push({
          algorithmId: alg.id,
          category: 'oll',
          matchKind: 'exact',
          setupHint,
          reasonVi: setupHint
            ? `Khớp chính xác 1-Look OLL (xoay ${setupHint} trước)`
            : 'Khớp chính xác 1-Look OLL hiện tại!',
          reasonEn: setupHint
            ? `Exact 1-Look OLL match (do ${setupHint} first)`
            : 'Exact 1-Look OLL match!',
        });
        break;
      }
    }
  }

  if (exactMatches.length > 0) return exactMatches;

  // 2-Look OLL Edge Orientation fallback (Dot / Line / L-Shape)
  const uColor = cubieAt(norm, 0, 1, 0).stickers.U!;
  const uf = cubieAt(norm, 0, 1, 1).stickers.U === uColor;
  const ur = cubieAt(norm, 1, 1, 0).stickers.U === uColor;
  const ub = cubieAt(norm, 0, 1, -1).stickers.U === uColor;
  const ul = cubieAt(norm, -1, 1, 0).stickers.U === uColor;
  const edgeCount = [uf, ur, ub, ul].filter(Boolean).length;

  if (edgeCount === 0) {
    return [
      {
        algorithmId: 'oll-dot',
        category: 'oll',
        matchKind: 'two-look',
        setupHint: orientMoves,
        reasonVi: '2-Look OLL (0 cạnh mặt trên) → Dùng OLL 2 (Dot) tạo dấu cộng trước',
        reasonEn: '2-Look OLL (0 top edges) → Use OLL 2 (Dot) to build the top cross',
      },
    ];
  }

  if (edgeCount === 2) {
    if ((ul && ur) || (uf && ub)) {
      const pre = ul && ur ? '' : 'U';
      const setupHint = joinSetup([orientMoves, pre]);
      return [
        {
          algorithmId: 'oll-45',
          category: 'oll',
          matchKind: 'two-look',
          setupHint,
          reasonVi: setupHint
            ? `2-Look OLL (Đường thẳng) → Xoay ${setupHint} cho thanh nằm ngang rồi dùng OLL 45`
            : '2-Look OLL (Đường thẳng ngang) → Dùng OLL 45 tạo dấu cộng',
          reasonEn: setupHint
            ? `2-Look OLL (Line) → Do ${setupHint} to align horizontally, then OLL 45`
            : '2-Look OLL (Horizontal Line) → Use OLL 45 to build the cross',
        },
      ];
    }

    // Adjacent 2 edges (L-Shape): OLL 44 (`f R U R' U' f'`) solves L placed at UF + UR
    let preForL = '';
    for (const pre of PRE_AUFS) {
      const t = norm.clone();
      if (pre) t.applyMoves(parseNotation(pre));
      const tUf = cubieAt(t, 0, 1, 1).stickers.U === uColor;
      const tUr = cubieAt(t, 1, 1, 0).stickers.U === uColor;
      if (tUf && tUr) {
        preForL = pre;
        break;
      }
    }
    const setupHint = joinSetup([orientMoves, preForL]);
    return [
      {
        algorithmId: 'oll-44',
        category: 'oll',
        matchKind: 'two-look',
        setupHint,
        reasonVi: setupHint
          ? `2-Look OLL (Chữ L) → Xoay ${setupHint} đưa chữ L về Trước-Phải rồi dùng OLL 44`
          : '2-Look OLL (Chữ L ở Trước-Phải) → Dùng OLL 44 tạo dấu cộng',
        reasonEn: setupHint
          ? `2-Look OLL (L-Shape) → Do ${setupHint} to place L at Front-Right, then OLL 44`
          : '2-Look OLL (L-Shape at Front-Right) → Use OLL 44 to build the cross',
      },
    ];
  }

  return [];
}

/** Exact multi-slot F2L recognition across all 4 slots (bringing each unsolved slot to FR via y). */
function detectF2lMatches(
  norm: CubeState,
  orientMoves: string,
  matchKind: 'exact' | 'preview',
): CfopMatchedAlgorithm[] {
  const byAlgId = new Map<string, CfopMatchedAlgorithm>();

  for (const yRot of Y_ROTS) {
    const slotCube = norm.clone();
    if (yRot) slotCube.applyMoves(parseNotation(yRot));

    const centers = getCenters(slotCube);
    const frSlot = F2L_SLOTS[0]; // FR
    if (isSlotSolved(slotCube, frSlot, centers)) continue;

    const beforeMask = getSolvedSlotMask(slotCube);
    const slotLabelVi = `${COLOR_NAME_VI[centers.F]}–${COLOR_NAME_VI[centers.R]}`;
    const slotLabelEn = `${COLOR_NAME_EN[centers.F]}–${COLOR_NAME_EN[centers.R]}`;

    for (const alg of F2L_ALGS) {
      if (byAlgId.has(alg.id)) continue;
      const algMoves = getCachedAlgMoves(alg);

      for (const pre of PRE_AUFS) {
        const test = slotCube.clone();
        if (pre) test.applyMoves(parseNotation(pre));
        test.applyMoves(algMoves);

        if (countSolvedCrossEdges(test) < 4) continue;
        const afterMask = getSolvedSlotMask(test);
        // Must solve FR slot AND preserve every previously solved slot!
        if (!afterMask[0]) continue;
        let preserved = true;
        for (let i = 1; i < 4; i++) {
          if (beforeMask[i] && !afterMask[i]) {
            preserved = false;
            break;
          }
        }
        if (!preserved) continue;

        const setupHint = joinSetup([orientMoves, yRot, pre]);
        byAlgId.set(alg.id, {
          algorithmId: alg.id,
          category: 'f2l',
          matchKind,
          setupHint,
          reasonVi:
            matchKind === 'exact'
              ? `Khớp khe ${slotLabelVi}${setupHint ? ` (xoay ${setupHint} trước)` : ' (ngay góc hiện tại)'}`
              : `Dự kiến khe ${slotLabelVi} sau Cross${setupHint ? ` (${setupHint})` : ''}`,
          reasonEn:
            matchKind === 'exact'
              ? `Matches ${slotLabelEn} slot${setupHint ? ` (do ${setupHint} first)` : ' (ready at FR)'}`
              : `Preview ${slotLabelEn} slot after Cross${setupHint ? ` (${setupHint})` : ''}`,
        });
        break;
      }
    }
  }

  return Array.from(byAlgId.values());
}

/**
 * Simulates completing only the Cross (using our existing liveHint solver, bounded to 12 steps)
 * so fresh scrambles can immediately preview upcoming F2L cases!
 */
function simulateCrossCompletion(cubeState: CubeState): CubeState | null {
  const sim = cubeState.clone();
  for (let step = 0; step < 12; step++) {
    const orient = pickBestCfopOrientation(sim);
    if (orient.crossSolved === 4) {
      return orient.norm;
    }
    const hint = computeLiveSolveHint(sim);
    if (hint.solved || hint.moves.length === 0 || hint.stageNumber > 1) {
      break;
    }
    sim.applyMoves(hint.moves);
  }
  const finalOrient = pickBestCfopOrientation(sim);
  return finalOrient.crossSolved === 4 ? finalOrient.norm : null;
}

/**
 * Analyzes the current Rubik's Cube state (any orientation, any stage of a scramble/solve)
 * and returns the exact matching F2L / OLL / PLL algorithms to prioritize at the top of the sheet.
 */
export function analyzeCfopState(cubeState: CubeState): CfopAnalysisResult {
  if (cubeState.isSolved()) {
    return {
      stage: 'solved',
      recommendedCategory: 'pll',
      orientMoves: '',
      crossSolvedCount: 4,
      f2lSolvedCount: 4,
      ollSolved: true,
      pllSkip: true,
      summaryVi: 'Khối Rubik hiện đã giải xong! Hãy Scramble để phân tích tình huống F2L / OLL / PLL.',
      summaryEn: 'Cube is already solved! Scramble to analyze live F2L / OLL / PLL cases.',
      matches: [],
    };
  }

  const { norm, orientMoves, crossSolved, f2lSolved } = pickBestCfopOrientation(cubeState);

  // 1. PLL Stage (All 4 F2L + OLL complete)
  if (crossSolved === 4 && f2lSolved === 4 && isOllOriented(norm)) {
    const { pllSkip, matches } = detectPllMatches(norm, orientMoves);
    return {
      stage: 'pll',
      recommendedCategory: 'pll',
      orientMoves,
      crossSolvedCount: 4,
      f2lSolvedCount: 4,
      ollSolved: true,
      pllSkip,
      summaryVi: pllSkip
        ? '🎯 Giai đoạn PLL Skip — chỉ cần xoay chỉnh tầng trên (AUF: U / U\' / U2) là hoàn thành!'
        : `🎯 Đang ở giai đoạn PLL — đã đẩy ${matches.length} công thức PLL khớp chính xác lên đầu!`,
      summaryEn: pllSkip
        ? '🎯 PLL Skip — just align the top layer (AUF: U / U\' / U2) to finish!'
        : `🎯 Live PLL detected — prioritized ${matches.length} exact PLL match(es) at the top!`,
      matches,
    };
  }

  // 2. OLL Stage (All 4 F2L complete, top face not oriented)
  if (crossSolved === 4 && f2lSolved === 4) {
    const matches = detectOllMatches(norm, orientMoves);
    const isExact = matches.some((m) => m.matchKind === 'exact');
    return {
      stage: 'oll',
      recommendedCategory: 'oll',
      orientMoves,
      crossSolvedCount: 4,
      f2lSolvedCount: 4,
      ollSolved: false,
      pllSkip: false,
      summaryVi: isExact
        ? '🎯 Đang ở giai đoạn OLL — đã đẩy công thức 1-Look OLL khớp chính xác lên đầu!'
        : '🎯 Đang ở giai đoạn OLL — đã đẩy bước 2-Look OLL tương ứng lên đầu!',
      summaryEn: isExact
        ? '🎯 Live OLL detected — prioritized exact 1-Look OLL match at the top!'
        : '🎯 Live OLL detected — prioritized the exact 2-Look OLL step at the top!',
      matches,
    };
  }

  // 3. F2L Stage (Cross complete, 1..4 F2L slots remaining)
  if (crossSolved === 4) {
    const matches = detectF2lMatches(norm, orientMoves, 'exact');
    return {
      stage: 'f2l',
      recommendedCategory: 'f2l',
      orientMoves,
      crossSolvedCount: 4,
      f2lSolvedCount: f2lSolved,
      ollSolved: false,
      pllSkip: false,
      summaryVi:
        matches.length > 0
          ? `🎯 Đang ở giai đoạn F2L (${f2lSolved}/4 cặp xong) — đã đẩy ${matches.length} công thức F2L khớp trực tiếp lên đầu!`
          : `🎯 Đang ở giai đoạn F2L (${f2lSolved}/4 cặp xong) — tách viên kẹt lên tầng U rồi ghép cặp vào khe trống.`,
      summaryEn:
        matches.length > 0
          ? `🎯 Live F2L (${f2lSolved}/4 pairs done) — prioritized ${matches.length} direct F2L match(es) at the top!`
          : `🎯 Live F2L (${f2lSolved}/4 pairs done) — extract stuck pieces to U layer to form your next pair.`,
      matches,
    };
  }

  // 4. Fresh Scramble / Cross Stage: simulate completing Cross to preview upcoming F2L cases!
  const afterCross = simulateCrossCompletion(cubeState);
  const previewMatches = afterCross ? detectF2lMatches(afterCross, '', 'preview') : [];

  return {
    stage: 'cross',
    recommendedCategory: 'f2l',
    orientMoves,
    crossSolvedCount: crossSolved,
    f2lSolvedCount: 0,
    ollSolved: false,
    pllSkip: false,
    summaryVi:
      previewMatches.length > 0
        ? `🔍 Đang ở bước Cross (${crossSolved}/4 cạnh) — dự đoán ${previewMatches.length} công thức F2L đầu tiên sau Cross ở trên cùng!`
        : `🔍 Đang ở bước Cross (${crossSolved}/4 cạnh) — hoàn thành dấu cộng đáy để tự động nhận diện F2L, OLL, PLL!`,
    summaryEn:
      previewMatches.length > 0
        ? `🔍 Cross stage (${crossSolved}/4 edges) — previewing ${previewMatches.length} upcoming F2L case(s) at the top!`
        : `🔍 Cross stage (${crossSolved}/4 edges) — complete the bottom cross for live F2L, OLL & PLL detection!`,
    matches: previewMatches,
  };
}
