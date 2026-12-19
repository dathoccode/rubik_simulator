import type { KeyPresetId, MoveId } from '../core/types';

export interface KeyCombo {
  code: string;
  shift?: boolean;
  alt?: boolean;
}

export type KeyBindingMap = Record<MoveId, KeyCombo[]>;

const STORAGE_KEY_OVERRIDES = 'cubezero.keyoverrides.v1';

export function serializeCombo(combo: KeyCombo): string {
  const parts: string[] = [];
  if (combo.alt) parts.push('Alt');
  if (combo.shift) parts.push('Shift');
  parts.push(combo.code);
  return parts.join('+');
}

export function formatComboLabel(combo: KeyCombo): string {
  const parts: string[] = [];
  if (combo.alt) parts.push('Alt');
  if (combo.shift) parts.push('Shift');

  const code = combo.code;
  let keyLabel = code;
  if (code.startsWith('Key')) keyLabel = code.slice(3);
  else if (code.startsWith('Digit')) keyLabel = code.slice(5);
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

const k = (code: string, shift = false, alt = false): KeyCombo => ({ code, shift, alt });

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
};

/**
 * Preset 2: csTimer / CubeSim two-hand speedcubing layout
 * Dedicated single-keypress CW & CCW keys under both hands for maximum TPS.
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
};

export function getPresetMap(preset: KeyPresetId): KeyBindingMap {
  return preset === 'cstimer' ? CSTIMER_PRESET : NOTATION_PRESET;
}

type StoredOverrides = Partial<Record<KeyPresetId, Partial<Record<MoveId, KeyCombo>>>>;

export class KeymapStore {
  private preset: KeyPresetId;
  private overrides: StoredOverrides;
  private lookup = new Map<string, MoveId>();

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

  public getPrimaryCombo(moveId: MoveId): KeyCombo {
    const custom = this.overrides[this.preset]?.[moveId];
    if (custom) return custom;
    return getPresetMap(this.preset)[moveId][0];
  }

  public getAllCombos(moveId: MoveId): KeyCombo[] {
    const custom = this.overrides[this.preset]?.[moveId];
    if (custom) return [custom];
    return getPresetMap(this.preset)[moveId];
  }

  public setCustomBinding(moveId: MoveId, combo: KeyCombo): void {
    if (!this.overrides[this.preset]) {
      this.overrides[this.preset] = {};
    }
    // Remove conflict if another move used the exact same custom combo
    const targetSig = serializeCombo(combo);
    const presetOverrides = this.overrides[this.preset]!;
    for (const [m, c] of Object.entries(presetOverrides)) {
      if (c && serializeCombo(c) === targetSig) {
        delete presetOverrides[m as MoveId];
      }
    }
    presetOverrides[moveId] = combo;
    this.saveOverrides();
    this.rebuildLookup();
  }

  public resetPresetBindings(): void {
    delete this.overrides[this.preset];
    this.saveOverrides();
    this.rebuildLookup();
  }

  public resolve(code: string, shift: boolean, alt: boolean): MoveId | null {
    return this.lookup.get(serializeCombo({ code, shift, alt })) ?? null;
  }

  private rebuildLookup(): void {
    this.lookup.clear();
    const baseMap = getPresetMap(this.preset);
    const customMap = this.overrides[this.preset] ?? {};

    // First register defaults (for moves without custom override)
    for (const [moveId, combos] of Object.entries(baseMap) as [MoveId, KeyCombo[]][]) {
      if (customMap[moveId]) continue;
      for (const combo of combos) {
        this.lookup.set(serializeCombo(combo), moveId);
      }
    }
    // Then apply custom overrides with highest priority
    for (const [moveId, combo] of Object.entries(customMap) as [MoveId, KeyCombo | undefined][]) {
      if (!combo) continue;
      this.lookup.set(serializeCombo(combo), moveId);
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
      // ignore storage errors
    }
  }
}
