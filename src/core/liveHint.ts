import { CubeState } from './cubeState';
import { mapViewRelativeMove, parseNotation } from './moves';
import type { FaceColor, FaceKey, MoveId, ViewBasis } from './types';

export interface LiveHintResult {
  solved: boolean;
  stageNumber: number; // 0..7 (8 = solved)
  totalStages: number;
  stageTitleVi: string;
  stageTitleEn: string;
  explanationVi: string;
  explanationEn: string;
  moves: MoveId[];
  formulaLabel: string;
}

type SideFace = 'F' | 'R' | 'B' | 'L';

const SIDE_ORDER: readonly SideFace[] = ['F', 'R', 'B', 'L'];

const SIDE_BASES: Record<SideFace, ViewBasis> = {
  F: { R: [1, 0, 0], U: [0, 1, 0], F: [0, 0, 1] },
  R: { R: [0, 0, -1], U: [0, 1, 0], F: [1, 0, 0] },
  B: { R: [-1, 0, 0], U: [0, 1, 0], F: [0, 0, -1] },
  L: { R: [0, 0, 1], U: [0, 1, 0], F: [-1, 0, 0] },
};

const SIDE_RIGHT: Record<SideFace, SideFace> = { F: 'R', R: 'B', B: 'L', L: 'F' };
const SIDE_LEFT: Record<SideFace, SideFace> = { F: 'L', L: 'B', B: 'R', R: 'F' };
const SIDE_OPP: Record<SideFace, SideFace> = { F: 'B', B: 'F', R: 'L', L: 'R' };

const SIDE_COORD: Record<SideFace, readonly [number, number]> = {
  F: [0, 1],
  R: [1, 0],
  B: [0, -1],
  L: [-1, 0],
};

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

function movesForSide(notation: string, side: SideFace): MoveId[] {
  const base = parseNotation(notation);
  const basis = SIDE_BASES[side];
  return base.map((m) => mapViewRelativeMove(m, basis));
}

function getCubieAt(state: CubeState, x: number, y: number, z: number) {
  return state.cubies.find((c) => c.x === x && c.y === y && c.z === z)!;
}

function getCenterColors(state: CubeState): Record<FaceKey, FaceColor> {
  return {
    U: getCubieAt(state, 0, 1, 0).stickers.U!,
    D: getCubieAt(state, 0, -1, 0).stickers.D!,
    F: getCubieAt(state, 0, 0, 1).stickers.F!,
    B: getCubieAt(state, 0, 0, -1).stickers.B!,
    R: getCubieAt(state, 1, 0, 0).stickers.R!,
    L: getCubieAt(state, -1, 0, 0).stickers.L!,
  };
}

function findPieceByColors(state: CubeState, colors: readonly FaceColor[]) {
  return state.cubies.find((c) => {
    const present = Object.values(c.stickers).filter((v): v is FaceColor => v !== null);
    if (present.length !== colors.length) return false;
    return colors.every((col) => present.includes(col));
  })!;
}

/** Compact quarter-turn MoveId[] into readable notation string (e.g. R R -> R2) */
export function formatMovesCompact(moves: readonly MoveId[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < moves.length) {
    if (i + 1 < moves.length && moves[i] === moves[i + 1]) {
      const base = moves[i].endsWith("'") ? moves[i].slice(0, -1) : moves[i];
      out.push(`${base}2`);
      i += 2;
    } else {
      out.push(moves[i]);
      i += 1;
    }
  }
  return out.join(' ');
}

function uTurnsToAlign(fromSide: SideFace, toSide: SideFace): MoveId[] {
  const fromIdx = SIDE_ORDER.indexOf(fromSide);
  const toIdx = SIDE_ORDER.indexOf(toSide);
  // U (CW from top) moves R(1) -> F(0), B(2) -> R(1), L(3) -> B(2), F(0) -> L(3)
  // So 1 U turn decreases index by 1 mod 4!
  const diff = (fromIdx - toIdx + 4) % 4;
  if (diff === 0) return [];
  if (diff === 1) return ['U'];
  if (diff === 2) return ['U', 'U'];
  return ["U'"];
}

function getEdgeSideAtY(x: number, z: number): SideFace {
  if (z === 1) return 'F';
  if (x === 1) return 'R';
  if (z === -1) return 'B';
  return 'L';
}

function getDfrCornerCoord(side: SideFace): [number, number, number] {
  const [fx, fz] = SIDE_COORD[side];
  const [rx, rz] = SIDE_COORD[SIDE_RIGHT[side]];
  return [fx + rx, -1, fz + rz];
}

