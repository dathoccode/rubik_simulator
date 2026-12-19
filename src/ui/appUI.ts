import { ALL_MOVE_IDS } from '../core/moves';
import { formatTimeMs, type SpeedcubeTimer } from '../core/timer';
import type {
  CameraMode,
  CubeVisualStyle,
  KeyPresetId,
  Locale,
  MoveId,
  SolveRecord,
  ThemeMode,
} from '../core/types';
import { getDict } from '../i18n/translations';
import { formatComboLabel, type KeyCombo, type KeymapStore } from '../input/keymaps';
import { ICONS } from './icons';

export type KeypadTab = 'faces' | 'wide' | 'sliceRot';
export type ModalKind = 'none' | 'settings' | 'guide' | 'history';

export interface AppSettings {
  theme: ThemeMode;
  locale: Locale;
  speedMs: number;
  cubeStyle: CubeVisualStyle;
  cameraMode: CameraMode;
  keyPreset: KeyPresetId;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  keypadVisible: boolean;
}

export interface UIHandlers {
  onMoveInput: (moveId: MoveId) => void;
  onScramble: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetCamera: () => void;
  onSettingsChange: (patch: Partial<AppSettings>) => void;
  onStartRebind: (moveId: MoveId, done: (combo: KeyCombo | null) => void) => void;
  onResetBindings: () => void;
  onClearHistory: () => void;
}

const TAB_MOVES: Record<KeypadTab, readonly MoveId[]> = {
  faces: ['R', 'U', 'F', 'L', 'D', 'B', "R'", "U'", "F'", "L'", "D'", "B'"],
  wide: ['r', 'u', 'f', 'l', 'd', 'b', "r'", "u'", "f'", "l'", "d'", "b'"],
  sliceRot: ['M', "M'", 'E', "E'", 'S', "S'", 'x', "x'", 'y', "y'", 'z', "z'"],
};

const QUICK_ROT_MOVES: readonly MoveId[] = ['y', "y'", 'x', "x'"];

export class AppUI {
  private root: HTMLElement;
  private settings: AppSettings;
  private keymap: KeymapStore;
  private timer: SpeedcubeTimer;
  private handlers: UIHandlers;

  private activeTab: KeypadTab = 'faces';
  private openModal: ModalKind = 'none';
  private listeningMoveId: MoveId | null = null;
  private toastTimeout: number | null = null;

  // Cached fast-path DOM elements for 60/120fps updates with zero innerHTML churn
  public readonly canvasHost: HTMLDivElement;
  private timerEl!: HTMLElement;
  private movesValEl!: HTMLElement;
  private tpsValEl!: HTMLElement;
  private pbValEl!: HTMLElement;
  private scrambleLineEl!: HTMLElement;
  private moveTickerEl!: HTMLElement;
  private cameraBadgeEl!: HTMLElement;
  private desktopHintEl!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private keypadToggleBtn!: HTMLButtonElement;
  private keypadDockEl!: HTMLElement;
  private keypadGridEl!: HTMLElement;
  private solvedToastEl!: HTMLElement;
  private modalBackdropEl!: HTMLElement;
  private modalCardEl!: HTMLElement;

  constructor(
    root: HTMLElement,
    settings: AppSettings,
    keymap: KeymapStore,
    timer: SpeedcubeTimer,
    handlers: UIHandlers,
  ) {
    this.root = root;
    this.settings = settings;
    this.keymap = keymap;
    this.timer = timer;
    this.handlers = handlers;

    this.canvasHost = document.createElement('div');
    this.canvasHost.className = 'canvas-host';

    this.buildShell();
    this.renderKeypadButtons();
    this.updateCameraBadge();
    this.updateDesktopHint();
    this.updateStatsDisplay(0, 0, 0);
  }

  public isModalOpen(): boolean {
    return this.openModal !== 'none';
  }

  public updateSettings(next: AppSettings): void {
    const localeChanged = this.settings.locale !== next.locale;
    const themeChanged = this.settings.theme !== next.theme;
    const presetChanged = this.settings.keyPreset !== next.keyPreset;
    this.settings = { ...next };

    document.documentElement.dataset.theme = this.settings.theme;
    document.documentElement.lang = this.settings.locale;

    if (localeChanged || themeChanged) {
      this.refreshStaticLabels();
    }
    if (presetChanged || localeChanged) {
      this.renderKeypadButtons();
      this.updateDesktopHint();
    }

    this.keypadDockEl.classList.toggle('is-hidden', !this.settings.keypadVisible);
    this.keypadToggleBtn.classList.toggle('is-active', this.settings.keypadVisible);
    this.desktopHintEl.style.display = this.settings.keypadVisible ? 'none' : '';
    this.updateCameraBadge();

    if (this.openModal !== 'none') {
      this.renderModalContent();
    }
  }

