import { describe, expect, it } from 'vitest';
import { CubeState } from '../src/core/cubeState';
import {
  ALL_MOVE_IDS,
  IDENTITY_BASIS,
  mapViewRelativeMove,
  validateNotation,
} from '../src/core/moves';
import { computeEloDelta, getRankTier } from '../src/core/rank';
import type { IntVec3, LayerCoord, ViewBasis } from '../src/core/types';
import { BEGINNER_STEPS, getStepSetupMoves, getStepSolutionMoves } from '../src/tutorial/beginnerGuide';

function crossInt(a: IntVec3, b: IntVec3): IntVec3 {
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  return [
    (x === 0 ? 0 : x) as LayerCoord,
    (y === 0 ? 0 : y) as LayerCoord,
    (z === 0 ? 0 : z) as LayerCoord,
  ];
}

function generateAll24Orientations(): ViewBasis[] {
  const cardinals: IntVec3[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  const bases: ViewBasis[] = [];
  for (const F of cardinals) {
    for (const U of cardinals) {
      if (F[0] * U[0] + F[1] * U[1] + F[2] * U[2] !== 0) continue;
      const R = crossInt(U, F);
      bases.push({ R, U, F });
    }
  }
  return bases;
}

describe('Dynamic View-Relative Axis (SO(3) mapping)', () => {
  it('maps identity basis to exact same move for all 36 moves', () => {
    for (const move of ALL_MOVE_IDS) {
      expect(mapViewRelativeMove(move, IDENTITY_BASIS)).toBe(move);
    }
  });

  it('is a true bijection over all 36 moves across all 24 cube orientations', () => {
    const orientations = generateAll24Orientations();
    expect(orientations).toHaveLength(24);

    for (const basis of orientations) {
      const mapped = ALL_MOVE_IDS.map((m) => mapViewRelativeMove(m, basis));
      expect(new Set(mapped).size).toBe(ALL_MOVE_IDS.length);
    }
  });

  it('maps looking at Red (+X) with White (+Y) up: F->R, R->B, U->U, M->S', () => {
    const basis: ViewBasis = {
      F: [1, 0, 0],
      U: [0, 1, 0],
      R: [0, 0, -1],
    };
    expect(mapViewRelativeMove('F', basis)).toBe('R');
    expect(mapViewRelativeMove('R', basis)).toBe('B');
    expect(mapViewRelativeMove('U', basis)).toBe('U');
    expect(mapViewRelativeMove('M', basis)).toBe('S');
  });
});

describe('Beginner 7-Step Tutorial Exactness', () => {
  it('every step setup + solution returns cleanly to solved state', () => {
    expect(BEGINNER_STEPS).toHaveLength(7);
    for (const step of BEGINNER_STEPS) {
      const cube = new CubeState();
      const setup = getStepSetupMoves(step);
      const solution = getStepSolutionMoves(step);

      cube.applyMoves(setup);
      expect(cube.isSolved()).toBe(false);

      cube.applyMoves(solution);
      expect(cube.isSolved()).toBe(true);
    }
  });
});

describe('Scramble Notation Validator & ELO Rank Math', () => {
  it('validates clean WCA notation and rejects unknown tokens', () => {
    const ok = validateNotation("R U2 F' Rw M' x2");
    expect(ok.ok).toBe(true);
    expect(ok.moves.length).toBeGreaterThan(5);

    const bad = validateNotation('R U INVALID_TOKEN');
    expect(bad.ok).toBe(false);
  });

  it('calculates rank tiers and symmetric ELO deltas properly', () => {
    expect(getRankTier(850).id).toBe('bronze');
    expect(getRankTier(1000).id).toBe('silver');
    expect(getRankTier(1150).id).toBe('gold');
    expect(getRankTier(1950).id).toBe('grandmaster');

    const winDelta = computeEloDelta(1000, 1000, 1);
    const lossDelta = computeEloDelta(1000, 1000, 0);
    expect(winDelta).toBeGreaterThan(0);
    expect(lossDelta).toBe(-winDelta);
  });
});
