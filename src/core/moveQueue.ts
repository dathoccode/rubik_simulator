import { getInverseMove } from './moves';
import type { MoveId } from './types';

export interface ActiveTurn {
  moveId: MoveId;
  elapsedMs: number;
  durationMs: number;
  progress: number;
}

export interface MoveQueueCallbacks {
  onTurnStart: (moveId: MoveId) => void;
  onTurnProgress: (moveId: MoveId, easedProgress: number) => void;
  onTurnComplete: (moveId: MoveId, source: MoveSource) => void;
  onHistoryChange?: () => void;
}

export type MoveSource = 'user' | 'undo' | 'redo' | 'scramble';

interface QueuedMove {
  moveId: MoveId;
  source: MoveSource;
}

/** Smooth fast-out ease curve tuned for crisp mechanical speedcube snap */
export function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

/**
 * Ultra-low-latency adaptive move queue:
 * - Zero dropped inputs regardless of burst TPS.
 * - Starts animating on the exact frame a move is enqueued (0ms artificial wait).
 * - Automatically compresses duration when moves pile up in the queue,
 *   and snaps immediately when burst backlog grows or baseDurationMs === 0,
 *   eliminating sluggish "trailing queue" feel.
 */
export class AdaptiveMoveQueue {
  private queue: QueuedMove[] = [];
  private active: { moveId: MoveId; source: MoveSource; elapsedMs: number; durationMs: number } | null = null;
  private baseDurationMs: number;
  private callbacks: MoveQueueCallbacks;

  private undoStack: MoveId[] = [];
  private redoStack: MoveId[] = [];
  private readonly maxHistory = 300;

  constructor(callbacks: MoveQueueCallbacks, baseDurationMs = 80) {
    this.callbacks = callbacks;
    this.baseDurationMs = baseDurationMs;
  }

  public setBaseDurationMs(ms: number): void {
    this.baseDurationMs = Math.max(0, Math.min(300, Math.round(ms)));
    if (this.active) {
      this.active.durationMs = this.computeEffectiveDuration();
    }
  }

  public getBaseDurationMs(): number {
    return this.baseDurationMs;
  }

  public isAnimating(): boolean {
    return this.active !== null || this.queue.length > 0;
  }

  public getQueueLength(): number {
    return this.queue.length + (this.active ? 1 : 0);
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public getMoveHistory(): readonly MoveId[] {
    return this.undoStack;
  }

  public clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.callbacks.onHistoryChange?.();
  }

  public restoreHistory(history: readonly MoveId[]): void {
    this.undoStack = [...history];
    this.redoStack = [];
    this.callbacks.onHistoryChange?.();
  }

  public enqueue(moveId: MoveId, source: MoveSource = 'user'): void {
    if (source === 'user') {
      this.undoStack.push(moveId);
      if (this.undoStack.length > this.maxHistory) {
        this.undoStack.shift();
      }
      this.redoStack = [];
      this.callbacks.onHistoryChange?.();
    }

    // Instant mode (0ms) — apply synchronously with zero visual lag
    if (this.baseDurationMs === 0) {
      if (this.active) {
        this.finishActiveImmediate();
      }
      while (this.queue.length > 0) {
        const next = this.queue.shift()!;
        this.callbacks.onTurnStart(next.moveId);
        this.callbacks.onTurnProgress(next.moveId, 1);
        this.callbacks.onTurnComplete(next.moveId, next.source);
      }
      this.callbacks.onTurnStart(moveId);
      this.callbacks.onTurnProgress(moveId, 1);
      this.callbacks.onTurnComplete(moveId, source);
      return;
    }

    this.queue.push({ moveId, source });

    if (!this.active) {
      this.startNext();
    } else {
      // Adaptive compression: tighten remaining duration of the currently animating move
      // so fast bursts (e.g. R U R' U' at 10+ TPS) never feel sluggish!
      const backlog = this.queue.length;
      if (backlog >= 3) {
        // Backlog too deep: finish active turn immediately to keep input tactile & snappy
        this.finishActiveImmediate();
        this.startNext();
      } else {
        const targetDur = this.computeEffectiveDuration();
        if (this.active.durationMs > targetDur) {
          // Preserve visual progress while shortening remaining time
          const progress = this.active.durationMs > 0 ? this.active.elapsedMs / this.active.durationMs : 1;
          this.active.durationMs = targetDur;
          this.active.elapsedMs = progress * targetDur;
        }
      }
    }
  }

