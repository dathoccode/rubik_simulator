import { describe, expect, it } from 'vitest';
import { CheckpointStore } from '../src/core/checkpoints';
import { CubeState } from '../src/core/cubeState';
import { parseNotation } from '../src/core/moves';
import { SpeedcubeTimer } from '../src/core/timer';

describe('CheckpointStore', () => {
  it('saves deep-cloned cube snapshots, restores exact state, and supports rename/delete', () => {
    const store = new CheckpointStore();
    store.clearAll();

    const cube = new CubeState();
    cube.applyMoves(parseNotation("R U R' U' F2 L'"));
    const expectedSig = cube.getFaceletSignature();

    const cp = store.create(cube, {
      name: 'Before OLL',
      scrambleNotation: "R U R' U' F2 L'",
      elapsedMs: 12450,
      movesCount: 6,
    });

    // Mutating the live cube afterwards MUST NOT mutate the saved checkpoint!
    cube.applyMoves(parseNotation("D2 B R' U"));
    expect(cube.getFaceletSignature()).not.toBe(expectedSig);

    const restored = store.toCubeState(cp);
    expect(restored.getFaceletSignature()).toBe(expectedSig);
    expect(restored.isSolved()).toBe(false);

    // Rename checkpoint
    const renamed = store.rename(cp.id, 'F2L Done');
    expect(renamed?.name).toBe('F2L Done');
    expect(store.getById(cp.id)?.name).toBe('F2L Done');

    // Remove checkpoint
    expect(store.remove(cp.id)).toBe(true);
    expect(store.list()).toHaveLength(0);
  });
});

describe('SpeedcubeTimer snapshot capture & restore', () => {
  it('pauses running solve time during pinned formula practice and resumes accurately on exit', () => {
    const timer = new SpeedcubeTimer();
    timer.armForScramble("R U R' U' F2 D'");

    // Start solve at t=1000ms, make 3 moves, pause at t=4250ms (3250ms elapsed)
    timer.onUserMove(true, 1000);
    timer.onUserMove(true, 2000);
    timer.onUserMove(true, 3000);
    const snap = timer.captureSnapshot(4250);

    expect(snap.phase).toBe('running');
    expect(snap.elapsedMs).toBe(3250);
    expect(snap.turnCount).toBe(3);
    expect(snap.currentScramble).toBe("R U R' U' F2 D'");

    // Simulate entering practice mode (timer reset) and practicing for 20 seconds
    timer.reset();
    expect(timer.getPhase()).toBe('idle');
    expect(timer.getCurrentScramble()).toBe('');

    // Exit practice at t=24250ms -> elapsed should still be 3250ms, NOT 23250ms!
    timer.restoreSnapshot(snap, 24250);
    expect(timer.getPhase()).toBe('running');
    expect(timer.getCurrentScramble()).toBe("R U R' U' F2 D'");
    expect(timer.getTurnCount()).toBe(3);
    expect(timer.getElapsedMs(24250)).toBe(3250);
    expect(timer.getElapsedMs(25250)).toBe(4250);
  });

  it('preserves ready phase scramble without starting timer prematurely', () => {
    const timer = new SpeedcubeTimer();
    timer.armForScramble("L' B2 U R2");
    const snap = timer.captureSnapshot(500);
    expect(snap.phase).toBe('ready');

    timer.reset();
    timer.restoreSnapshot(snap, 9000);
    expect(timer.getPhase()).toBe('ready');
    expect(timer.getCurrentScramble()).toBe("L' B2 U R2");
    expect(timer.getElapsedMs(9500)).toBe(0);
  });
});
