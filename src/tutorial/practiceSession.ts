import type { MoveId } from '../core/types';
import { BEGINNER_STEPS, getStepSolutionMoves } from './beginnerGuide';

export interface CustomPracticeMeta {
  id: string;
  titleVi: string;
  titleEn: string;
  goalVi: string;
  goalEn: string;
  moves: MoveId[];
}

export interface TutorialSessionSnapshot {
  active: boolean;
  stepIndex: number;
  customMeta: CustomPracticeMeta | null;
  moves: MoveId[];
  cursor: number;
  expectedMove: MoveId | null;
  lockedWrongMove: boolean;
  wrongMovePlayed: MoveId | null;
  completed: boolean;
}

/**
 * Deterministic state machine for both the 7-step Beginner Tutorial and CFOP Algorithm Practice:
 * - Advances cursor on each expected move.
 * - On a wrong move: locks further moves until the user rolls back (Undo) or retries.
 * - Keeps cursor & lock state 100% synchronized with Undo and Redo!
 */
export class TutorialPracticeSession {
  private active = false;
  private stepIndex = 0;
  private customMeta: CustomPracticeMeta | null = null;
  private expectedMoves: MoveId[] = [];
  private cursor = 0;
  private lockedWrongMove = false;
  private wrongMovePlayed: MoveId | null = null;
  private completed = false;

  public start(stepIndex: number): TutorialSessionSnapshot {
    const safeIdx = Math.max(0, Math.min(BEGINNER_STEPS.length - 1, stepIndex));
    this.active = true;
    this.stepIndex = safeIdx;
    this.customMeta = null;
    this.expectedMoves = getStepSolutionMoves(BEGINNER_STEPS[safeIdx]);
    this.cursor = 0;
    this.lockedWrongMove = false;
    this.wrongMovePlayed = null;
    this.completed = this.expectedMoves.length === 0;
    return this.getSnapshot();
  }

  public startCustom(meta: CustomPracticeMeta): TutorialSessionSnapshot {
    this.active = true;
    this.stepIndex = -1;
    this.customMeta = meta;
    this.expectedMoves = [...meta.moves];
    this.cursor = 0;
    this.lockedWrongMove = false;
    this.wrongMovePlayed = null;
    this.completed = this.expectedMoves.length === 0;
    return this.getSnapshot();
  }

  public stop(): TutorialSessionSnapshot {
    this.active = false;
    this.customMeta = null;
    this.lockedWrongMove = false;
    this.wrongMovePlayed = null;
    this.completed = false;
    return this.getSnapshot();
  }

  public isActive(): boolean {
    return this.active;
  }

  public isLocked(): boolean {
    return this.active && this.lockedWrongMove;
  }

  public getExpectedMove(): MoveId | null {
    if (!this.active || this.completed || this.lockedWrongMove) return null;
    return this.expectedMoves[this.cursor] ?? null;
  }

  /**
   * Called before executing a user/demo move while tutorial is active.
   * Returns:
   * - 'blocked': move must NOT be executed because session is currently locked on a prior wrong move.
   * - 'correct': move matches expected token; cursor advances.
   * - 'wrong': move executes so user sees mistake, then session LOCKS until Undo/Retry!
   * - 'ignored': tutorial is not active or already completed.
   */
  public evaluateMove(
    physicalMove: MoveId,
    logicalMove?: MoveId,
  ): 'blocked' | 'correct' | 'wrong' | 'ignored' {
    if (!this.active || this.completed) return 'ignored';
    if (this.lockedWrongMove) return 'blocked';

    const expected = this.expectedMoves[this.cursor];
    const displayMove = logicalMove ?? physicalMove;

    if (displayMove === expected || physicalMove === expected) {
      this.cursor += 1;
      if (this.cursor >= this.expectedMoves.length) {
        this.completed = true;
      }
      return 'correct';
    }

    this.lockedWrongMove = true;
    this.wrongMovePlayed = displayMove;
    return 'wrong';
  }

  /**
   * Called when user performs Undo (rollback) while tutorial is active.
   * - If locked on a wrong move: unlocks and returns to exact expected token.
   * - Otherwise: decrements cursor by 1 (and clears completed flag if rolling back final move).
   */
  public onUndo(): TutorialSessionSnapshot {
    if (!this.active) return this.getSnapshot();

    if (this.lockedWrongMove) {
      this.lockedWrongMove = false;
      this.wrongMovePlayed = null;
      return this.getSnapshot();
    }

    if (this.cursor > 0) {
      this.cursor -= 1;
      this.completed = false;
    }
    return this.getSnapshot();
  }

  /**
   * Called when user performs Redo while tutorial is active.
   * Re-evaluates the replayed move so cursor & lock stay 100% consistent.
   */
  public onRedo(replayedMove: MoveId): 'correct' | 'wrong' | 'ignored' {
    if (!this.active) return 'ignored';
    const res = this.evaluateMove(replayedMove, replayedMove);
    return res === 'blocked' ? 'ignored' : res;
  }

  public getSnapshot(): TutorialSessionSnapshot {
    return {
      active: this.active,
      stepIndex: this.stepIndex,
      customMeta: this.customMeta,
      moves: this.expectedMoves,
      cursor: this.cursor,
      expectedMove: this.active && !this.completed ? (this.expectedMoves[this.cursor] ?? null) : null,
      lockedWrongMove: this.lockedWrongMove,
      wrongMovePlayed: this.wrongMovePlayed,
      completed: this.completed,
    };
  }
}