function getUfrCornerCoord(side: SideFace): [number, number, number] {
  const [fx, fz] = SIDE_COORD[side];
  const [rx, rz] = SIDE_COORD[SIDE_RIGHT[side]];
  return [fx + rx, 1, fz + rz];
}

function getMiddleEdgeCoord(side: SideFace): [number, number, number] {
  const [fx, fz] = SIDE_COORD[side];
  const [rx, rz] = SIDE_COORD[SIDE_RIGHT[side]];
  return [fx + rx, 0, fz + rz];
}

function makeHint(
  stageNumber: number,
  stageTitleVi: string,
  stageTitleEn: string,
  explanationVi: string,
  explanationEn: string,
  moves: MoveId[],
): LiveHintResult {
  return {
    solved: false,
    stageNumber,
    totalStages: 7,
    stageTitleVi,
    stageTitleEn,
    explanationVi,
    explanationEn,
    moves,
    formulaLabel: formatMovesCompact(moves),
  };
}

/**
 * Analyzes ANY 3x3 CubeState and computes the next human-friendly Beginner Layer-by-Layer
 * sub-step, explanation, and exact move sequence to progress toward a full solve!
 */
export function computeLiveSolveHint(state: CubeState): LiveHintResult {
  if (state.isSolved()) {
    return {
      solved: true,
      stageNumber: 8,
      totalStages: 7,
      stageTitleVi: 'Khối Rubik đã hoàn thành!',
      stageTitleEn: 'Cube is Solved!',
      explanationVi: 'Tất cả 6 mặt đã đồng màu hoàn hảo. Bấm Scramble để thử thách lượt mới!',
      explanationEn: 'All 6 faces are solved! Press Scramble to start a fresh solve.',
      moves: [],
      formulaLabel: '',
    };
  }

  const centers = getCenterColors(state);

  // ============================================================================
  // STAGE 0: Put White center on Bottom (D) and Yellow center on Top (U)
  // ============================================================================
  if (centers.D !== 'W') {
    let rotMoves: MoveId[];
    if (centers.U === 'W') rotMoves = ['x', 'x'];
    else if (centers.F === 'W') rotMoves = ["x'"];
    else if (centers.B === 'W') rotMoves = ['x'];
    else if (centers.R === 'W') rotMoves = ['z'];
    else rotMoves = ["z'"];

    return makeHint(
      0,
      'Chuẩn bị hướng khối (Tâm Trắng xuống đáy)',
      'Orient Cube (White Center on Bottom)',
      'Đặt tâm Trắng ở mặt Dưới (D) và tâm Vàng ở mặt Trên (U) để dễ quan sát và áp dụng chuẩn 7 bước Layer-by-Layer.',
      'Place the White center on Bottom (D) and Yellow on Top (U) to follow the standard 7-step Layer-by-Layer method.',
      rotMoves,
    );
  }

  // ============================================================================
  // STAGE 1: White Cross on Bottom (D)
  // ============================================================================
  for (const side of SIDE_ORDER) {
    const sideColor = centers[side];
    const [tx, tz] = SIDE_COORD[side];
    const edge = findPieceByColors(state, ['W', sideColor]);
    const isSolved =
      edge.x === tx &&
      edge.y === -1 &&
      edge.z === tz &&
      edge.stickers.D === 'W' &&
      edge.stickers[side] === sideColor;

    if (isSolved) continue;

    const cVi = COLOR_NAME_VI[sideColor];
    const cEn = COLOR_NAME_EN[sideColor];

    // Case 1a: Edge is in D layer (wrong slot or flipped) -> kick straight up to U via s2
    if (edge.y === -1) {
      const curSide = getEdgeSideAtY(edge.x, edge.z);
      const moves = movesForSide('F2', curSide);
      return makeHint(
        1,
        'Bước 1/7: Dấu cộng trắng (Đáy)',
        'Step 1/7: White Cross (Bottom)',
        `Đưa cạnh Trắng-${cVi} đang kẹt ở tầng đáy lên tầng trên (U) để dễ ghép đúng màu tâm ${cVi}.`,
        `Lift the White-${cEn} edge from the bottom layer to U so we can align it with the ${cEn} center.`,
        moves,
      );
    }

    // Case 1b: Edge is in Middle layer (y === 0) -> safely pop up to U without breaking solved D edges
    if (edge.y === 0) {
      const slotSide = SIDE_ORDER.find((s) => {
        const [mx, my, mz] = getMiddleEdgeCoord(s);
        return edge.x === mx && edge.y === my && edge.z === mz;
      })!;
      // R lifts FR -> UR, U moves it safely away, R' restores DR intact!
      const moves = movesForSide("R U R'", slotSide);
      return makeHint(
        1,
        'Bước 1/7: Dấu cộng trắng (Đáy)',
        'Step 1/7: White Cross (Bottom)',
        `Nhấc cạnh Trắng-${cVi} từ tầng giữa lên tầng trên (U) mà không làm lệch các cạnh trắng đã giải.`,
        `Pop the White-${cEn} edge out of the middle layer to U without disturbing already-solved cross edges.`,
        moves,
      );
    }

    // Case 1c: Edge is in U layer (y === 1) -> align and insert!
    const curSide = getEdgeSideAtY(edge.x, edge.z);
    const alignMoves = uTurnsToAlign(curSide, side);
    if (edge.stickers.U === 'W') {
      const moves = [...alignMoves, ...movesForSide('F2', side)];
      return makeHint(
        1,
        'Bước 1/7: Dấu cộng trắng (Đáy)',
        'Step 1/7: White Cross (Bottom)',
        `Xoay tầng trên để khớp màu ${cVi} với tâm ${cVi}, rồi xoay mặt đó 180° để hạ cạnh Trắng-${cVi} xuống đáy.`,
        `Align the ${cEn} sticker with its center and turn that face 180° to drop the White-${cEn} edge into the bottom cross.`,
        moves,
      );
    } else {
      // Flipped on U (U = sideColor, side = W): align above `side`, then U' R' F R preserves all other D edges!
      const moves = [...alignMoves, ...movesForSide("U' R' F R", side)];
      return makeHint(
        1,
        'Bước 1/7: Dấu cộng trắng (Đáy)',
        'Step 1/7: White Cross (Bottom)',
        `Cạnh Trắng-${cVi} đang bị lật ngược trên tầng U — xoay căn vị trí rồi chèn nghiêng để mặt Trắng úp đúng xuống đáy.`,
        `The White-${cEn} edge is flipped on U — align and side-insert it cleanly so White lands on the bottom.`,
        moves,
      );
    }
  }

  // ============================================================================
  // STAGE 2: First Layer White Corners on Bottom (D)
  // ============================================================================
  for (const side of SIDE_ORDER) {
    const cFront = centers[side];
    const rightSide = SIDE_RIGHT[side];
    const cRight = centers[rightSide];
    const [tx, ty, tz] = getDfrCornerCoord(side);

    const corner = findPieceByColors(state, ['W', cFront, cRight]);
    const isSolved =
      corner.x === tx &&
      corner.y === ty &&
      corner.z === tz &&
      corner.stickers.D === 'W' &&
      corner.stickers[side] === cFront &&
      corner.stickers[rightSide] === cRight;

    if (isSolved) continue;

    const labelVi = `Trắng-${COLOR_NAME_VI[cFront]}-${COLOR_NAME_VI[cRight]}`;
    const labelEn = `White-${COLOR_NAME_EN[cFront]}-${COLOR_NAME_EN[cRight]}`;

    // If corner is in D layer (wrong slot or twisted) -> pop it to U safely
    if (corner.y === -1) {
      const curSlot = SIDE_ORDER.find((s) => {
        const [cx, cy, cz] = getDfrCornerCoord(s);
        return corner.x === cx && corner.y === cy && corner.z === cz;
      })!;
      const moves = movesForSide("R U R'", curSlot);
      return makeHint(
        2,
        'Bước 2/7: Hoàn thiện góc tầng 1',
        'Step 2/7: First Layer Corners',
        `Đẩy viên góc ${labelVi} đang bị sai vị trí/chiều ở tầng đáy lên tầng trên (U) để lắp lại.`,
        `Lift the mispositioned ${labelEn} corner from the bottom layer up to U so we can insert it cleanly.`,
        moves,
      );
    }

    // Corner is in U layer -> align directly above target slot (UFR relative to `side`)
    const curSlot = SIDE_ORDER.find((s) => {
      const [cx, cy, cz] = getUfrCornerCoord(s);
      return corner.x === cx && corner.y === cy && corner.z === cz;
    })!;
    const alignMoves = uTurnsToAlign(curSlot, side);

    // Check orientation AFTER aligning above `side`
    const sim = state.clone();
    sim.applyMoves(alignMoves);
    const alignedCorner = getCubieAt(sim, tx, 1, tz);

    let insertAlg: string;
    if (alignedCorner.stickers[rightSide] === 'W') {
      insertAlg = "R U R'";
    } else if (alignedCorner.stickers[side] === 'W') {
      insertAlg = "U R U' R'";
    } else {
      // White facing Up -> 3x Sexy or clean R U2 R' U' R U R'
      insertAlg = "R U2 R' U' R U R'";
    }

    const moves = [...alignMoves, ...movesForSide(insertAlg, side)];
    return makeHint(
      2,
      'Bước 2/7: Hoàn thiện góc tầng 1',
      'Step 2/7: First Layer Corners',
      `Đưa góc ${labelVi} lên ngay trên khe của nó rồi chèn xuống tầng 1 sao cho mặt Trắng úp xuống đáy.`,
      `Position the ${labelEn} corner above its slot and insert it into the first layer with White facing down.`,
      moves,
    );
  }

  // ============================================================================
  // STAGE 3: Middle Layer Edges (Layer 2)
  // ============================================================================
  for (const side of SIDE_ORDER) {
    const cFront = centers[side];
    const rightSide = SIDE_RIGHT[side];
    const cRight = centers[rightSide];
    const [tx, ty, tz] = getMiddleEdgeCoord(side);

    const edge = findPieceByColors(state, [cFront, cRight]);
    const isSolved =
      edge.x === tx &&
      edge.y === ty &&
      edge.z === tz &&
      edge.stickers[side] === cFront &&
      edge.stickers[rightSide] === cRight;

    if (isSolved) continue;

    const labelVi = `${COLOR_NAME_VI[cFront]}-${COLOR_NAME_VI[cRight]}`;
    const labelEn = `${COLOR_NAME_EN[cFront]}-${COLOR_NAME_EN[cRight]}`;

    // If edge is trapped in middle layer (wrong slot or flipped) -> eject to U with Right-Insert
    if (edge.y === 0) {
      const curSlot = SIDE_ORDER.find((s) => {
        const [mx, my, mz] = getMiddleEdgeCoord(s);
        return edge.x === mx && edge.y === my && edge.z === mz;
      })!;
      const moves = movesForSide("U R U' R' U' F' U F", curSlot);
      return makeHint(
        3,
        'Bước 3/7: Ghép 4 cạnh tầng 2',
        'Step 3/7: Middle Layer Edges',
        `Cạnh ${labelVi} đang kẹt sai ở tầng giữa — đẩy nó lên tầng trên (U) trước rồi ghép lại đúng chiều.`,
        `The ${labelEn} edge is stuck in the middle layer — eject it to U first so we can re-insert it properly.`,
        moves,
      );
    }

    // Edge is in U layer -> align its side sticker with its matching center
    const curSide = getEdgeSideAtY(edge.x, edge.z);
    const sideStickerColor = edge.stickers[curSide]!;
    const topStickerColor = edge.stickers.U!;

    const alignFace = SIDE_ORDER.find((s) => centers[s] === sideStickerColor)!;
    const alignMoves = uTurnsToAlign(curSide, alignFace);

    const goesRight = centers[SIDE_RIGHT[alignFace]] === topStickerColor;
    const insertMoves = movesForSide(
      goesRight ? "U R U' R' U' F' U F" : "U' L' U L U F U' F'",
      alignFace,
    );

    return makeHint(
      3,
      'Bước 3/7: Ghép 4 cạnh tầng 2',
      'Step 3/7: Middle Layer Edges',
      `Khớp cạnh ${labelVi} với tâm ${COLOR_NAME_VI[sideStickerColor]} rồi áp dụng công thức ghép sang khe bên ${goesRight ? 'Phải' : 'Trái'}.`,
      `Align the ${labelEn} edge with the ${COLOR_NAME_EN[sideStickerColor]} center, then insert it into the ${goesRight ? 'Right' : 'Left'} middle slot.`,
      [...alignMoves, ...insertMoves],
    );
  }

  // ============================================================================
  // STAGE 4: Yellow Cross on Top (U)
  // ============================================================================
  const uEdgeF = getCubieAt(state, 0, 1, 1).stickers.U === 'Y';
  const uEdgeR = getCubieAt(state, 1, 1, 0).stickers.U === 'Y';
  const uEdgeB = getCubieAt(state, 0, 1, -1).stickers.U === 'Y';
  const uEdgeL = getCubieAt(state, -1, 1, 0).stickers.U === 'Y';
  const yellowCrossCount = [uEdgeF, uEdgeR, uEdgeB, uEdgeL].filter(Boolean).length;

  if (yellowCrossCount < 4) {
    let preU: MoveId[] = [];
    let descVi = '';
    let descEn = '';

    if (yellowCrossCount === 0) {
      descVi = 'Mặt trên đang là Chấm Vàng — áp dụng F R U R\' U\' F\' để tạo hình chữ L.';
      descEn = 'Top face shows a Yellow Dot — apply F R U R\' U\' F\' to form the L-shape.';
    } else if (uEdgeL && uEdgeR) {
      descVi = 'Mặt trên đang là Đường thẳng ngang — chạy F R U R\' U\' F\' để ra ngay Dấu cộng vàng!';
      descEn = 'Horizontal Yellow Line detected — apply F R U R\' U\' F\' to complete the Yellow Cross!';
    } else if (uEdgeF && uEdgeB) {
      preU = ['U'];
      descVi = 'Xoay U để đặt đường thẳng vàng nằm ngang, rồi chạy F R U R\' U\' F\' để ra Dấu cộng vàng!';
      descEn = 'Turn U to hold the Yellow Line horizontally, then run F R U R\' U\' F\' to complete the Cross!';
    } else {
      // L-shape: rotate U until B and L are Yellow (9h & 12h)
      if (uEdgeB && uEdgeL) preU = [];
      else if (uEdgeB && uEdgeR) preU = ["U'"];
      else if (uEdgeF && uEdgeR) preU = ['U', 'U'];
      else preU = ['U']; // F and L -> U moves L->B, F->L!

      descVi = 'Đặt chữ L vàng ở góc 9h–12h rồi chạy F R U R\' U\' F\' để chuyển thành Đường thẳng ngang.';
      descEn = 'Place the Yellow L-shape at 9 & 12 o\'clock, then apply F R U R\' U\' F\' to advance toward the Cross.';
    }

    const moves = [...preU, ...parseNotation("F R U R' U' F'")];
    return makeHint(
      4,
      'Bước 4/7: Tạo dấu cộng vàng mặt trên',
      'Step 4/7: Yellow Cross (Top)',
      descVi,
      descEn,
      moves,
    );
  }

  // ============================================================================
  // STAGE 5: Orient Yellow Corners (Full Yellow Face — Sune)
  // ============================================================================
  const cUFL = getCubieAt(state, -1, 1, 1);
  const cUFR = getCubieAt(state, 1, 1, 1);
  const cUBR = getCubieAt(state, 1, 1, -1);
  const cUBL = getCubieAt(state, -1, 1, -1);
  const orientedCount = [cUFL, cUFR, cUBR, cUBL].filter((c) => c.stickers.U === 'Y').length;

  if (orientedCount < 4) {
    let preU: MoveId[] = [];
    const sune = parseNotation("R U R' U R U2 R'");

    // Find best U pre-turn (0, 1, 2, -1) matching standard beginner Sune rule
    const tryPreTurns: MoveId[][] = [[], ['U'], ['U', 'U'], ["U'"]];
    for (const candidate of tryPreTurns) {
      const sim = state.clone();
      sim.applyMoves(candidate);
      const ufl = getCubieAt(sim, -1, 1, 1);
      if (orientedCount === 1 && ufl.stickers.U === 'Y') {
        preU = candidate;
        break;
      }
      if (orientedCount === 0 && ufl.stickers.L === 'Y') {
        preU = candidate;
        break;
      }
      if (orientedCount === 2 && ufl.stickers.F === 'Y') {
        preU = candidate;
        break;
      }
    }

    const descVi =
      orientedCount === 1
        ? 'Hình con cá (1 góc vàng): đặt góc vàng ở trước-trái (UFL) rồi chạy công thức Sune!'
        : `Đang có ${orientedCount} góc vàng hướng lên — xoay căn góc trước-trái rồi chạy Sune để chuyển về hình con cá.`;
    const descEn =
      orientedCount === 1
        ? 'Fish pattern (1 Yellow corner): place it at front-left (UFL) and run Sune!'
        : `${orientedCount} Yellow corners oriented — align UFL and apply Sune to reach the Fish pattern.`;

    return makeHint(
      5,
      'Bước 5/7: Phủ kín mặt vàng (Sune)',
      'Step 5/7: Full Yellow Face (Sune)',
      descVi,
      descEn,
      [...preU, ...sune],
    );
  }

  // ============================================================================
  // STAGE 6: Permute Yellow Corners (Headlights -> T-Perm)
  // ============================================================================
  const hasHeadlights = (s: SideFace, st: CubeState): boolean => {
    const [x1, , z1] = getUfrCornerCoord(s);
    const [x2, , z2] = getUfrCornerCoord(SIDE_LEFT[s]);
    const col1 = getCubieAt(st, x1, 1, z1).stickers[s];
    const col2 = getCubieAt(st, x2, 1, z2).stickers[s];
    return col1 !== null && col1 === col2;
  };

  const headlightSides = SIDE_ORDER.filter((s) => hasHeadlights(s, state));
  if (headlightSides.length < 4) {
    let preU: MoveId[] = [];
    if (headlightSides.length >= 1) {
      // Rotate U so headlights sit on Left (L), then T-Perm swaps UFR <-> UBR to create all 4 headlights!
      preU = uTurnsToAlign(headlightSides[0], 'L');
    }
    const tPerm = parseNotation("R U R' U' R' F R2 U' R' U' R U R' F'");

    return makeHint(
      6,
      'Bước 6/7: Đưa 4 góc vàng đúng vị trí',
      'Step 6/7: Position Yellow Corners',
      headlightSides.length >= 1
        ? 'Đặt cặp góc trùng màu (headlights) sang mặt Trái (L) rồi chạy công thức hoán vị 2 góc phải (T-Perm).'
        : 'Chưa có cặp góc trùng màu nào — chạy công thức T-Perm 1 lần để tạo ra cặp góc trùng màu!',
      headlightSides.length >= 1
        ? 'Place the matching corner pair (headlights) on Left (L) and apply T-Perm to align all 4 corners.'
        : 'No matching corner pair yet — run T-Perm once to create headlights!',
      [...preU, ...tPerm],
    );
  }

  // ============================================================================
  // STAGE 7: Align Corners (AUF) & Permute Final 3 Edges (Ub-Perm)
  // ============================================================================
  // First align the 4 solved corners with their matching side centers
  const ufrFrontColor = getCubieAt(state, 1, 1, 1).stickers.F!;
  const targetFaceForUfr = SIDE_ORDER.find((s) => centers[s] === ufrFrontColor)!;
  const aufMoves = uTurnsToAlign('F', targetFaceForUfr);

  const simAuf = state.clone();
  simAuf.applyMoves(aufMoves);
  if (simAuf.isSolved()) {
    return makeHint(
      7,
      'Bước 7/7: Căn chỉnh tầng trên hoàn thành!',
      'Step 7/7: Final U-Layer Alignment (AUF)',
      'Chỉ còn 1 bước xoay tầng trên (U) là hoàn thành trọn vẹn khối Rubik!',
      'Just align the top layer (U) to finish the entire Rubik\'s Cube!',
      aufMoves,
    );
  }

  // Check if any side already has a completely solved 3-sticker bar on U
  const solvedBarSide = SIDE_ORDER.find((s) => {
    const [ex, ez] = SIDE_COORD[s];
    return getCubieAt(simAuf, ex, 1, ez).stickers[s] === centers[s];
  });

  // Hold solved bar in the Back (B), so frontFace is opposite the solved bar (or F if none)
  const frontFace: SideFace = solvedBarSide ? SIDE_OPP[solvedBarSide] : 'F';
  const ubPerm = movesForSide("R2 U R U R' U' R' U' R' U R'", frontFace);

  return makeHint(
    7,
    'Bước 7/7: Hoàn thiện 3 cạnh cuối (Về đích!)',
    'Step 7/7: Permute Final Edges (Finish!)',
    solvedBarSide
      ? 'Đặt mặt đã hoàn chỉnh ra phía sau rồi chạy công thức hoán vị 3 cạnh cuối (Ub-Perm) để giải xong!'
      : 'Chưa có mặt bên nào hoàn chỉnh — chạy công thức hoán vị cạnh (Ub-Perm) 1 lần để tạo 1 mặt hoàn chỉnh.',
    solvedBarSide
      ? 'Keep the solved side bar in the back and apply the 3-edge cycle (Ub-Perm) to finish the cube!'
      : 'No fully solved side bar yet — run the 3-edge cycle (Ub-Perm) once to create one.',
    [...aufMoves, ...ubPerm],
  );
}
