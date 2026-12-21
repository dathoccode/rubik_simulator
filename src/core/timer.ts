import type { SolveRecord } from './types';

export type TimerPhase = 'idle' | 'ready' | 'running' | 'solved';

export interface TimerSnapshot {
  phase: TimerPhase;
  elapsedMs: number;
  turnCount: number;
  currentScramble: string;
}

const STORAGE_KEY = 'cubezero.solves.v1';
const MAX_STORED_SOLVES = 100;

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSeconds = clamped / 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  if (minutes > 0) {
    return `${minutes}:${seconds.toFixed(2).padStart(5, '0')}`;
  }
  return seconds.toFixed(2);
}

export class SpeedcubeTimer {
  private phase: TimerPhase = 'idle';
  private startPerfMs = 0;
  private elapsedMs = 0;
  private turnCount = 0;
  private currentScramble = '';
  private records: SolveRecord[] = [];

  constructor() {
    this.records = this.loadRecords();
  }

  public getPhase(): TimerPhase {
    return this.phase;
  }

  public getElapsedMs(nowPerfMs = performance.now()): number {
    if (this.phase === 'running') {
      return Math.max(0, nowPerfMs - this.startPerfMs);
    }
    return this.elapsedMs;
  }

  public getTurnCount(): number {
    return this.turnCount;
  }

  public getTps(nowPerfMs = performance.now()): number {
    const secs = this.getElapsedMs(nowPerfMs) / 1000;
    if (secs <= 0.01 || this.turnCount === 0) return 0;
    return this.turnCount / secs;
  }

  public getCurrentScramble(): string {
    return this.currentScramble;
  }

  public getRecords(): readonly SolveRecord[] {
    return this.records;
  }

  public getBestRecord(): SolveRecord | null {
    if (this.records.length === 0) return null;
    let best = this.records[0];
    for (let i = 1; i < this.records.length; i++) {
      if (this.records[i].timeMs < best.timeMs) best = this.records[i];
    }
    return best;
  }

  public getAo5(): number | null {
    if (this.records.length < 5) return null;
    const recent = this.records.slice(0, 5).map((r) => r.timeMs).sort((a, b) => a - b);
    // Drop fastest and slowest
    return (recent[1] + recent[2] + recent[3]) / 3;
  }

  /** Called after applying a new scramble: arm the timer to auto-start on first turn. */
  public armForScramble(scrambleNotation: string): void {
    this.phase = 'ready';
    this.elapsedMs = 0;
    this.turnCount = 0;
    this.currentScramble = scrambleNotation;
  }

  /** Resumes an in-progress scramble saved to cloud/local storage. */
  public resumeFromSaved(scrambleNotation: string, savedElapsedMs: number, savedTurns: number): void {
    this.phase = 'ready';
    this.elapsedMs = Math.max(0, savedElapsedMs);
    this.turnCount = Math.max(0, savedTurns);
    this.currentScramble = scrambleNotation;
  }

  /** Captures exact timer state (used to pause & restore solve when previewing a pinned formula). */
  public captureSnapshot(nowPerfMs = performance.now()): TimerSnapshot {
    return {
      phase: this.phase,
      elapsedMs: this.getElapsedMs(nowPerfMs),
      turnCount: this.turnCount,
      currentScramble: this.currentScramble,
    };
  }

  /** Restores a previously captured timer snapshot seamlessly from the exact paused millisecond. */
  public restoreSnapshot(snap: TimerSnapshot, nowPerfMs = performance.now()): void {
    this.phase = snap.phase;
    this.elapsedMs = Math.max(0, snap.elapsedMs);
    this.turnCount = Math.max(0, snap.turnCount);
    this.currentScramble = snap.currentScramble;
    if (snap.phase === 'running') {
      this.startPerfMs = nowPerfMs - this.elapsedMs;
    }
  }

  /** Called on Reset to solved cube. */
  public reset(): void {
    this.phase = 'idle';
    this.elapsedMs = 0;
    this.turnCount = 0;
    this.currentScramble = '';
  }

  /**
   * Called whenever the user performs a move.
   * Starts the timer automatically on the first actual face/slice/wide turn in `ready` state.
   */
  public onUserMove(countsAsTurn: boolean, nowPerfMs = performance.now()): void {
    if (this.phase === 'ready') {
      if (!countsAsTurn) return; // Allow x/y/z cube inspection rotations before timer starts!
      this.phase = 'running';
      // Continue cleanly from savedElapsedMs if resumed from a saved slot
      this.startPerfMs = nowPerfMs - this.elapsedMs;
      this.turnCount = this.turnCount + 1;
      return;
    }

    if (this.phase === 'running' && countsAsTurn) {
      this.turnCount++;
    }
  }

  /**
   * Called when cube transitions into solved state.
   * Returns the newly recorded SolveRecord and whether it is a new Personal Best.
   */
  public onCubeSolved(nowPerfMs = performance.now()): { record: SolveRecord; isNewPB: boolean } | null {
    if (this.phase !== 'running') return null;

    this.elapsedMs = Math.max(10, nowPerfMs - this.startPerfMs);
    this.phase = 'solved';

    const prevBest = this.getBestRecord();
    const isNewPB = prevBest === null || this.elapsedMs < prevBest.timeMs;

    const secs = this.elapsedMs / 1000;
    const record: SolveRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timeMs: Math.round(this.elapsedMs),
      moves: this.turnCount,
      tps: Number((this.turnCount / Math.max(0.05, secs)).toFixed(2)),
      scramble: this.currentScramble,
      timestamp: Date.now(),
    };

    this.records.unshift(record);
    if (this.records.length > MAX_STORED_SOLVES) {
      this.records.length = MAX_STORED_SOLVES;
    }
    this.saveRecords();

    return { record, isNewPB };
  }

  public clearRecords(): void {
    this.records = [];
    this.saveRecords();
  }

  private loadRecords(): SolveRecord[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveRecords(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
    } catch {
      // Ignore storage quota errors
    }
  }
}
