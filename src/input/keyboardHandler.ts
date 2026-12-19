import type { MoveId } from '../core/types';
import { type KeyCombo, KeymapStore } from './keymaps';

export interface KeyboardActions {
  onMove: (moveId: MoveId) => void;
  onUndo: () => void;
  onRedo: () => void;
  onScramble: () => void;
  onReset: () => void;
  isModalOpen: () => boolean;
}

const MODIFIER_ONLY_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'ControlLeft',
  'ControlRight',
  'MetaLeft',
  'MetaRight',
]);

export class KeyboardHandler {
  private keymap: KeymapStore;
  private actions: KeyboardActions;
  private captureCallback: ((combo: KeyCombo | null) => void) | null = null;
  private boundListener: (e: KeyboardEvent) => void;

  constructor(keymap: KeymapStore, actions: KeyboardActions) {
    this.keymap = keymap;
    this.actions = actions;
    this.boundListener = (e) => this.handleKeyDown(e);
    window.addEventListener('keydown', this.boundListener, { passive: false });
  }

  public startCapture(callback: (combo: KeyCombo | null) => void): void {
    this.captureCallback = callback;
  }

  public cancelCapture(): void {
    if (this.captureCallback) {
      const cb = this.captureCallback;
      this.captureCallback = null;
      cb(null);
    }
  }

  public isCapturing(): boolean {
    return this.captureCallback !== null;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    // 1. Key-rebinding capture mode takes top priority
    if (this.captureCallback) {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        const cb = this.captureCallback;
        this.captureCallback = null;
        cb(null);
        return;
      }
      if (MODIFIER_ONLY_CODES.has(e.code)) return;

      const cb = this.captureCallback;
      this.captureCallback = null;
      cb({
        code: e.code,
        shift: e.shiftKey,
        alt: e.altKey,
      });
      return;
    }

    // Ignore typing inside form inputs
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (this.actions.isModalOpen()) return;
    if (e.repeat) {
      // Prevent OS key-repeat flooding while still blocking browser scroll/menu defaults
      if (e.code.startsWith('Arrow') || e.code === 'Space' || e.altKey) {
        e.preventDefault();
      }
      return;
    }

    // 2. Global shortcuts (Ctrl/Cmd + Z / Y, Space = Scramble)
    const mod = e.ctrlKey || e.metaKey;
    if (mod) {
      if (e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        this.actions.onUndo();
        return;
      }
      if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) {
        e.preventDefault();
        this.actions.onRedo();
        return;
      }
      return;
    }

    if (e.code === 'Space' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      this.actions.onScramble();
      return;
    }

    if (e.code === 'Backspace' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      this.actions.onUndo();
      return;
    }

    // 3. Resolve Rubik move using layout-independent KeyboardEvent.code (IME-safe!)
    const moveId = this.keymap.resolve(e.code, e.shiftKey, e.altKey);
    if (moveId) {
      e.preventDefault();
      this.actions.onMove(moveId);
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundListener);
  }
}
