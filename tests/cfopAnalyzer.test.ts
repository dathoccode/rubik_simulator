import { describe, expect, it } from 'vitest';
import { analyzeCfopState } from '../src/core/cfopAnalyzer';
import { CubeState, generateScramble } from '../src/core/cubeState';
import { parseNotation } from '../src/core/moves';
import {
  CFOP_ALGORITHMS,
  getCfopSetupMoves,
} from '../src/tutorial/cfopAlgorithms';

describe('CFOP Live Scramble Analyzer (analyzeCfopState)', () => {
  it('detects solved cube cleanly', () => {
    const cube = new CubeState();
    const res = analyzeCfopState(cube);
    expect(res.stage).toBe('solved');
    expect(res.matches).toHaveLength(0);
  });

  it('detects all 21/21 WCA PLL cases exactly regardless of U pre-AUF', () => {
    const plls = CFOP_ALGORITHMS.filter((a) => a.category === 'pll');
    expect(plls).toHaveLength(21);

    const aufs = ['', 'U', 'U2', "U'"];
    for (let i = 0; i < plls.length; i++) {
      const alg = plls[i];
      const auf = aufs[i % aufs.length];
      const cube = new CubeState();
      cube.applyMoves(parseNotation('x2'));
      cube.applyMoves(getCfopSetupMoves(alg));
      if (auf) cube.applyMoves(parseNotation(auf));

      const res = analyzeCfopState(cube);
      expect(res.stage, `${alg.name} (auf="${auf}")`).toBe('pll');
      expect(res.recommendedCategory).toBe('pll');
      expect(
        res.matches.some((m) => m.algorithmId === alg.id && m.matchKind === 'exact'),
        `Expected exact match for ${alg.name} (${alg.id})`,
      ).toBe(true);
    }
  });

  it('detects all 16 library OLL cases exactly and falls back to 2-Look OLL for others', () => {
    const olls = CFOP_ALGORITHMS.filter((a) => a.category === 'oll');
    const aufs = ['', 'U', 'U2', "U'"];

    for (let i = 0; i < olls.length; i++) {
      const alg = olls[i];
      const auf = aufs[i % aufs.length];
      const cube = new CubeState();
      cube.applyMoves(parseNotation('x2'));
      cube.applyMoves(getCfopSetupMoves(alg));
      if (auf) cube.applyMoves(parseNotation(auf));

      const res = analyzeCfopState(cube);
      expect(res.stage, `${alg.name} (auf="${auf}")`).toBe('oll');
      expect(res.recommendedCategory).toBe('oll');
      expect(
        res.matches.some((m) => m.algorithmId === alg.id && m.matchKind === 'exact'),
        `Expected exact match for ${alg.name} (${alg.id})`,
      ).toBe(true);
    }

    // Non-library OLL case: verify guaranteed 2-Look OLL fallback (e.g. T-shape / Line / L)
    const fallbackCube = new CubeState();
    fallbackCube.applyMoves(parseNotation("x2 R U2 R2 F R F' U2 R' F R F'")); // OLL 1 (Dot)
    const fbRes = analyzeCfopState(fallbackCube);
    expect(fbRes.stage).toBe('oll');
    expect(fbRes.matches.length).toBeGreaterThanOrEqual(1);
    expect(['exact', 'two-look']).toContain(fbRes.matches[0].matchKind);
  });

  it('detects F2L cases accurately on FR and y-rotated slots', () => {
    const targetIds = ['f2l-1', 'f2l-4', 'f2l-8', 'f2l-13'];
    const yRots = ['', 'y', 'y2', "y'"];

    for (let i = 0; i < targetIds.length; i++) {
      const alg = CFOP_ALGORITHMS.find((a) => a.id === targetIds[i])!;
      const cube = new CubeState();
      cube.applyMoves(parseNotation('x2'));
      cube.applyMoves(getCfopSetupMoves(alg));
      if (yRots[i]) cube.applyMoves(parseNotation(yRots[i]));

      const res = analyzeCfopState(cube);
      expect(res.stage, `${alg.name}`).toBe('f2l');
      expect(res.recommendedCategory).toBe('f2l');
      expect(
        res.matches.some((m) => m.algorithmId === alg.id && m.matchKind === 'exact'),
        `Expected exact F2L match for ${alg.name}`,
      ).toBe(true);
    }
  });

  it('analyzes fresh random 20-move scrambles cleanly without errors', () => {
    for (let i = 0; i < 5; i++) {
      const sc = generateScramble(20);
      const cube = new CubeState();
      cube.applyMoves(parseNotation(sc.notation));
      const res = analyzeCfopState(cube);
      expect(['cross', 'f2l', 'oll', 'pll']).toContain(res.stage);
      expect(['f2l', 'oll', 'pll']).toContain(res.recommendedCategory);
    }
  });
});