  public updateStatsDisplay(elapsedMs: number, turnCount: number, tps: number): void {
    const phase = this.timer.getPhase();
    this.timerEl.textContent = formatTimeMs(elapsedMs);
    this.timerEl.dataset.phase = phase;
    this.movesValEl.textContent = String(turnCount);
    this.tpsValEl.textContent = tps.toFixed(1);

    const best = this.timer.getBestRecord();
    this.pbValEl.textContent = best ? formatTimeMs(best.timeMs) : '--';
  }

  public updateScrambleBanner(): void {
    const dict = getDict(this.settings.locale);
    const scramble = this.timer.getCurrentScramble();
    const phase = this.timer.getPhase();

    if (scramble && (phase === 'ready' || phase === 'running' || phase === 'solved')) {
      this.scrambleLineEl.textContent = scramble;
      this.scrambleLineEl.classList.remove('is-hint');
    } else {
      this.scrambleLineEl.textContent = phase === 'ready' ? dict.readyHint : dict.idleHint;
      this.scrambleLineEl.classList.add('is-hint');
    }
  }

  public updateHistoryControls(history: readonly MoveId[], canUndo: boolean, canRedo: boolean): void {
    this.undoBtn.disabled = !canUndo;
    this.redoBtn.disabled = !canRedo;

    const recent = history.slice(-10);
    this.moveTickerEl.textContent = '';
    for (const move of recent) {
      const span = document.createElement('span');
      span.className = 'ticker-pill';
      span.textContent = move;
      this.moveTickerEl.appendChild(span);
    }
  }

