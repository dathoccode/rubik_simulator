import { generateScramble } from './cubeState';
import { formatTimeMs } from './timer';

export type RealTimerPenalty = 'none' | '+2' | 'DNF';

export type RealTimerPhase =
  | 'idle'
  | 'inspecting'
  | 'holding'
  | 'ready'
  | 'running'
  | 'stopped';

export interface RealTimerSolve {
  id: string;
  rawMs: number;
  penalty: RealTimerPenalty;
  scramble: string;
  timestamp: number;
}

export interface RealTimerSettings {
  hideTimeWhileSolving: boolean;
  wcaInspection: boolean;
  holdDelayMs: number;
}

export interface RealTimerTickResult {
  phaseChanged: boolean;
  becameReady: boolean;
  inspectionExpired: boolean;
}

const SOLVES_STORAGE_KEY = 'cubezero.realtimer.solves.v1';
const SETTINGS_STORAGE_KEY = 'cubezero.realtimer.settings.v1';
const MAX_SOLVES = 200;
const STOP_LOCKOUT_MS = 350;
const WCA_INSPECTION_MS = 15_000;
const WCA_PLUS2_LIMIT_MS = 17_000;

export function effectiveTimeMs(solve: RealTimerSolve): number | null {
  if (solve.penalty === 'DNF') return null;
  if (solve.penalty === '+2') return solve.rawMs + 2000;
  return solve.rawMs;
}

export function formatRealSolve(solve: RealTimerSolve): string {
  if (solve.penalty === 'DNF') return 'DNF';
  if (solve.penalty === '+2') return `${formatTimeMs(solve.rawMs + 2000)}+`;
  return formatTimeMs(solve.rawMs);
}

/**
 * Standard WCA trimmed average (Ao5 / Ao12):
 * Drops the single fastest and single slowest solve in the most recent `n` solves.
 * DNF counts as slowest; 2 or more DNFs in the window yields `'DNF'`.
 */
export function computeWcaAverage(
  solves: readonly RealTimerSolve[],
  n: number,
): number | 'DNF' | null {
  if (solves.length < n || n < 3) return null;
  const windowSolves = solves.slice(0, n);
  let dnfCount = 0;
  const numeric: number[] = [];

  for (const s of windowSolves) {
    const eff = effectiveTimeMs(s);
    if (eff === null) {
      dnfCount += 1;
      numeric.push(Number.POSITIVE_INFINITY);
    } else {
      numeric.push(eff);
    }
  }

  if (dnfCount >= 2) return 'DNF';
  numeric.sort((a, b) => a - b);
  // Drop fastest (index 0) and slowest (index n - 1)
  let sum = 0;
  for (let i = 1; i < n - 1; i++) {
    sum += numeric[i];
  }
  return sum / (n - 2);
}

export function formatAverageStat(avg: number | 'DNF' | null): string {
  if (avg === null) return '--';
  if (avg === 'DNF') return 'DNF';
  return formatTimeMs(avg);
}

export class RealCubeTimerStore {
  private solves: RealTimerSolve[];
  private settings: RealTimerSettings;

  constructor() {
    this.solves = this.loadSolves();
    this.settings = this.loadSettings();
  }

  public getSettings(): RealTimerSettings {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<RealTimerSettings>): RealTimerSettings {
    this.settings = { ...this.settings, ...patch };
    this.saveSettings();
    return this.getSettings();
  }

  public list(): readonly RealTimerSolve[] {
    return this.solves;
  }

  public getLatest(): RealTimerSolve | null {
    return this.solves[0] ?? null;
  }

