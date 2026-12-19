import { ACTION_IDS, ALL_MOVE_IDS, DOUBLE_MOVES } from '../core/moves';
import type { ActionId, BindableId, DoubleMoveId, KeyPresetId, MoveId } from '../core/types';

export interface KeyCombo {
  code: string;
  shift?: boolean;
  alt?: boolean;
  ctrl?: boolean;
}

export type KeyBindingMap = Record<BindableId, KeyCombo[]>;

const STORAGE_KEY_OVERRIDES = 'cubezero.keyoverrides.v2';

export const ALL_BINDABLE_IDS: readonly BindableId[] = [
  ...ALL_MOVE_IDS,
  ...DOUBLE_MOVES,
  ...ACTION_IDS,
];

export function serializeCombo(combo: KeyCombo): string {
  const parts: string[] = [];
  if (combo.ctrl) parts.push('Ctrl');
  if (combo.alt) parts.push('Alt');
  if (combo.shift) parts.push('Shift');
  parts.push(combo.code);
  return parts.join('+');
}

export function formatComboLabel(combo: KeyCombo | null | undefined): string {
  if (!combo) return '—';
  const parts: string[] = [];
  if (combo.ctrl) parts.push('Ctrl');
  if (combo.alt) parts.push('Alt');
  if (combo.shift) parts.push('Shift');

  const code = combo.code;
  let keyLabel = code;
  if (code.startsWith('Key')) keyLabel = code.slice(3);
  else if (code.startsWith('Digit')) keyLabel = code.slice(5);
  else if (code === 'Space') keyLabel = 'Space';
  else if (code === 'Backspace') keyLabel = 'Bksp';
  else if (code === 'Semicolon') keyLabel = ';';
  else if (code === 'Comma') keyLabel = ',';
  else if (code === 'Period') keyLabel = '.';
  else if (code === 'Slash') keyLabel = '/';
  else if (code === 'ArrowUp') keyLabel = '↑';
  else if (code === 'ArrowDown') keyLabel = '↓';
  else if (code === 'ArrowLeft') keyLabel = '←';
  else if (code === 'ArrowRight') keyLabel = '→';
  else if (code === 'BracketLeft') keyLabel = '[';
  else if (code === 'BracketRight') keyLabel = ']';

  parts.push(keyLabel);
  return parts.join('+');
}

const k = (code: string, shift = false, alt = false, ctrl = false): KeyCombo => ({
  code,
  shift,
  alt,
  ctrl,
});

const DEFAULT_ACTIONS: Record<ActionId, KeyCombo[]> = {
  'act:scramble': [k('Space')],
  'act:reset': [k('KeyR', false, false, true)],
  'act:undo': [k('KeyZ', false, false, true), k('Backspace')],
  'act:redo': [k('KeyY', false, false, true), k('KeyZ', true, false, true)],
  'act:smash': [k('KeyK', true, true)],
  'act:resetCamera': [k('KeyC', false, true)],
};

const DEFAULT_DOUBLES: Record<DoubleMoveId, KeyCombo[]> = {
  R2: [],
  L2: [],
  U2: [],
  D2: [],
  F2: [],
  B2: [],
  M2: [],
};

/**
 * Preset 1: Notation (Default — intuitive & matches Rubik tutorials directly)
 * Uses physical KeyboardEvent.code so Vietnamese IME (Telex/VNI) never interferes!
 */
export const NOTATION_PRESET: KeyBindingMap = {
  R: [k('KeyR')],
  "R'": [k('KeyR', true)],
  L: [k('KeyL')],
  "L'": [k('KeyL', true)],
  U: [k('KeyU')],
  "U'": [k('KeyU', true)],
  D: [k('KeyD')],
  "D'": [k('KeyD', true)],
  F: [k('KeyF')],
  "F'": [k('KeyF', true)],
  B: [k('KeyB')],
  "B'": [k('KeyB', true)],

  M: [k('KeyM')],
  "M'": [k('KeyM', true)],
  E: [k('KeyE')],
  "E'": [k('KeyE', true)],
  S: [k('KeyS')],
  "S'": [k('KeyS', true)],

  r: [k('KeyR', false, true)],
  "r'": [k('KeyR', true, true)],
  l: [k('KeyL', false, true)],
  "l'": [k('KeyL', true, true)],
  u: [k('KeyU', false, true)],
  "u'": [k('KeyU', true, true)],
  d: [k('KeyD', false, true)],
  "d'": [k('KeyD', true, true)],
  f: [k('KeyF', false, true)],
  "f'": [k('KeyF', true, true)],
  b: [k('KeyB', false, true)],
  "b'": [k('KeyB', true, true)],

  x: [k('KeyX'), k('ArrowUp')],
  "x'": [k('KeyX', true), k('ArrowDown')],
  y: [k('KeyY'), k('ArrowLeft')],
  "y'": [k('KeyY', true), k('ArrowRight')],
  z: [k('KeyZ'), k('ArrowRight', true)],
  "z'": [k('KeyZ', true), k('ArrowLeft', true)],

  ...DEFAULT_DOUBLES,
  ...DEFAULT_ACTIONS,
};

/**
 * Preset 2: csTimer / CubeSim two-hand speedcubing layout
 */
