import { CubeState } from './cubeState';
import { computeLiveSolveHint } from './liveHint';
import type { CubieState, FaceColor, FaceKey, LayerCoord } from './types';

export type FaceGridMap = Record<FaceKey, FaceColor[]>;

export const FACE_KEYS: readonly FaceKey[] = ['U', 'R', 'F', 'D', 'L', 'B'];
export const ALL_FACE_COLORS: readonly FaceColor[] = ['W', 'Y', 'G', 'B', 'R', 'O'];

export const STANDARD_CENTER_COLOR: Record<FaceKey, FaceColor> = {
  U: 'W',
  D: 'Y',
  F: 'G',
  B: 'B',
  R: 'R',
  L: 'O',
};

/**
 * Maps (face, index 0..8 top-to-bottom, left-to-right when looking straight at that face)
 * to exact cubie integer coordinates (x, y, z) in {-1, 0, 1}.
 */
export function faceIndexToCoord(
  face: FaceKey,
  index: number,
): readonly [LayerCoord, LayerCoord, LayerCoord] {
  const row = Math.floor(index / 3); // 0, 1, 2 (top -> bottom)
  const col = index % 3; // 0, 1, 2 (left -> right)
  const a = (row - 1) as LayerCoord;
  const b = (col - 1) as LayerCoord;

  switch (face) {
    case 'U':
      return [b, 1, a];
    case 'D':
      return [b, -1, (-a === 0 ? 0 : -a) as LayerCoord];
    case 'F':
      return [b, (-a === 0 ? 0 : -a) as LayerCoord, 1];
    case 'B':
      return [(-b === 0 ? 0 : -b) as LayerCoord, (-a === 0 ? 0 : -a) as LayerCoord, -1];
    case 'R':
      return [1, (-a === 0 ? 0 : -a) as LayerCoord, (-b === 0 ? 0 : -b) as LayerCoord];
    case 'L':
      return [-1, (-a === 0 ? 0 : -a) as LayerCoord, b];
  }
}

export function createSolvedFaceGrids(): FaceGridMap {
  return {
    U: Array(9).fill('W'),
    D: Array(9).fill('Y'),
    F: Array(9).fill('G'),
    B: Array(9).fill('B'),
    R: Array(9).fill('R'),
    L: Array(9).fill('O'),
  };
}

export function cubeStateToFaceGrids(state: CubeState): FaceGridMap {
  const byPos = new Map<string, CubieState>();
  for (const c of state.cubies) {
    byPos.set(`${c.x},${c.y},${c.z}`, c);
  }

  const grids = {} as FaceGridMap;
  for (const face of FACE_KEYS) {
    const arr: FaceColor[] = [];
    for (let i = 0; i < 9; i++) {
      const [x, y, z] = faceIndexToCoord(face, i);
      arr.push(byPos.get(`${x},${y},${z}`)?.stickers[face] ?? STANDARD_CENTER_COLOR[face]);
    }
    grids[face] = arr;
  }
  return grids;
}

export function countFaceColors(grids: FaceGridMap): Record<FaceColor, number> {
  const counts: Record<FaceColor, number> = { W: 0, Y: 0, G: 0, B: 0, R: 0, O: 0 };
  for (const face of FACE_KEYS) {
    for (const col of grids[face]) {
      counts[col] = (counts[col] ?? 0) + 1;
    }
  }
  return counts;
}

export interface CubeImportValidationResult {
  ok: boolean;
  state: CubeState | null;
  errorVi?: string;
  errorEn?: string;
}

const COLOR_LABEL_VI: Record<FaceColor, string> = {
  W: 'Trắng',
  Y: 'Vàng',
  G: 'Xanh lá',
  B: 'Xanh dương',
  R: 'Đỏ',
  O: 'Cam',
};

const COLOR_LABEL_EN: Record<FaceColor, string> = {
  W: 'White',
  Y: 'Yellow',
  G: 'Green',
  B: 'Blue',
  R: 'Red',
  O: 'Orange',
};

function pieceColorKey(colors: readonly FaceColor[]): string {
  return [...colors].sort().join('');
}

/**
 * Validates all 54 stickers (color counts, unique centers, unique 12 edges & 8 corners,
 * orientation parity, permutation parity, and full solvability) and builds an exact CubeState.
 */
