import { describe, expect, it } from 'vitest';
import { CubeState } from '../src/core/cubeState';
import { parseNotation } from '../src/core/moves';
import { CFOP_ALGORITHMS, getCfopMoves, getCfopSetupMoves } from '../src/tutorial/cfopAlgorithms';

function isF2LIntact(cube: CubeState): boolean {
  const centers = {
    D: cube.cubies.find((c) => c.x === 0 && c.y === -1 && c.z === 0)!.stickers.D!,
    F: cube.cubies.find((c) => c.x === 0 && c.y === 0 && c.z === 1)!.stickers.F!,
    B: cube.cubies.find((c) => c.x === 0 && c.y === 0 && c.z === -1)!.stickers.B!,
    R: cube.cubies.find((c) => c.x === 1 && c.y === 0 && c.z === 0)!.stickers.R!,
    L: cube.cubies.find((c) => c.x === -1 && c.y === 0 && c.z === 0)!.stickers.L!,
  };

  for (const c of cube.cubies) {
    if (c.y === 1) continue; // Skip top layer
    if (c.y === -1 && c.stickers.D !== centers.D) return false;
    if (c.z === 1 && c.stickers.F !== centers.F) return false;
    if (c.z === -1 && c.stickers.B !== centers.B) return false;
    if (c.x === 1 && c.stickers.R !== centers.R) return false;
    if (c.x === -1 && c.stickers.L !== centers.L) return false;
  }
  return true;
}

function isTopFaceUniform(cube: CubeState): boolean {
  const uCenter = cube.cubies.find((c) => c.x === 0 && c.y === 1 && c.z === 0)!.stickers.U!;
  for (const c of cube.cubies) {
    if (c.y === 1 && c.stickers.U !== uCenter) return false;
  }
  return true;
}

describe('CFOP Algorithm Library Mathematical Verification', () => {
  it('contains all 21 WCA PLLs plus F2L, OLL, and extra algorithms', () => {
    const plls = CFOP_ALGORITHMS.filter((a) => a.category === 'pll');
    const olls = CFOP_ALGORITHMS.filter((a) => a.category === 'oll');
    const f2ls = CFOP_ALGORITHMS.filter((a) => a.category === 'f2l');
    expect(plls).toHaveLength(21);
    expect(olls.length).toBeGreaterThanOrEqual(15);
    expect(f2ls.length).toBeGreaterThanOrEqual(12);
  });

  it('every CFOP algorithm parses cleanly and setup + algorithm returns to solved state', () => {
    for (const alg of CFOP_ALGORITHMS) {
      const cube = new CubeState();
      cube.applyMoves(parseNotation('x2')); // Yellow on top (standard CFOP view)
      const setup = getCfopSetupMoves(alg);
      const moves = getCfopMoves(alg);

      expect(moves.length, alg.name).toBeGreaterThan(0);
      cube.applyMoves(setup);
      expect(cube.isSolved(), `${alg.name} setup should scramble cube`).toBe(false);

      cube.applyMoves(moves);
      expect(cube.isSolved(), `${alg.name} should solve setup cleanly`).toBe(true);
    }
  });

  it('all OLL algorithms preserve bottom 2 layers (F2L) intact', () => {
    const olls = CFOP_ALGORITHMS.filter((a) => a.category === 'oll');
    for (const alg of olls) {
      const cube = new CubeState();
      cube.applyMoves(parseNotation('x2'));
      cube.applyMoves(getCfopSetupMoves(alg));
      expect(isF2LIntact(cube), `${alg.name} broke F2L!`).toBe(true);
      expect(isTopFaceUniform(cube), `${alg.name} should unorient top face`).toBe(false);
    }
  });

  it('all 21/21 PLL algorithms preserve F2L AND preserve top face orientation', () => {
    const plls = CFOP_ALGORITHMS.filter((a) => a.category === 'pll');
    for (const alg of plls) {
      const cube = new CubeState();
      cube.applyMoves(parseNotation('x2'));
      cube.applyMoves(getCfopSetupMoves(alg));
      expect(isF2LIntact(cube), `${alg.name} broke F2L!`).toBe(true);
      expect(isTopFaceUniform(cube), `${alg.name} broke OLL top face!`).toBe(true);
      expect(cube.isSolved(), `${alg.name} must be non-trivial permutation`).toBe(false);
    }
  });
});
