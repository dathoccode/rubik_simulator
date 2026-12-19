import { resolveDoubleMove } from '../core/moves';
import type { ActionId, MoveId } from '../core/types';
import { type KeyCombo, KeymapStore } from './keymaps';

export interface KeyboardActions {
  onMove: (moveId: MoveId) => void;
  onAction: (action: ActionId) => void;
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
        ctrl: e.ctrlKey || e.metaKey,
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
      if (e.code.startsWith('Arrow') || e.code === 'Space' || e.altKey) {
        e.preventDefault();
      }
      return;
    }

    const ctrl = e.ctrlKey || e.metaKey;
    const boundId = this.keymap.resolve(e.code, e.shiftKey, e.altKey, ctrl);
    if (!boundId) return;

    e.preventDefault();
    if (this.keymap.isMoveId(boundId)) {
      this.actions.onMove(boundId);
    } else if (this.keymap.isDoubleMoveId(boundId)) {
      const [m1, m2] = resolveDoubleMove(boundId);
      this.actions.onMove(m1);
      this.actions.onMove(m2);
    } else {
      this.actions.onAction(boundId as ActionId);
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundListener);
  }
}
