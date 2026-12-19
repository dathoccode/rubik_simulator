const SMASH_STORAGE_KEY = 'cubezero.smash.penalty.v1';
const BASE_COOLDOWN_MINUTES = 10;

export interface SmashPenaltySnapshot {
  smashCount: number;
  isBroken: boolean;
  cooldownUntilMs: number;
  remainingMs: number;
  canAutoReassemble: boolean;
  nextCooldownMinutes: number;
}

interface PersistedSmashState {
  smashCount: number;
  isBroken: boolean;
  cooldownUntilMs: number;
}

export function formatCooldownMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Tracks how many times the user smashed the Rubik's Cube and enforces an
 * escalating cooldown (10 min -> 20 min -> 30 min ...) before Auto-Reassemble unlocks.
 * Manual hand reassembly by clicking all 26 scattered cubies is always available immediately!
 */
export class SmashPenaltyTracker {
  private smashCount = 0;
  private isBroken = false;
  private cooldownUntilMs = 0;

  constructor() {
    this.load();
  }

  public recordSmash(nowMs = Date.now()): SmashPenaltySnapshot {
    this.smashCount += 1;
    const cooldownMinutes = BASE_COOLDOWN_MINUTES * this.smashCount;
    this.isBroken = true;
    this.cooldownUntilMs = nowMs + cooldownMinutes * 60_000;
    this.save();
    return this.getSnapshot(nowMs);
  }

  public markReassembled(): void {
    this.isBroken = false;
    this.cooldownUntilMs = 0;
    this.save();
  }

  public getSnapshot(nowMs = Date.now()): SmashPenaltySnapshot {
    const remainingMs = this.isBroken ? Math.max(0, this.cooldownUntilMs - nowMs) : 0;
    return {
      smashCount: this.smashCount,
      isBroken: this.isBroken,
      cooldownUntilMs: this.cooldownUntilMs,
      remainingMs,
      canAutoReassemble: !this.isBroken || remainingMs <= 0,
      nextCooldownMinutes: BASE_COOLDOWN_MINUTES * (this.smashCount + 1),
    };
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(SMASH_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedSmashState>;
      this.smashCount = Math.max(0, Math.floor(Number(parsed.smashCount) || 0));
      this.isBroken = Boolean(parsed.isBroken);
      this.cooldownUntilMs = Math.max(0, Number(parsed.cooldownUntilMs) || 0);
    } catch {
      // ignore
    }
  }

  private save(): void {
    try {
      const payload: PersistedSmashState = {
        smashCount: this.smashCount,
        isBroken: this.isBroken,
        cooldownUntilMs: this.cooldownUntilMs,
      };
      localStorage.setItem(SMASH_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }
}
