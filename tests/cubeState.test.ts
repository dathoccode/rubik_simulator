import { describe, expect, it } from 'vitest';
import { CubeState, generateScramble } from '../src/core/cubeState';
import { ALL_MOVE_IDS, getInverseMove, parseNotation } from '../src/core/moves';

describe('CubeState 3x3 Move Engine', () => {
  it('starts solved with standard WCA orientation (W=U, G=F, R=R)', () => {
    const cube = new CubeState();
    expect(cube.isSolved()).toBe(true);

    const centerU = cube.cubies.find((c) => c.x === 0 && c.y === 1 && c.z === 0)!;
    const centerF = cube.cubies.find((c) => c.x === 0 && c.y === 0 && c.z === 1)!;
    const centerR = cube.cubies.find((c) => c.x === 1 && c.y === 0 && c.z === 0)!;
    const centerD = cube.cubies.find((c) => c.x === 0 && c.y === -1 && c.z === 0)!;
    const centerB = cube.cubies.find((c) => c.x === 0 && c.y === 0 && c.z === -1)!;
    const centerL = cube.cubies.find((c) => c.x === -1 && c.y === 0 && c.z === 0)!;

    expect(centerU.stickers.U).toBe('W');
    expect(centerF.stickers.F).toBe('G');
    expect(centerR.stickers.R).toBe('R');
    expect(centerD.stickers.D).toBe('Y');
    expect(centerB.stickers.B).toBe('B');
    expect(centerL.stickers.L).toBe('O');
  });

  it('every single move x4 returns to exact identity and move + inverse = identity', () => {
    const solvedSig = new CubeState().getFaceletSignature();

    for (const move of ALL_MOVE_IDS) {
      const cube = new CubeState();
      cube.applyMove(move);
      cube.applyMove(getInverseMove(move));
      expect(cube.getFaceletSignature()).toBe(solvedSig);
      expect(cube.isSolved()).toBe(true);

      for (let i = 0; i < 4; i++) cube.applyMove(move);
      expect(cube.getFaceletSignature()).toBe(solvedSig);
    }
  });

  it('verifies Sexy Move (R U R\' U\') has exact order 6', () => {
    const cube = new CubeState();
    const sexy = parseNotation("R U R' U'");
    for (let i = 1; i <= 5; i++) {
      cube.applyMoves(sexy);
      expect(cube.isSolved()).toBe(false);
    }
    cube.applyMoves(sexy);
    expect(cube.isSolved()).toBe(true);
  });

  it('verifies T-Perm has exact order 2', () => {
    const cube = new CubeState();
    const tPerm = parseNotation("R U R' U' R' F R2 U' R' U' R U R' F'");
    cube.applyMoves(tPerm);
    expect(cube.isSolved()).toBe(false);
    cube.applyMoves(tPerm);
    expect(cube.isSolved()).toBe(true);
  });

  it('verifies WCA wide/slice/rotation equivalences (r = R + M\', l = L + M, u = U + E\', f = F + S, x = R + M\' + L\')', () => {
    const checkEquiv = (a: string, b: string) => {
      const c1 = new CubeState();
      const c2 = new CubeState();
      c1.applyMoves(parseNotation(a));
      c2.applyMoves(parseNotation(b));
      expect(c1.getFaceletSignature()).toBe(c2.getFaceletSignature());
    };

    checkEquiv('r', "R M'");
    checkEquiv('l', 'L M');
    checkEquiv('u', "U E'");
    checkEquiv('d', 'D E');
    checkEquiv('f', 'F S');
    checkEquiv('b', "B S'");
    checkEquiv('x', "R M' L'");
    checkEquiv('y', "U E' D'");
    checkEquiv('z', "F S B'");
    // Rw / Uw aliases
    checkEquiv('Rw', 'r');
    checkEquiv("Uw'", "u'");
  });

  it('recognizes solved cube after whole-cube rotations x, y, z', () => {
    const cube = new CubeState();
    cube.applyMoves(parseNotation("x y' z x2"));
    expect(cube.isSolved()).toBe(true);
  });

  it('generates valid non-redundant 20-move scrambles that actually scramble the cube', () => {
    const scramble = generateScramble(20);
    expect(scramble.tokens).toHaveLength(20);

    // No consecutive identical faces
    for (let i = 1; i < scramble.tokens.length; i++) {
      expect(scramble.tokens[i][0]).not.toBe(scramble.tokens[i - 1][0]);
    }

    const cube = new CubeState();
    cube.applyMoves(scramble.quarterMoves);
    expect(cube.isSolved()).toBe(false);

    // Applying reverse scramble restores solved state
    const reverse = [...scramble.quarterMoves].reverse().map(getInverseMove);
    cube.applyMoves(reverse);
    expect(cube.isSolved()).toBe(true);
  });
});
