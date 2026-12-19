import { describe, expect, it } from 'vitest';
import { IDENTITY_BASIS } from '../src/core/moves';
import type { IntVec3, LayerCoord, MoveId, ViewBasis } from '../src/core/types';
import { resolveWorldWheelMove } from '../src/core/wheelRules';

describe('Cell-Based Mouse Wheel Rules', () => {
  it('matches every single cell (1..9) on Face U (White) for Scroll UP & Scroll DOWN', () => {
    const uNormal: IntVec3 = [0, 1, 0];
    const rows: { z: LayerCoord; up: MoveId; down: MoveId }[] = [
      { z: -1, up: "B'", down: 'B' }, // Cells 1, 2, 3
      { z: 0, up: 'S', down: "S'" },  // Cells 4, 5, 6
      { z: 1, up: 'F', down: "F'" },  // Cells 7, 8, 9
    ];

    for (const row of rows) {
      for (const x of [-1, 0, 1] as const) {
        const up = resolveWorldWheelMove([x, 1, row.z], uNormal, true, IDENTITY_BASIS, true);
        const down = resolveWorldWheelMove([x, 1, row.z], uNormal, false, IDENTITY_BASIS, true);
        expect(up.logicalMove).toBe(row.up);
        expect(up.physicalMove).toBe(row.up);
        expect(down.logicalMove).toBe(row.down);
        expect(down.physicalMove).toBe(row.down);
      }
    }
  });

  it('matches every single cell (1..9) on Face F (Front) for Scroll UP & Scroll DOWN', () => {
    const fNormal: IntVec3 = [0, 0, 1];
    const cols: { x: LayerCoord; up: MoveId; down: MoveId }[] = [
      { x: -1, up: "L'", down: 'L' }, // Cells 1, 4, 7
      { x: 0, up: "M'", down: 'M' },  // Cells 2, 5, 8
      { x: 1, up: 'R', down: "R'" },  // Cells 3, 6, 9
    ];

    for (const col of cols) {
      for (const y of [1, 0, -1] as const) {
        const up = resolveWorldWheelMove([col.x, y, 1], fNormal, true, IDENTITY_BASIS, true);
        const down = resolveWorldWheelMove([col.x, y, 1], fNormal, false, IDENTITY_BASIS, true);
        expect(up.logicalMove).toBe(col.up);
        expect(up.physicalMove).toBe(col.up);
        expect(down.logicalMove).toBe(col.down);
        expect(down.physicalMove).toBe(col.down);
      }
    }
  });

  it('matches every single cell (1..9) on Face R (Right) for Scroll UP & Scroll DOWN', () => {
    const rNormal: IntVec3 = [1, 0, 0];
    const rows: { y: LayerCoord; up: MoveId; down: MoveId }[] = [
      { y: 1, up: "U'", down: 'U' },  // Cells 1, 2, 3
      { y: 0, up: "E'", down: 'E' },  // Cells 4, 5, 6
      { y: -1, up: 'D', down: "D'" }, // Cells 7, 8, 9
    ];

    for (const row of rows) {
      for (const z of [1, 0, -1] as const) {
        const up = resolveWorldWheelMove([1, row.y, z], rNormal, true, IDENTITY_BASIS, true);
        const down = resolveWorldWheelMove([1, row.y, z], rNormal, false, IDENTITY_BASIS, true);
        expect(up.logicalMove).toBe(row.up);
        expect(up.physicalMove).toBe(row.up);
        expect(down.logicalMove).toBe(row.down);
        expect(down.physicalMove).toBe(row.down);
      }
    }
  });

  it('adapts cell rules cleanly to orbited camera view when dynamicAxis is enabled', () => {
    // Camera orbited to look at original Right (+X) face as new Front (F)
    const orbitedBasis: ViewBasis = {
      F: [1, 0, 0],
      U: [0, 1, 0],
      R: [0, 0, -1],
    };

    // Hovering right column of the new Front face (+X, z=-1 -> vr=+1) and scrolling UP:
    // Logical move is R -> physical move in world space is B!
    const res = resolveWorldWheelMove([1, 0, -1], [1, 0, 0], true, orbitedBasis, true);
    expect(res.logicalMove).toBe('R');
    expect(res.physicalMove).toBe('B');
  });
});
