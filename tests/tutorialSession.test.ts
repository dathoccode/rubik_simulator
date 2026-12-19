import { describe, expect, it } from 'vitest';
import { TutorialPracticeSession } from '../src/tutorial/practiceSession';

describe('TutorialPracticeSession (Strict Lock & Undo/Redo Sync)', () => {
  it('rolls back tutorial cursor cleanly on Undo and advances again on Redo', () => {
    const session = new TutorialPracticeSession();
    // Step 2 (index 1): R U R' U'
    let snap = session.start(1);
    expect(snap.cursor).toBe(0);
    expect(snap.expectedMove).toBe('R');

    expect(session.evaluateMove('R')).toBe('correct');
    expect(session.evaluateMove('U')).toBe('correct');
    expect(session.getSnapshot().cursor).toBe(2);
    expect(session.getSnapshot().expectedMove).toBe("R'");

    // Undo U -> cursor rolls back to 1 (expecting U)
    snap = session.onUndo();
    expect(snap.cursor).toBe(1);
    expect(snap.expectedMove).toBe('U');

    // Undo R -> cursor rolls back to 0 (expecting R)
    snap = session.onUndo();
    expect(snap.cursor).toBe(0);
    expect(snap.expectedMove).toBe('R');

    // Redo R -> cursor advances back to 1
    expect(session.onRedo('R')).toBe('correct');
    expect(session.getSnapshot().cursor).toBe(1);
  });

  it('locks further moves immediately on a wrong move until user rolls back with Undo', () => {
    const session = new TutorialPracticeSession();
    // Step 2 (index 1): R U R' U'
    session.start(1);
    expect(session.evaluateMove('R')).toBe('correct');
    expect(session.getSnapshot().expectedMove).toBe('U');

    // Play wrong move F instead of U
    expect(session.evaluateMove('F')).toBe('wrong');
    let snap = session.getSnapshot();
    expect(snap.lockedWrongMove).toBe(true);
    expect(snap.wrongMovePlayed).toBe('F');
    expect(snap.cursor).toBe(1);

    // Subsequent moves (even the originally expected 'U'!) MUST be blocked while locked
    expect(session.evaluateMove('U')).toBe('blocked');
    expect(session.evaluateMove("R'")).toBe('blocked');
    expect(session.getSnapshot().cursor).toBe(1);

    // Undo unlocks the session and returns right back to expecting 'U'
    snap = session.onUndo();
    expect(snap.lockedWrongMove).toBe(false);
    expect(snap.wrongMovePlayed).toBeNull();
    expect(snap.cursor).toBe(1);
    expect(snap.expectedMove).toBe('U');

    // Now the user can play U, R', U' and complete the lesson!
    expect(session.evaluateMove('U')).toBe('correct');
    expect(session.evaluateMove("R'")).toBe('correct');
    expect(session.evaluateMove("U'")).toBe('correct');
    expect(session.getSnapshot().completed).toBe(true);

    // Rolling back from completed state re-opens the final step cleanly!
    snap = session.onUndo();
    expect(snap.completed).toBe(false);
    expect(snap.cursor).toBe(3);
    expect(snap.expectedMove).toBe("U'");
  });
});
