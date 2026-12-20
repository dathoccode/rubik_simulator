import { describe, expect, it } from 'vitest';
import { CheckpointStore } from '../src/core/checkpoints';
import { CubeState } from '../src/core/cubeState';
import { parseNotation } from '../src/core/moves';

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
