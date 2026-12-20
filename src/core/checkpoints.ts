import { CubeState } from './cubeState';
import type { CubieState } from './types';

const CHECKPOINTS_STORAGE_KEY = 'cubezero.checkpoints.v1';
const MAX_CHECKPOINTS = 40;

export interface CubeCheckpoint {
  id: string;
  name: string;
  cubies: CubieState[];
  faceletSignature: string;
  isSolved: boolean;
  scrambleNotation: string;
  elapsedMs: number;
  movesCount: number;
  createdAt: number;
}

export interface CreateCheckpointMeta {
  name?: string;
  scrambleNotation?: string;
  elapsedMs?: number;
  movesCount?: number;
}

function cloneCubies(cubies: readonly CubieState[]): CubieState[] {
  return cubies.map((c) => ({
    id: c.id,
    x: c.x,
    y: c.y,
    z: c.z,
    stickers: { ...c.stickers },
  }));
}

/**
 * Manages named Rubik's Cube state snapshots (Checkpoints) persisted in localStorage.
 * Stores exact 27-cubie states so any checkpoint restores with 100% fidelity and zero drift.
 */
export class CheckpointStore {
  private checkpoints: CubeCheckpoint[] = [];

  constructor() {
    this.checkpoints = this.load();
  }

  public list(): readonly CubeCheckpoint[] {
    return this.checkpoints;
  }

  public getById(id: string): CubeCheckpoint | null {
    return this.checkpoints.find((c) => c.id === id) ?? null;
  }

  public create(state: CubeState, meta: CreateCheckpointMeta = {}): CubeCheckpoint {
    const now = Date.now();
    const defaultLabel = `Checkpoint #${this.checkpoints.length + 1}`;
    const name = meta.name?.trim() || defaultLabel;

    const cp: CubeCheckpoint = {
      id: `cp-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      cubies: cloneCubies(state.cubies),
      faceletSignature: state.getFaceletSignature(),
      isSolved: state.isSolved(),
      scrambleNotation: meta.scrambleNotation ?? '',
      elapsedMs: Math.max(0, Math.round(meta.elapsedMs ?? 0)),
      movesCount: Math.max(0, Math.floor(meta.movesCount ?? 0)),
      createdAt: now,
    };

    this.checkpoints.unshift(cp);
    if (this.checkpoints.length > MAX_CHECKPOINTS) {
      this.checkpoints.length = MAX_CHECKPOINTS;
    }
    this.save();
    return cp;
  }

  public rename(id: string, nextName: string): CubeCheckpoint | null {
    const clean = nextName.trim();
    if (!clean) return null;
    const found = this.checkpoints.find((c) => c.id === id);
    if (!found) return null;
    found.name = clean.slice(0, 60);
    this.save();
    return found;
  }

  public remove(id: string): boolean {
    const before = this.checkpoints.length;
    this.checkpoints = this.checkpoints.filter((c) => c.id !== id);
    if (this.checkpoints.length !== before) {
      this.save();
      return true;
    }
    return false;
  }

  public clearAll(): void {
    this.checkpoints = [];
    this.save();
  }

  public toCubeState(cp: CubeCheckpoint): CubeState {
    return new CubeState(cloneCubies(cp.cubies));
  }

  private load(): CubeCheckpoint[] {
    try {
      const raw = localStorage.getItem(CHECKPOINTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is CubeCheckpoint =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          Array.isArray(item.cubies) &&
          item.cubies.length === 27,
      );
    } catch {
      return [];
    }
  }

  private save(): void {
    try {
      localStorage.setItem(CHECKPOINTS_STORAGE_KEY, JSON.stringify(this.checkpoints));
    } catch {
      // ignore storage errors
    }
  }
}