  public undo(): MoveId | null {
    const last = this.undoStack.pop();
    if (!last) return null;
    this.redoStack.push(last);
    this.callbacks.onHistoryChange?.();
    const inv = getInverseMove(last);
    this.enqueue(inv, 'undo');
    return inv;
  }

  public redo(): MoveId | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(next);
    this.callbacks.onHistoryChange?.();
    this.enqueue(next, 'redo');
    return next;
  }

  /** Immediately finish all active & queued turns (used before Reset or Scramble). */
  public flushAll(): void {
    if (this.active) {
      this.finishActiveImmediate();
    }
    while (this.queue.length > 0) {
      const item = this.queue.shift()!;
      this.callbacks.onTurnStart(item.moveId);
      this.callbacks.onTurnProgress(item.moveId, 1);
      this.callbacks.onTurnComplete(item.moveId, item.source);
    }
  }

  /** Cancel everything without applying queued moves (used on hard Reset). */
  public cancelAll(): void {
    this.active = null;
    this.queue = [];
    this.clearHistory();
  }

  /**
   * Advance animation by dtMs. Returns true if scene needs rendering this frame.
   */
  public tick(dtMs: number): boolean {
    if (!this.active) {
      if (this.queue.length === 0) return false;
      this.startNext();
    }

    let remainingDt = Math.max(0, dtMs);
    let safety = 0;

    while (this.active && safety < 16) {
      safety++;
      if (this.active.durationMs <= 0) {
        this.finishActiveImmediate();
        this.startNext();
        continue;
      }

      const timeLeft = this.active.durationMs - this.active.elapsedMs;
      if (remainingDt >= timeLeft) {
        remainingDt -= timeLeft;
        this.finishActiveImmediate();
        this.startNext();
      } else {
        this.active.elapsedMs += remainingDt;
        const linear = Math.min(1, this.active.elapsedMs / this.active.durationMs);
        this.callbacks.onTurnProgress(this.active.moveId, easeOutCubic(linear));
        break;
      }
    }

    return true;
  }

  private computeEffectiveDuration(): number {
    if (this.baseDurationMs === 0) return 0;
    const backlog = this.queue.length;
    if (backlog === 0) return this.baseDurationMs;
    if (backlog === 1) return Math.max(24, Math.round(this.baseDurationMs * 0.62));
    if (backlog === 2) return Math.max(16, Math.round(this.baseDurationMs * 0.4));
    return Math.max(10, Math.round(this.baseDurationMs * 0.25));
  }

  private startNext(): void {
    const next = this.queue.shift();
    if (!next) {
      this.active = null;
      return;
    }

    const durationMs = this.computeEffectiveDuration();
    this.active = {
      moveId: next.moveId,
      source: next.source,
      elapsedMs: 0,
      durationMs,
    };

    this.callbacks.onTurnStart(next.moveId);
    if (durationMs <= 0) {
      this.finishActiveImmediate();
      this.startNext();
    } else {
      // Push immediate tiny visual nudge (first-frame responsiveness!)
      this.callbacks.onTurnProgress(next.moveId, 0.04);
    }
  }

  private finishActiveImmediate(): void {
    if (!this.active) return;
    const finished = this.active;
    this.active = null;
    this.callbacks.onTurnProgress(finished.moveId, 1);
    this.callbacks.onTurnComplete(finished.moveId, finished.source);
  }
}