  public showSolvedToast(record: SolveRecord, isNewPB: boolean): void {
    const dict = getDict(this.settings.locale);
    this.solvedToastEl.innerHTML = `
      <div>
        <div class="solved-toast-title">
          <span>${dict.solvedTitle}</span>
          ${isNewPB ? `<span class="pb-pill">${dict.newPbBadge}</span>` : ''}
        </div>
        <div class="solved-toast-meta">${formatTimeMs(record.timeMs)} • ${record.moves} ${dict.movesLabel.toLowerCase()} • ${record.tps.toFixed(1)} TPS</div>
      </div>
      <button type="button" class="btn btn-primary" data-action="toast-scramble">${dict.nextScramble}</button>
    `;
    const btn = this.solvedToastEl.querySelector<HTMLButtonElement>('[data-action="toast-scramble"]');
    btn?.addEventListener('click', () => {
      this.hideSolvedToast();
      this.handlers.onScramble();
    });

    this.solvedToastEl.classList.add('is-visible');
    if (this.toastTimeout !== null) window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => this.hideSolvedToast(), 7000);
  }

  public hideSolvedToast(): void {
    this.solvedToastEl.classList.remove('is-visible');
    if (this.toastTimeout !== null) {
      window.clearTimeout(this.toastTimeout);
      this.toastTimeout = null;
    }
  }

  /** Flashes the corresponding virtual button briefly when triggered via keyboard. */
  public flashMoveButton(moveId: MoveId): void {
    const btn = this.keypadDockEl.querySelector<HTMLElement>(`[data-move="${CSS.escape(moveId)}"]`);
    if (!btn) return;
    btn.classList.add('is-pressed');
    window.setTimeout(() => btn.classList.remove('is-pressed'), 95);
  }

  private buildShell(): void {
    this.root.innerHTML = '';

    // 1. Topbar
    const topbar = document.createElement('header');
    topbar.className = 'topbar';
    topbar.innerHTML = `
      <div class="topbar-left">
        <div class="brand">
          <span class="brand-icon">${ICONS.cube}</span>
          <span class="brand-text" data-i18n="appName"></span>
        </div>
      </div>
      <div class="topbar-center">
        <button type="button" class="btn btn-primary" data-action="scramble">
          ${ICONS.shuffle}<span data-i18n="scramble"></span>
        </button>
        <button type="button" class="btn" data-action="reset">
          ${ICONS.reset}<span class="btn-label-desktop" data-i18n="reset"></span>
        </button>
        <button type="button" class="btn btn-icon" data-action="undo" title="Undo">${ICONS.undo}</button>
        <button type="button" class="btn btn-icon" data-action="redo" title="Redo">${ICONS.redo}</button>
      </div>
      <div class="topbar-right">
        <button type="button" class="btn btn-icon" data-action="toggle-keypad" title="Keypad">${ICONS.keypad}</button>
        <button type="button" class="btn btn-icon" data-action="open-history" title="History">${ICONS.trophy}</button>
        <button type="button" class="btn btn-icon" data-action="open-guide" title="Guide">${ICONS.help}</button>
        <button type="button" class="btn btn-icon" data-action="open-settings" title="Settings">${ICONS.settings}</button>
        <button type="button" class="btn btn-icon" data-action="toggle-theme" title="Theme"></button>
        <button type="button" class="btn lang-pill" data-action="toggle-lang">VI</button>
      </div>
    `;
    this.root.appendChild(topbar);

    // 2. HUD Strip
    const hud = document.createElement('section');
    hud.className = 'hud-bar';
    hud.innerHTML = `
      <div class="hud-stats">
        <span class="timer-value" data-ref="timer" data-phase="idle">0.00</span>
        <span class="stat-chip"><span data-i18n="movesLabel"></span><strong data-ref="moves">0</strong></span>
        <span class="stat-chip"><span data-i18n="tpsLabel"></span><strong data-ref="tps">0.0</strong></span>
        <span class="stat-chip"><span data-i18n="pbLabel"></span><strong data-ref="pb">--</strong></span>
      </div>
      <div class="scramble-line is-hint" data-ref="scramble-line"></div>
    `;
    this.root.appendChild(hud);

    // 3. 3D Stage
    const stage = document.createElement('main');
    stage.className = 'stage-wrap';
    stage.appendChild(this.canvasHost);

    this.solvedToastEl = document.createElement('div');
    this.solvedToastEl.className = 'solved-toast';
    stage.appendChild(this.solvedToastEl);

    this.moveTickerEl = document.createElement('div');
    this.moveTickerEl.className = 'move-ticker';
    stage.appendChild(this.moveTickerEl);

    this.desktopHintEl = document.createElement('div');
    this.desktopHintEl.className = 'desktop-hint-bar';
    stage.appendChild(this.desktopHintEl);

    this.cameraBadgeEl = document.createElement('div');
    this.cameraBadgeEl.className = 'camera-badge';
    stage.appendChild(this.cameraBadgeEl);

    this.root.appendChild(stage);

    // 4. Virtual Keypad Dock
    this.keypadDockEl = document.createElement('section');
    this.keypadDockEl.className = 'keypad-dock';
    this.keypadDockEl.innerHTML = `
      <div class="keypad-tabs">
        <div class="tab-group" role="tablist">
          <button type="button" class="tab-btn is-active" data-tab="faces" data-i18n="tabFaces"></button>
          <button type="button" class="tab-btn" data-tab="wide" data-i18n="tabWide"></button>
          <button type="button" class="tab-btn" data-tab="sliceRot" data-i18n="tabSliceRot"></button>
        </div>
        <div class="quick-rot-strip" data-ref="quick-rot"></div>
      </div>
      <div class="keypad-grid" data-ref="keypad-grid"></div>
    `;
    this.root.appendChild(this.keypadDockEl);

    // 5. Modal Backdrop
    this.modalBackdropEl = document.createElement('div');
    this.modalBackdropEl.className = 'modal-backdrop';
    this.modalCardEl = document.createElement('div');
    this.modalCardEl.className = 'modal-card';
    this.modalBackdropEl.appendChild(this.modalCardEl);
    this.root.appendChild(this.modalBackdropEl);

    // Cache DOM refs
    this.timerEl = hud.querySelector('[data-ref="timer"]')!;
    this.movesValEl = hud.querySelector('[data-ref="moves"]')!;
    this.tpsValEl = hud.querySelector('[data-ref="tps"]')!;
    this.pbValEl = hud.querySelector('[data-ref="pb"]')!;
    this.scrambleLineEl = hud.querySelector('[data-ref="scramble-line"]')!;
    this.undoBtn = topbar.querySelector('[data-action="undo"]')!;
    this.redoBtn = topbar.querySelector('[data-action="redo"]')!;
    this.keypadToggleBtn = topbar.querySelector('[data-action="toggle-keypad"]')!;
    this.keypadGridEl = this.keypadDockEl.querySelector('[data-ref="keypad-grid"]')!;

    // Populate quick rotation mini buttons (y, y', x, x') always accessible in tab bar
    const quickRotHost = this.keypadDockEl.querySelector('[data-ref="quick-rot"]')!;
    for (const moveId of QUICK_ROT_MOVES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mini-move-btn';
      btn.dataset.move = moveId;
      btn.textContent = moveId;
      this.attachInstantMovePointer(btn, moveId);
      quickRotHost.appendChild(btn);
    }

    // Bind topbar events
    topbar.querySelector('[data-action="scramble"]')?.addEventListener('click', () => {
      this.hideSolvedToast();
      this.handlers.onScramble();
    });
    topbar.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      this.hideSolvedToast();
      this.handlers.onReset();
    });
    this.undoBtn.addEventListener('click', () => this.handlers.onUndo());
    this.redoBtn.addEventListener('click', () => this.handlers.onRedo());
    this.keypadToggleBtn.addEventListener('click', () => {
      this.handlers.onSettingsChange({ keypadVisible: !this.settings.keypadVisible });
    });
    topbar.querySelector('[data-action="open-history"]')?.addEventListener('click', () => {
      this.openModalKind('history');
    });
    topbar.querySelector('[data-action="open-guide"]')?.addEventListener('click', () => {
      this.openModalKind('guide');
    });
    topbar.querySelector('[data-action="open-settings"]')?.addEventListener('click', () => {
      this.openModalKind('settings');
    });
    topbar.querySelector('[data-action="toggle-theme"]')?.addEventListener('click', () => {
      this.handlers.onSettingsChange({ theme: this.settings.theme === 'dark' ? 'light' : 'dark' });
    });
    topbar.querySelector('[data-action="toggle-lang"]')?.addEventListener('click', () => {
      this.handlers.onSettingsChange({ locale: this.settings.locale === 'vi' ? 'en' : 'vi' });
    });

    // Keypad tab switching
    this.keypadDockEl.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const tab = btn.dataset.tab as KeypadTab;
        if (tab === this.activeTab) return;
        this.activeTab = tab;
        this.keypadDockEl.querySelectorAll('.tab-btn').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
        });
        this.renderKeypadButtons();
      });
    });

    // Close modal on backdrop click or Esc
    this.modalBackdropEl.addEventListener('click', (e) => {
      if (e.target === this.modalBackdropEl) this.closeModal();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.openModal !== 'none' && !this.listeningMoveId) {
        this.closeModal();
      }
    });

    this.refreshStaticLabels();
    this.keypadDockEl.classList.toggle('is-hidden', !this.settings.keypadVisible);
    this.keypadToggleBtn.classList.toggle('is-active', this.settings.keypadVisible);
    this.desktopHintEl.style.display = this.settings.keypadVisible ? 'none' : '';
  }

  /**
   * Binds instant zero-delay pointerdown trigger for virtual buttons.
   * Supports rapid multi-touch thumb presses with zero 300ms click delay.
   */
  private attachInstantMovePointer(btn: HTMLElement, moveId: MoveId): void {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.classList.add('is-pressed');
      this.handlers.onMoveInput(moveId);
    });

    const release = () => btn.classList.remove('is-pressed');
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('pointerleave', release);

    // Prevent Enter/Space double-trigger if button somehow receives focus
    btn.addEventListener('click', (e) => e.preventDefault());
  }

  private renderKeypadButtons(): void {
    const moves = TAB_MOVES[this.activeTab];
    this.keypadGridEl.innerHTML = '';

    for (const moveId of moves) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'move-btn';
      btn.dataset.move = moveId;
      btn.dataset.face = moveId[0].toUpperCase() === moveId[0] ? moveId[0] : moveId[0].toUpperCase();
      if (moveId[0] === 'x' || moveId[0] === 'y' || moveId[0] === 'z') {
        btn.dataset.face = moveId[0];
      }

      const keyHint = formatComboLabel(this.keymap.getPrimaryCombo(moveId));
      btn.innerHTML = `<span>${moveId}</span><span class="move-sub">${keyHint}</span>`;

      this.attachInstantMovePointer(btn, moveId);
      this.keypadGridEl.appendChild(btn);
    }
  }

  private refreshStaticLabels(): void {
    const dict = getDict(this.settings.locale);
    this.root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n as keyof typeof dict;
      if (key in dict) el.textContent = dict[key];
    });

    const themeBtn = this.root.querySelector<HTMLButtonElement>('[data-action="toggle-theme"]');
    if (themeBtn) {
      themeBtn.innerHTML = this.settings.theme === 'dark' ? ICONS.sun : ICONS.moon;
      themeBtn.title = dict.themeToggle;
    }

    const langBtn = this.root.querySelector<HTMLButtonElement>('[data-action="toggle-lang"]');
    if (langBtn) {
      langBtn.textContent = this.settings.locale.toUpperCase();
    }

    this.undoBtn.title = `${dict.undo} (Ctrl+Z)`;
    this.redoBtn.title = `${dict.redo} (Ctrl+Y)`;
    this.keypadToggleBtn.title = dict.keypadToggle;
    this.updateScrambleBanner();
    this.updateCameraBadge();
  }

  private updateCameraBadge(): void {
    const dict = getDict(this.settings.locale);
    if (this.settings.cameraMode === 'orbit') {
      this.cameraBadgeEl.innerHTML = `
        <span>${dict.orbitHint}</span>
        <button type="button" class="camera-reset-btn" data-action="reset-cam">${ICONS.camera} ${dict.resetCamera}</button>
      `;
      this.cameraBadgeEl
        .querySelector('[data-action="reset-cam"]')
        ?.addEventListener('click', () => this.handlers.onResetCamera());
    } else {
      this.cameraBadgeEl.textContent = dict.peekHint;
    }
  }

  private updateDesktopHint(): void {
    if (this.settings.keyPreset === 'cstimer') {
      this.desktopHintEl.innerHTML = `
        <span><kbd>I</kbd>/<kbd>K</kbd> R/R'</span>
        <span><kbd>J</kbd>/<kbd>F</kbd> U/U'</span>
        <span><kbd>H</kbd>/<kbd>G</kbd> F/F'</span>
        <span><kbd>D</kbd>/<kbd>E</kbd> L/L'</span>
        <span><kbd>Space</kbd> Scramble</span>
      `;
    } else {
      this.desktopHintEl.innerHTML = `
        <span><kbd>R</kbd><kbd>L</kbd><kbd>U</kbd><kbd>D</kbd><kbd>F</kbd><kbd>B</kbd></span>
        <span><kbd>Shift</kbd> = '</span>
        <span><kbd>Alt</kbd> = Wide</span>
        <span><kbd>M</kbd><kbd>E</kbd><kbd>S</kbd></span>
        <span><kbd>↑↓←→</kbd> x/y</span>
        <span><kbd>Space</kbd> Scramble</span>
      `;
    }
  }

  private openModalKind(kind: ModalKind): void {
    this.openModal = kind;
    this.listeningMoveId = null;
    this.renderModalContent();
    this.modalBackdropEl.classList.add('is-open');
  }

  public closeModal(): void {
    this.openModal = 'none';
    this.listeningMoveId = null;
    this.modalBackdropEl.classList.remove('is-open');
  }

  private renderModalContent(): void {
    if (this.openModal === 'settings') this.renderSettingsModal();
    else if (this.openModal === 'guide') this.renderGuideModal();
    else if (this.openModal === 'history') this.renderHistoryModal();
  }

  private renderSettingsModal(): void {
    const dict = getDict(this.settings.locale);
    const speedText =
      this.settings.speedMs === 0 ? dict.speedInstant : `${this.settings.speedMs}ms`;

    this.modalCardEl.innerHTML = `
      <div class="modal-header">
        <h2>${dict.settingsTitle}</h2>
        <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <div class="setting-group">
          <div class="setting-row">
            <span class="setting-label">${dict.speedLabel}</span>
            <strong style="font-family:var(--font-mono);color:var(--accent)" data-ref="speed-readout">${speedText}</strong>
          </div>
          <input type="range" class="range-input" min="0" max="220" step="10" value="${this.settings.speedMs}" data-ref="speed-slider" />
          <div class="setting-row setting-desc">
            <span>${dict.speedInstant}</span>
            <span>${dict.speedFast} (~80ms)</span>
            <span>${dict.speedSmooth}</span>
          </div>
        </div>

        <div class="setting-group">
          <span class="setting-label">${dict.cubeStyleLabel}</span>
          <div class="seg-control">
            <button type="button" class="seg-btn ${this.settings.cubeStyle === 'stickered' ? 'is-active' : ''}" data-style="stickered">${dict.styleStickered}</button>
            <button type="button" class="seg-btn ${this.settings.cubeStyle === 'stickerless' ? 'is-active' : ''}" data-style="stickerless">${dict.styleStickerless}</button>
          </div>
        </div>

        <div class="setting-group">
          <span class="setting-label">${dict.cameraModeLabel}</span>
          <div class="seg-control">
            <button type="button" class="seg-btn ${this.settings.cameraMode === 'peek' ? 'is-active' : ''}" data-cam="peek">${dict.cameraPeek}</button>
            <button type="button" class="seg-btn ${this.settings.cameraMode === 'orbit' ? 'is-active' : ''}" data-cam="orbit">${dict.cameraOrbit}</button>
          </div>
        </div>

        <div class="setting-group">
          <span class="setting-label">${dict.keyPresetLabel}</span>
          <div class="seg-control">
            <button type="button" class="seg-btn ${this.settings.keyPreset === 'notation' ? 'is-active' : ''}" data-preset="notation">${dict.presetNotation}</button>
            <button type="button" class="seg-btn ${this.settings.keyPreset === 'cstimer' ? 'is-active' : ''}" data-preset="cstimer">${dict.presetCstimer}</button>
          </div>
          <div class="setting-desc">${this.settings.keyPreset === 'notation' ? dict.presetNotationDesc : dict.presetCstimerDesc}</div>
        </div>

        <div class="setting-row">
          <span class="setting-label">${dict.audioLabel}</span>
          <button type="button" class="toggle-switch" role="switch" aria-checked="${this.settings.soundEnabled}" data-toggle="sound"></button>
        </div>

        <div class="setting-row">
          <span class="setting-label">${dict.hapticsLabel}</span>
          <button type="button" class="toggle-switch" role="switch" aria-checked="${this.settings.hapticsEnabled}" data-toggle="haptics"></button>
        </div>

        <div class="setting-group">
          <div class="setting-row">
            <span class="setting-label">${dict.rebindTitle}</span>
            <button type="button" class="btn" style="height:28px;font-size:12px" data-action="reset-bindings">${dict.resetBindings}</button>
          </div>
          <div class="setting-desc">${dict.rebindHint}</div>
          <div class="rebind-grid" data-ref="rebind-grid"></div>
        </div>
      </div>
    `;

    this.modalCardEl
      .querySelector('[data-action="close-modal"]')
      ?.addEventListener('click', () => this.closeModal());

    const slider = this.modalCardEl.querySelector<HTMLInputElement>('[data-ref="speed-slider"]');
    const readout = this.modalCardEl.querySelector<HTMLElement>('[data-ref="speed-readout"]');
    slider?.addEventListener('input', () => {
      const val = Number(slider.value);
      if (readout) readout.textContent = val === 0 ? dict.speedInstant : `${val}ms`;
      this.handlers.onSettingsChange({ speedMs: val });
    });

    this.modalCardEl.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSettingsChange({ cubeStyle: btn.dataset.style as CubeVisualStyle });
      });
    });

    this.modalCardEl.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSettingsChange({ cameraMode: btn.dataset.cam as CameraMode });
      });
    });

    this.modalCardEl.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSettingsChange({ keyPreset: btn.dataset.preset as KeyPresetId });
      });
    });

    this.modalCardEl.querySelector('[data-toggle="sound"]')?.addEventListener('click', () => {
      this.handlers.onSettingsChange({ soundEnabled: !this.settings.soundEnabled });
    });
    this.modalCardEl.querySelector('[data-toggle="haptics"]')?.addEventListener('click', () => {
      this.handlers.onSettingsChange({ hapticsEnabled: !this.settings.hapticsEnabled });
    });
    this.modalCardEl.querySelector('[data-action="reset-bindings"]')?.addEventListener('click', () => {
      this.handlers.onResetBindings();
      this.renderKeypadButtons();
      this.renderSettingsModal();
    });

    // Populate rebindable moves
    const rebindGrid = this.modalCardEl.querySelector('[data-ref="rebind-grid"]')!;
    for (const moveId of ALL_MOVE_IDS) {
      const row = document.createElement('div');
      row.className = 'rebind-item';
      const isListening = this.listeningMoveId === moveId;
      const comboLabel = isListening
        ? dict.rebindListening
        : formatComboLabel(this.keymap.getPrimaryCombo(moveId));
      row.innerHTML = `
        <span class="rebind-move">${moveId}</span>
        <button type="button" class="rebind-key-btn ${isListening ? 'is-listening' : ''}">${comboLabel}</button>
      `;
      row.querySelector('button')?.addEventListener('click', () => {
        this.listeningMoveId = moveId;
        this.renderSettingsModal();
        this.handlers.onStartRebind(moveId, () => {
          this.listeningMoveId = null;
          this.renderKeypadButtons();
          if (this.openModal === 'settings') this.renderSettingsModal();
        });
      });
      rebindGrid.appendChild(row);
    }
  }

  private renderGuideModal(): void {
    const dict = getDict(this.settings.locale);
    const keyChips = ALL_MOVE_IDS.map((moveId) => {
      const label = formatComboLabel(this.keymap.getPrimaryCombo(moveId));
      return `<div class="keymap-chip"><span>${moveId}</span><kbd>${label}</kbd></div>`;
    }).join('');

    this.modalCardEl.innerHTML = `
      <div class="modal-header">
        <h2>${dict.guideTitle}</h2>
        <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <div class="setting-group">
          <span class="setting-label">${dict.guideNotationTitle}</span>
          <ul class="guide-list">
            <li>${dict.guideNotationFaces}</li>
            <li>${dict.guideNotationPrime}</li>
            <li>${dict.guideNotationSlice}</li>
            <li>${dict.guideNotationWide}</li>
            <li>${dict.guideNotationCube}</li>
          </ul>
        </div>
        <div class="setting-group">
          <span class="setting-label">${dict.guideShortcutsTitle}</span>
          <ul class="guide-list">
            <li>${dict.guideShortcutSpace}</li>
            <li>${dict.guideShortcutUndo}</li>
            <li>${dict.guideShortcutDrag}</li>
          </ul>
        </div>
        <div class="setting-group">
          <span class="setting-label">${dict.guideCurrentMap} (${this.settings.keyPreset === 'notation' ? dict.presetNotation : dict.presetCstimer})</span>
          <div class="keymap-summary-grid">${keyChips}</div>
        </div>
      </div>
    `;

    this.modalCardEl
      .querySelector('[data-action="close-modal"]')
      ?.addEventListener('click', () => this.closeModal());
  }

  private renderHistoryModal(): void {
    const dict = getDict(this.settings.locale);
    const records = this.timer.getRecords();
    const best = this.timer.getBestRecord();
    const ao5 = this.timer.getAo5();

    const listHtml =
      records.length === 0
        ? `<div class="setting-desc" style="text-align:center;padding:18px 8px">${dict.historyEmpty}</div>`
        : records
            .map(
              (r, idx) => `
          <div class="history-row">
            <div>
              <span class="history-time">#${records.length - idx} • ${formatTimeMs(r.timeMs)}</span>
              <div class="history-meta">${r.scramble}</div>
            </div>
            <div class="history-meta" style="text-align:right;white-space:nowrap">
              <div>${r.moves} ${dict.movesLabel.toLowerCase()}</div>
              <div>${r.tps.toFixed(1)} TPS</div>
            </div>
          </div>
        `,
            )
            .join('');

    this.modalCardEl.innerHTML = `
      <div class="modal-header">
        <h2>${dict.historyTitle}</h2>
        <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <div class="history-summary">
          <div class="history-stat-box"><span>${dict.pbLabel}</span><strong>${best ? formatTimeMs(best.timeMs) : '--'}</strong></div>
          <div class="history-stat-box"><span>${dict.ao5Label}</span><strong>${ao5 !== null ? formatTimeMs(ao5) : '--'}</strong></div>
          <div class="history-stat-box"><span>${dict.historySolves}</span><strong>${records.length}</strong></div>
        </div>
        ${
          records.length > 0
            ? `<div style="display:flex;justify-content:flex-end">
                <button type="button" class="btn" style="height:30px;font-size:12px" data-action="clear-history">${dict.historyClear}</button>
              </div>`
            : ''
        }
        <div class="history-list">${listHtml}</div>
      </div>
    `;

    this.modalCardEl
      .querySelector('[data-action="close-modal"]')
      ?.addEventListener('click', () => this.closeModal());
    this.modalCardEl.querySelector('[data-action="clear-history"]')?.addEventListener('click', () => {
      this.handlers.onClearHistory();
      this.renderHistoryModal();
    });
  }
}