export function validateAndBuildCubeState(grids: FaceGridMap): CubeImportValidationResult {
  // 1. Validate 9 stickers per face and exact color counts (9 each)
  for (const face of FACE_KEYS) {
    if (!grids[face] || grids[face].length !== 9) {
      return {
        ok: false,
        state: null,
        errorVi: `Mặt ${face} chưa đủ 9 ô màu.`,
        errorEn: `Face ${face} does not have 9 stickers.`,
      };
    }
  }

  const counts = countFaceColors(grids);
  const badColors = ALL_FACE_COLORS.filter((c) => counts[c] !== 9);
  if (badColors.length > 0) {
    const summaryVi = badColors.map((c) => `${COLOR_LABEL_VI[c]}: ${counts[c]}/9`).join(', ');
    const summaryEn = badColors.map((c) => `${COLOR_LABEL_EN[c]}: ${counts[c]}/9`).join(', ');
    return {
      ok: false,
      state: null,
      errorVi: `Số lượng màu chưa cân bằng (mỗi màu phải đúng 9 ô): ${summaryVi}.`,
      errorEn: `Unbalanced color counts (each color must appear 9 times): ${summaryEn}.`,
    };
  }

  // 2. Validate centers are 6 distinct standard colors
  const centerColors = FACE_KEYS.map((f) => grids[f][4]);
  if (new Set(centerColors).size !== 6) {
    return {
      ok: false,
      state: null,
      errorVi: '6 ô tâm giữa phải có 6 màu khác nhau.',
      errorEn: 'All 6 center stickers must have distinct colors.',
    };
  }

  // Verify opposite centers match WCA opposites (W<->Y, G<->B, R<->O)
  const oppPairs: [FaceKey, FaceKey][] = [
    ['U', 'D'],
    ['F', 'B'],
    ['R', 'L'],
  ];
  const validOpposites = new Set(['WY', 'YW', 'GB', 'BG', 'RO', 'OR']);
  for (const [f1, f2] of oppPairs) {
    if (!validOpposites.has(`${grids[f1][4]}${grids[f2][4]}`)) {
      return {
        ok: false,
        state: null,
        errorVi: `Tâm mặt đối diện (${f1}/${f2}) không đúng cặp màu chuẩn WCA (Trắng-Vàng, Xanh lá-Xanh dương, Đỏ-Cam).`,
        errorEn: `Opposite centers (${f1}/${f2}) do not match standard WCA opposite pairs.`,
      };
    }
  }

  // 3. Build sticker map per (x,y,z) coordinate from grids
  const coordStickers = new Map<string, Record<FaceKey, FaceColor | null>>();
  for (const x of [-1, 0, 1] as const) {
    for (const y of [-1, 0, 1] as const) {
      for (const z of [-1, 0, 1] as const) {
        coordStickers.set(`${x},${y},${z}`, {
          U: null,
          D: null,
          F: null,
          B: null,
          R: null,
          L: null,
        });
      }
    }
  }

  for (const face of FACE_KEYS) {
    for (let i = 0; i < 9; i++) {
      const [x, y, z] = faceIndexToCoord(face, i);
      coordStickers.get(`${x},${y},${z}`)![face] = grids[face][i];
    }
  }

  // 4. Match every physical cubie slot to its unique solved cubie ID (validates all 12 edges + 8 corners + 6 centers!)
  const solvedReference = CubeState.createSolvedCubies();
  const refByColorKey = new Map<string, CubieState>();
  for (const ref of solvedReference) {
    const cols = Object.values(ref.stickers).filter((v): v is FaceColor => v !== null);
    refByColorKey.set(pieceColorKey(cols), ref);
  }

  const usedIds = new Set<number>();
  const builtCubies: CubieState[] = [];

  for (const x of [-1, 0, 1] as const) {
    for (const y of [-1, 0, 1] as const) {
      for (const z of [-1, 0, 1] as const) {
        const stickers = coordStickers.get(`${x},${y},${z}`)!;
        const cols = Object.values(stickers).filter((v): v is FaceColor => v !== null);
        // Check no duplicate color on the same cubie
        if (new Set(cols).size !== cols.length) {
          return {
            ok: false,
            state: null,
            errorVi: 'Phát hiện 1 viên có 2 mặt trùng màu — hãy kiểm tra lại các ô bạn vừa tô.',
            errorEn: 'Found a piece with duplicate colors on two faces — please re-check your stickers.',
          };
        }

        const key = pieceColorKey(cols);
        const matchedRef = refByColorKey.get(key);
        if (!matchedRef) {
          return {
            ok: false,
            state: null,
            errorVi: `Tổ hợp màu (${cols.map((c) => COLOR_LABEL_VI[c]).join('-')}) không tồn tại trên khối Rubik chuẩn.`,
            errorEn: `Piece color combination (${cols.map((c) => COLOR_LABEL_EN[c]).join('-')}) does not exist on a standard cube.`,
          };
        }

        if (usedIds.has(matchedRef.id)) {
          return {
            ok: false,
            state: null,
            errorVi: `Viên (${cols.map((c) => COLOR_LABEL_VI[c]).join('-')}) bị lặp lại 2 lần — hãy kiểm tra lại màu sắc.`,
            errorEn: `Duplicate piece (${cols.map((c) => COLOR_LABEL_EN[c]).join('-')}) detected — please re-check.`,
          };
        }
        usedIds.add(matchedRef.id);

        builtCubies.push({
          id: matchedRef.id,
          x,
          y,
          z,
          stickers,
        });
      }
    }
  }

  // 5. Verify corner chirality (each corner's 3 colors must have valid clockwise cyclic order)
  const isCornerChiralityValid = (c: CubieState): boolean => {
    // Check determinant of mapping (ref face normals -> current face normals) === +1
    const ref = solvedReference.find((r) => r.id === c.id)!;
    const faceVec: Record<FaceKey, [number, number, number]> = {
      R: [1, 0, 0],
      L: [-1, 0, 0],
      U: [0, 1, 0],
      D: [0, -1, 0],
      F: [0, 0, 1],
      B: [0, 0, -1],
    };
    const pairs: { refV: [number, number, number]; curV: [number, number, number] }[] = [];
    for (const fRef of FACE_KEYS) {
      const col = ref.stickers[fRef];
      if (!col) continue;
      const fCur = FACE_KEYS.find((fk) => c.stickers[fk] === col)!;
      pairs.push({ refV: faceVec[fRef], curV: faceVec[fCur] });
    }
    if (pairs.length !== 3) return true;
    const det3 = (a: [number, number, number], b: [number, number, number], d: [number, number, number]) =>
      a[0] * (b[1] * d[2] - b[2] * d[1]) -
      a[1] * (b[0] * d[2] - b[2] * d[0]) +
      a[2] * (b[0] * d[1] - b[1] * d[0]);
    const detRef = det3(pairs[0].refV, pairs[1].refV, pairs[2].refV);
    const detCur = det3(pairs[0].curV, pairs[1].curV, pairs[2].curV);
    return detRef === detCur;
  };

  for (const c of builtCubies) {
    if (Math.abs(c.x) + Math.abs(c.y) + Math.abs(c.z) === 3 && !isCornerChiralityValid(c)) {
      const cols = Object.values(c.stickers).filter((v): v is FaceColor => v !== null);
      return {
        ok: false,
        state: null,
        errorVi: `Viên góc (${cols.map((col) => COLOR_LABEL_VI[col]).join('-')}) bị ngược chiều màu (2 màu trên góc bị đảo vị trí cho nhau).`,
        errorEn: `Corner (${cols.map((col) => COLOR_LABEL_EN[col]).join('-')}) has mirrored sticker order.`,
      };
    }
  }

  const candidate = new CubeState(builtCubies);

  // 6. Final physical solvability proof via our deterministic LBL solver!
  // Any unsolvable parity (1 twisted corner, 1 flipped edge, or odd swap parity) will fail to converge.
  const testClone = candidate.clone();
  let guard = 0;
  while (!testClone.isSolved() && guard < 65) {
    const hint = computeLiveSolveHint(testClone);
    if (hint.solved) break;
    if (hint.moves.length === 0) break;
    testClone.applyMoves(hint.moves);
    guard++;
  }

  if (!testClone.isSolved()) {
    return {
      ok: false,
      state: null,
      errorVi:
        'Trạng thái Rubik không thể giải được (có thể do 1 góc bị vặn, 1 cạnh bị lật ngược, hoặc 2 viên bị đổi chỗ cho nhau). Hãy kiểm tra lại màu từng ô!',
      errorEn:
        'This cube state is physically unsolvable (twisted corner, flipped edge, or parity swap). Please double-check your stickers!',
    };
  }

  return { ok: true, state: candidate };
}