export const CSTIMER_PRESET: KeyBindingMap = {
  R: [k('KeyI')],
  "R'": [k('KeyK')],
  L: [k('KeyD')],
  "L'": [k('KeyE')],
  U: [k('KeyJ')],
  "U'": [k('KeyF')],
  D: [k('KeyS')],
  "D'": [k('KeyL')],
  F: [k('KeyH')],
  "F'": [k('KeyG')],
  B: [k('KeyW')],
  "B'": [k('KeyO')],

  M: [k('Period'), k('KeyX')],
  "M'": [k('Digit5'), k('Digit6')],
  E: [k('Digit2'), k('KeyS', false, true)],
  "E'": [k('Digit9'), k('KeyL', false, true)],
  S: [k('KeyH', false, true)],
  "S'": [k('KeyG', false, true)],

  r: [k('KeyU')],
  "r'": [k('KeyM')],
  l: [k('KeyV')],
  "l'": [k('KeyR')],
  u: [k('Comma')],
  "u'": [k('KeyC')],
  d: [k('KeyZ', false, true)],
  "d'": [k('Slash', false, true)],
  f: [k('KeyH', true)],
  "f'": [k('KeyG', true)],
  b: [k('KeyW', true)],
  "b'": [k('KeyO', true)],

  x: [k('KeyY'), k('KeyT'), k('ArrowUp')],
  "x'": [k('KeyN'), k('KeyB'), k('ArrowDown')],
  y: [k('Semicolon'), k('ArrowLeft')],
  "y'": [k('KeyA'), k('ArrowRight')],
  z: [k('KeyP')],
  "z'": [k('KeyQ')],

  ...DEFAULT_DOUBLES,
  ...DEFAULT_ACTIONS,
};

export function getPresetMap(preset: KeyPresetId): KeyBindingMap {
  if (preset === 'cstimer') return CSTIMER_PRESET;
  return NOTATION_PRESET;
}

export type StoredOverrides = Partial<Record<KeyPresetId, Partial<Record<BindableId, KeyCombo | null>>>>;

export class KeymapStore {
  private preset: KeyPresetId;
  private overrides: StoredOverrides;
  private lookup = new Map<string, BindableId>();

  constructor(initialPreset: KeyPresetId = 'notation') {
    this.preset = initialPreset;
    this.overrides = this.loadOverrides();
    this.rebuildLookup();
  }

  public getPreset(): KeyPresetId {
    return this.preset;
  }

  public setPreset(preset: KeyPresetId): void {
    this.preset = preset;
    this.rebuildLookup();
  }

  public getPrimaryCombo(id: BindableId): KeyCombo | null {
    const presetOverrides = this.overrides[this.preset];
    if (presetOverrides && id in presetOverrides) {
      return presetOverrides[id] ?? null;
    }
    return getPresetMap(this.preset)[id]?.[0] ?? null;
  }

  public findConflict(combo: KeyCombo, ignoreId?: BindableId): BindableId | null {
    const existing = this.lookup.get(serializeCombo(combo)) ?? null;
    if (existing && existing !== ignoreId) return existing;
    return null;
  }

  public setCustomBinding(id: BindableId, combo: KeyCombo | null): BindableId | null {
    if (!this.overrides[this.preset]) {
      this.overrides[this.preset] = {};
    }
    const presetOverrides = this.overrides[this.preset]!;
    let replacedId: BindableId | null = null;

    if (combo) {
      const conflict = this.findConflict(combo, id);
      if (conflict) {
        presetOverrides[conflict] = null;
        replacedId = conflict;
      }
    }

    presetOverrides[id] = combo;
    this.saveOverrides();
    this.rebuildLookup();
    return replacedId;
  }

  public resetPresetBindings(): void {
    delete this.overrides[this.preset];
    this.saveOverrides();
    this.rebuildLookup();
  }

  public exportOverrides(): StoredOverrides {
    return JSON.parse(JSON.stringify(this.overrides));
  }

  public importOverrides(data: StoredOverrides): void {
    if (!data || typeof data !== 'object') return;
    this.overrides = data;
    this.saveOverrides();
    this.rebuildLookup();
  }

  public resolve(code: string, shift: boolean, alt: boolean, ctrl: boolean): BindableId | null {
    return this.lookup.get(serializeCombo({ code, shift, alt, ctrl })) ?? null;
  }

  public isMoveId(id: BindableId): id is MoveId {
    return (ALL_MOVE_IDS as readonly string[]).includes(id);
  }

  public isDoubleMoveId(id: BindableId): id is DoubleMoveId {
    return (DOUBLE_MOVES as readonly string[]).includes(id);
  }

  private rebuildLookup(): void {
    this.lookup.clear();
    const baseMap = getPresetMap(this.preset);
    const customMap = this.overrides[this.preset] ?? {};

    for (const id of ALL_BINDABLE_IDS) {
      if (id in customMap) continue;
      for (const combo of baseMap[id] ?? []) {
        this.lookup.set(serializeCombo(combo), id);
      }
    }
    for (const [id, combo] of Object.entries(customMap) as [BindableId, KeyCombo | null | undefined][]) {
      if (!combo) continue;
      this.lookup.set(serializeCombo(combo), id);
    }
  }

  private loadOverrides(): StoredOverrides {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_OVERRIDES);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private saveOverrides(): void {
    try {
      localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(this.overrides));
    } catch {
      // ignore storage quota errors
    }
  }
}
