import { describe, expect, it } from 'vitest';
import {
  calibrateAndClassifyScannedFaces,
  classifyStickerRgb,
  type RgbColor,
} from '../src/core/colorClassifier';
import {
  createSolvedFaceGrids,
  cubeStateToFaceGrids,
  validateAndBuildCubeState,
} from '../src/core/cubeImporter';
import { CubeState, generateScramble } from '../src/core/cubeState';
import { parseNotation } from '../src/core/moves';

describe('Cube State Importer & Physical Solvability Validator', () => {
  it('round-trips solved and scrambled CubeState through FaceGridMap identically', () => {
    const solved = new CubeState();
    const solvedGrids = cubeStateToFaceGrids(solved);
    const resSolved = validateAndBuildCubeState(solvedGrids);
    expect(resSolved.ok).toBe(true);
    expect(resSolved.state!.isSolved()).toBe(true);
    expect(resSolved.state!.getFaceletSignature()).toBe(solved.getFaceletSignature());

    const scrambled = new CubeState();
    const scramble = generateScramble(20);
    scrambled.applyMoves(scramble.quarterMoves);

    const grids = cubeStateToFaceGrids(scrambled);
    const res = validateAndBuildCubeState(grids);
    expect(res.ok).toBe(true);
    expect(res.state!.getFaceletSignature()).toBe(scrambled.getFaceletSignature());
  });

  it('rejects unbalanced color counts', () => {
    const grids = createSolvedFaceGrids();
    grids.U[0] = 'R'; // W: 8, R: 10
    const res = validateAndBuildCubeState(grids);
    expect(res.ok).toBe(false);
    expect(res.errorVi).toContain('Số lượng màu');
  });

  it('rejects a single flipped edge (unsolvable parity)', () => {
    const grids = createSolvedFaceGrids();
    // Flip UF edge (swap U[7]=W with F[1]=G)
    grids.U[7] = 'G';
    grids.F[1] = 'W';
    const res = validateAndBuildCubeState(grids);
    expect(res.ok).toBe(false);
  });

  it('rejects a single twisted corner (unsolvable orientation parity)', () => {
    const grids = createSolvedFaceGrids();
    // Twist UFR corner in-place: U[8] (W)->G, F[2] (G)->R, R[0] (R)->W
    grids.U[8] = 'G';
    grids.F[2] = 'R';
    grids.R[0] = 'W';
    const res = validateAndBuildCubeState(grids);
    expect(res.ok).toBe(false);
  });

  it('accepts valid 2-corner twist + 2-edge flip states (e.g. Sexy Move x2)', () => {
    const cube = new CubeState();
    cube.applyMoves(parseNotation("R U R' U' R U R' U'"));
    const res = validateAndBuildCubeState(cubeStateToFaceGrids(cube));
    expect(res.ok).toBe(true);
    expect(res.state!.getFaceletSignature()).toBe(cube.getFaceletSignature());
  });
});

describe('6-Face Color Classifier & Center Lighting Calibration', () => {
  it('classifies standard WCA RGB colors accurately without prior calibration', () => {
    expect(classifyStickerRgb({ r: 240, g: 242, b: 245 })).toBe('W');
    expect(classifyStickerRgb({ r: 238, g: 210, b: 25 })).toBe('Y');
    expect(classifyStickerRgb({ r: 20, g: 165, b: 75 })).toBe('G');
    expect(classifyStickerRgb({ r: 22, g: 80, b: 205 })).toBe('B');
    expect(classifyStickerRgb({ r: 210, g: 30, b: 45 })).toBe('R');
    expect(classifyStickerRgb({ r: 240, g: 118, b: 22 })).toBe('O');
  });

  it('auto-calibrates under warm tinted room lighting using the 6 captured center stickers', () => {
    // Simulate warm tungsten indoor tint (+25R, +10G, -20B)
    const warmCenters: Record<'U' | 'D' | 'F' | 'B' | 'R' | 'L', RgbColor> = {
      U: { r: 250, g: 238, b: 205 }, // Warm white
      D: { r: 245, g: 205, b: 35 },  // Warm yellow
      F: { r: 45, g: 155, b: 65 },   // Warm green
      B: { r: 35, g: 85, b: 175 },   // Warm blue
      R: { r: 215, g: 40, b: 40 },   // Warm red
      L: { r: 245, g: 120, b: 25 },  // Warm orange
    };

    const raw = {
      U: Array(9).fill(warmCenters.U),
      D: Array(9).fill(warmCenters.D),
      F: Array(9).fill(warmCenters.F),
      B: Array(9).fill(warmCenters.B),
      R: Array(9).fill(warmCenters.R),
      L: Array(9).fill(warmCenters.L),
    };
    // Swap one sticker on U with a warm-tinted Red sample
    raw.U = [...raw.U];
    raw.U[0] = { r: 210, g: 44, b: 42 };

    const result = calibrateAndClassifyScannedFaces(raw);
    expect(result.U![4]).toBe('W');
    expect(result.U![0]).toBe('R');
    expect(result.U![1]).toBe('W');
    expect(result.D![4]).toBe('Y');
    expect(result.L![4]).toBe('O');
  });
});