  public addSolve(
    rawMs: number,
    scramble: string,
    penalty: RealTimerPenalty = 'none',
  ): RealTimerSolve {
    const solve: RealTimerSolve = {
      id: `rt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      rawMs: Math.max(10, Math.round(rawMs)),
      penalty,
      scramble,
      timestamp: Date.now(),
    };
    this.solves.unshift(solve);
    if (this.solves.length > MAX_SOLVES) {
      this.solves.length = MAX_SOLVES;
    }
    this.saveSolves();
    return solve;
  }

  public setPenalty(id: string, penalty: RealTimerPenalty): RealTimerSolve | null {
    const found = this.solves.find((s) => s.id === id);
    if (!found) return null;
    found.penalty = penalty;
    this.saveSolves();
    return found;
  }

  public remove(id: string): boolean {
    const idx = this.solves.findIndex((s) => s.id === id);
    if (idx < 0) return false;
    this.solves.splice(idx, 1);
    this.saveSolves();
    return true;
  }

  public clearAll(): void {
    this.solves = [];
    this.saveSolves();
  }

  public getBestSingle(): RealTimerSolve | null {
    let best: RealTimerSolve | null = null;
    let bestMs = Number.POSITIVE_INFINITY;
    for (const s of this.solves) {
      const eff = effectiveTimeMs(s);
      if (eff !== null && eff < bestMs) {
        bestMs = eff;
        best = s;
      }
    }
    return best;
  }

  public getAo5(): number | 'DNF' | null {
    return computeWcaAverage(this.solves, 5);
  }

  public getAo12(): number | 'DNF' | null {
    return computeWcaAverage(this.solves, 12);
  }

  private loadSolves(): RealTimerSolve[] {
    try {
      const raw = localStorage.getItem(SOLVES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveSolves(): void {
    try {
      localStorage.setItem(SOLVES_STORAGE_KEY, JSON.stringify(this.solves));
    } catch {
      // ignore storage quota errors
    }
  }

  private loadSettings(): RealTimerSettings {
    const defaults: RealTimerSettings = {
      hideTimeWhileSolving: false,
      wcaInspection: false,
      holdDelayMs: 300,
    };
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<RealTimerSettings>;
      return {
        hideTimeWhileSolving: parsed.hideTimeWhileSolving ?? defaults.hideTimeWhileSolving,
        wcaInspection: parsed.wcaInspection ?? defaults.wcaInspection,
        holdDelayMs: typeof parsed.holdDelayMs === 'number' ? parsed.holdDelayMs : defaults.holdDelayMs,
      };
    } catch {
      return defaults;
    }
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage quota errors
    }
  }
}

/**
 * Deterministic touch/spacebar state machine for timing physical Rubik's Cube solves.
 * Supports hold-to-ready (300ms), optional 15s WCA inspection, stop lockout, and hide-time mode.
 */
export class RealCubeTimerEngine {
  private readonly store: RealCubeTimerStore;
  private phase: RealTimerPhase = 'idle';
  private currentScramble: string;
  private holdStartMs = 0;
  private inspectionStartMs = 0;
  private runStartMs = 0;
  private lastElapsedMs = 0;
  private stopLockoutUntilMs = 0;
  private pendingInspectionPenalty: RealTimerPenalty = 'none';
  private holdingFromInspection = false;
  private lastRecordedSolve: RealTimerSolve | null = null;

  constructor(store: RealCubeTimerStore, initialScramble?: string) {
    this.store = store;
    this.currentScramble = initialScramble ?? generateScramble(20).notation;
    this.lastRecordedSolve = store.getLatest();
  }

  public getPhase(): RealTimerPhase {
    return this.phase;
  }

  public getCurrentScramble(): string {
    return this.currentScramble;
  }

  public nextScramble(): string {
    this.currentScramble = generateScramble(20).notation;
    return this.currentScramble;
  }

  public getLastSolve(): RealTimerSolve | null {
    return this.lastRecordedSolve;
  }

  public syncLastSolveFromStore(): void {
    this.lastRecordedSolve = this.store.getLatest();
  }

  public getElapsedMs(nowMs: number): number {
    if (this.phase === 'running') {
      return Math.max(0, nowMs - this.runStartMs);
    }
    return this.lastElapsedMs;
  }

  public getInspectionRemainingSec(nowMs: number): number {
    const elapsed = Math.max(0, nowMs - this.inspectionStartMs);
    return Math.ceil((WCA_INSPECTION_MS - elapsed) / 1000);
  }

  public getPendingInspectionPenalty(nowMs: number): RealTimerPenalty {
    if (this.phase !== 'inspecting' && !this.holdingFromInspection) {
      return this.pendingInspectionPenalty;
    }
    const elapsed = Math.max(0, nowMs - this.inspectionStartMs);
    if (elapsed >= WCA_PLUS2_LIMIT_MS) return 'DNF';
    if (elapsed >= WCA_INSPECTION_MS) return '+2';
    return 'none';
  }

  public getHoldProgress(nowMs: number): number {
    if (this.phase === 'ready') return 1;
    if (this.phase !== 'holding') return 0;
    const delay = Math.max(50, this.store.getSettings().holdDelayMs);
    return Math.min(1, Math.max(0, (nowMs - this.holdStartMs) / delay));
  }

  /**
   * Returns the primary display string for the timer screen.
   * When `hideTimeWhileSolving` is enabled and the timer is running, returns null so UI hides digits.
   */
  public getLiveDisplayTime(nowMs: number): string | null {
    if (this.phase === 'running') {
      if (this.store.getSettings().hideTimeWhileSolving) {
        return null;
      }
      return formatTimeMs(this.getElapsedMs(nowMs));
    }
    if (this.phase === 'inspecting' || (this.holdingFromInspection && (this.phase === 'holding' || this.phase === 'ready'))) {
      const pen = this.getPendingInspectionPenalty(nowMs);
      if (pen === 'DNF') return 'DNF';
      if (pen === '+2') return '+2';
      return String(Math.max(1, this.getInspectionRemainingSec(nowMs)));
    }
    if (this.phase === 'holding' || this.phase === 'ready') {
      return '0.00';
    }
    if (this.phase === 'stopped' && this.lastRecordedSolve) {
      return formatRealSolve(this.lastRecordedSolve);
    }
    if (this.lastRecordedSolve) {
      return formatRealSolve(this.lastRecordedSolve);
    }
    return '0.00';
  }

  public onPressDown(nowMs: number): { stoppedSolve: RealTimerSolve | null } {
    // 1. Running -> instant stop!
    if (this.phase === 'running') {
      const elapsed = Math.max(10, nowMs - this.runStartMs);
      this.lastElapsedMs = elapsed;
      this.phase = 'stopped';
      this.stopLockoutUntilMs = nowMs + STOP_LOCKOUT_MS;
      const solve = this.store.addSolve(
        elapsed,
        this.currentScramble,
        this.pendingInspectionPenalty,
      );
      this.lastRecordedSolve = solve;
      this.pendingInspectionPenalty = 'none';
      this.holdingFromInspection = false;
      this.nextScramble();
      return { stoppedSolve: solve };
    }

    // Ignore accidental bounce right after stopping
    if (nowMs < this.stopLockoutUntilMs) {
      return { stoppedSolve: null };
    }

    // 2. Inspecting -> start holding to launch solve
    if (this.phase === 'inspecting') {
      this.holdingFromInspection = true;
      this.phase = 'holding';
      this.holdStartMs = nowMs;
      return { stoppedSolve: null };
    }

    // 3. Idle / Stopped
    if (this.phase === 'idle' || this.phase === 'stopped') {
      if (this.store.getSettings().wcaInspection) {
        // WCA mode: wait for release (quick tap) to start 15s inspection
        this.holdingFromInspection = false;
        this.pendingInspectionPenalty = 'none';
        this.phase = 'holding';
        this.holdStartMs = nowMs;
        return { stoppedSolve: null };
      }

      this.holdingFromInspection = false;
      this.pendingInspectionPenalty = 'none';
      this.phase = 'holding';
      this.holdStartMs = nowMs;
    }

    return { stoppedSolve: null };
  }

  public onPressUp(nowMs: number): { started: boolean; startedInspection: boolean } {
    if (this.phase === 'holding') {
      // In WCA inspection mode (before inspection started), releasing starts 15s inspection
      if (this.store.getSettings().wcaInspection && !this.holdingFromInspection) {
        this.phase = 'inspecting';
        this.inspectionStartMs = nowMs;
        this.pendingInspectionPenalty = 'none';
        return { started: false, startedInspection: true };
      }

      // Released before holdDelayMs elapsed -> revert to inspecting or idle
      if (this.holdingFromInspection) {
        this.phase = 'inspecting';
        this.holdingFromInspection = false;
      } else {
        this.phase = 'idle';
      }
      return { started: false, startedInspection: false };
    }

    if (this.phase === 'ready') {
      if (this.holdingFromInspection) {
        this.pendingInspectionPenalty = this.getPendingInspectionPenalty(nowMs);
        this.holdingFromInspection = false;
      } else {
        this.pendingInspectionPenalty = 'none';
      }
      this.phase = 'running';
      this.runStartMs = nowMs;
      this.lastElapsedMs = 0;
      return { started: true, startedInspection: false };
    }

    return { started: false, startedInspection: false };
  }

  public tick(nowMs: number): RealTimerTickResult {
    const result: RealTimerTickResult = {
      phaseChanged: false,
      becameReady: false,
      inspectionExpired: false,
    };

    if (this.phase === 'holding') {
      // If WCA inspection is enabled and we haven't started inspecting yet, wait for release
      if (this.store.getSettings().wcaInspection && !this.holdingFromInspection) {
        return result;
      }
      const delay = Math.max(50, this.store.getSettings().holdDelayMs);
      if (nowMs - this.holdStartMs >= delay) {
        this.phase = 'ready';
        result.phaseChanged = true;
        result.becameReady = true;
      }
    }

    if (this.phase === 'inspecting') {
      const elapsed = nowMs - this.inspectionStartMs;
      if (elapsed >= WCA_PLUS2_LIMIT_MS) {
        // Inspection exceeded 17s -> record DNF and reset to stopped
        this.phase = 'stopped';
        this.stopLockoutUntilMs = nowMs + STOP_LOCKOUT_MS;
        this.lastElapsedMs = 0;
        this.lastRecordedSolve = this.store.addSolve(0, this.currentScramble, 'DNF');
        this.nextScramble();
        result.phaseChanged = true;
        result.inspectionExpired = true;
      }
    }

    return result;
  }

  public cancelActive(): void {
    this.phase = 'idle';
    this.holdingFromInspection = false;
    this.pendingInspectionPenalty = 'none';
  }
}
