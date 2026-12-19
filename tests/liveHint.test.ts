import { describe, expect, it } from 'vitest';
import { CubeState, generateScramble } from '../src/core/cubeState';
import { computeLiveSolveHint } from '../src/core/liveHint';
import { parseNotation } from '../src/core/moves';
import { formatCooldownMs, SmashPenaltyTracker } from '../src/core/smashPenalty';

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('Live Guided Solver (computeLiveSolveHint)', () => {
  it('returns solved=true immediately on a solved cube (any orientation)', () => {
    const cube = new CubeState();
    expect(computeLiveSolveHint(cube).solved).toBe(true);
    cube.applyMoves(parseNotation("x y' z"));
    expect(computeLiveSolveHint(cube).solved).toBe(true);
  });

  it('converges to solved state across 100 random 20-move scrambles + random rotations', () => {
    const rng = seededRng(20261220);
    const rotations = ['', 'x', "x'", 'x2', 'z', "z'", 'y', "y'"];

    for (let trial = 0; trial < 100; trial++) {
      const cube = new CubeState();
      const scramble = generateScramble(20, rng);
      cube.applyMoves(scramble.quarterMoves);

      // Apply random orientation rotation too
      const rot = rotations[trial % rotations.length];
      if (rot) cube.applyMoves(parseNotation(rot));

      let steps = 0;
      while (!cube.isSolved() && steps < 60) {
        const hint = computeLiveSolveHint(cube);
        expect(hint.solved).toBe(false);
        expect(hint.moves.length).toBeGreaterThan(0);
        cube.applyMoves(hint.moves);
        steps++;
      }

      expect(cube.isSolved(), `Failed to solve scramble #${trial}: ${scramble.notation}`).toBe(true);
    }
  });
});

describe('SmashPenaltyTracker escalating cooldown', () => {
  it('escalates auto-reassemble cooldown 10m -> 20m -> 30m per smash and unlocks after expiry', () => {
    const tracker = new SmashPenaltyTracker();
    const t0 = 1_700_000_000_000;

    // 1st smash -> 10 minutes locked
    const s1 = tracker.recordSmash(t0);
    expect(s1.smashCount).toBe(1);
    expect(s1.isBroken).toBe(true);
    expect(s1.canAutoReassemble).toBe(false);
    expect(s1.remainingMs).toBe(10 * 60_000);
    expect(formatCooldownMs(s1.remainingMs)).toBe('10:00');

    // After 10 minutes -> unlocked!
    const s1After = tracker.getSnapshot(t0 + 10 * 60_000);
    expect(s1After.canAutoReassemble).toBe(true);
    expect(s1After.remainingMs).toBe(0);

    tracker.markReassembled();
    expect(tracker.getSnapshot(t0 + 10 * 60_000).isBroken).toBe(false);

    // 2nd smash -> 20 minutes locked
    const s2 = tracker.recordSmash(t0 + 11 * 60_000);
    expect(s2.smashCount).toBe(2);
    expect(s2.remainingMs).toBe(20 * 60_000);
    expect(formatCooldownMs(s2.remainingMs)).toBe('20:00');

    // 3rd smash -> 30 minutes locked
    tracker.markReassembled();
    const s3 = tracker.recordSmash(t0 + 40 * 60_000);
    expect(s3.smashCount).toBe(3);
    expect(s3.remainingMs).toBe(30 * 60_000);
  });
});
