import { describe, expect, it } from 'vitest';
import { CubeState } from '../src/core/cubeState';
import { AdaptiveMoveQueue } from '../src/core/moveQueue';
import type { MoveId } from '../src/core/types';

describe('AdaptiveMoveQueue', () => {
  it('never drops inputs during rapid burst and completes every move in order', () => {
    const cube = new CubeState();
    const completed: MoveId[] = [];
    const queue = new AdaptiveMoveQueue(
      {
        onTurnStart: () => {},
        onTurnProgress: () => {},
        onTurnComplete: (moveId) => {
          cube.applyMove(moveId);
          completed.push(moveId);
        },
      },
      80,
    );

    const burst: MoveId[] = ['R', 'U', "R'", "U'", 'R', 'U', "R'", "U'"];
    for (const m of burst) queue.enqueue(m);

    // Tick in 16ms frames until idle
    let guard = 0;
    while (queue.isAnimating() && guard < 100) {
      queue.tick(16);
      guard++;
    }

    expect(completed).toEqual(burst);
    expect(queue.isAnimating()).toBe(false);
  });

  it('supports instant 0ms mode with synchronous zero-frame latency', () => {
    const cube = new CubeState();
    const completed: MoveId[] = [];
    const queue = new AdaptiveMoveQueue(
      {
        onTurnStart: () => {},
        onTurnProgress: () => {},
        onTurnComplete: (moveId) => {
          cube.applyMove(moveId);
          completed.push(moveId);
        },
      },
      0,
    );

    queue.enqueue('R');
    queue.enqueue("R'");

    expect(completed).toEqual(['R', "R'"]);
    expect(cube.isSolved()).toBe(true);
    expect(queue.isAnimating()).toBe(false);
  });

  it('supports undo and redo accurately', () => {
    const cube = new CubeState();
    const queue = new AdaptiveMoveQueue(
      {
        onTurnStart: () => {},
        onTurnProgress: () => {},
        onTurnComplete: (moveId) => cube.applyMove(moveId),
      },
      0,
    );

    queue.enqueue('R');
    queue.enqueue('U');
    expect(cube.isSolved()).toBe(false);
    expect(queue.canUndo()).toBe(true);

    queue.undo();
    queue.undo();
    expect(cube.isSolved()).toBe(true);
    expect(queue.canUndo()).toBe(false);
    expect(queue.canRedo()).toBe(true);

    queue.redo();
    expect(cube.isSolved()).toBe(false);
  });

  it('restores move history cleanly for suspended solve recovery', () => {
    let historyNotified = 0;
    const queue = new AdaptiveMoveQueue(
      {
        onTurnStart: () => {},
        onTurnProgress: () => {},
        onTurnComplete: () => {},
        onHistoryChange: () => {
          historyNotified += 1;
        },
      },
      0,
    );

    queue.enqueue('R');
    queue.enqueue('U');
    const saved = [...queue.getMoveHistory()];

    queue.cancelAll();
    expect(queue.getMoveHistory()).toEqual([]);
    expect(queue.canUndo()).toBe(false);

    const beforeCount = historyNotified;
    queue.restoreHistory(saved);
    expect(queue.getMoveHistory()).toEqual(['R', 'U']);
    expect(queue.canUndo()).toBe(true);
    expect(queue.canRedo()).toBe(false);
    expect(historyNotified).toBeGreaterThan(beforeCount);
  });
});
