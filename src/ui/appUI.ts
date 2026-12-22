import type { CloudService } from '../cloud/cloudService';
import type { MatchSessionState, MatchmakingManager } from '../cloud/matchmaking';
import type { CheckpointStore, CubeCheckpoint } from '../core/checkpoints';
import { analyzeCfopState } from '../core/cfopAnalyzer';
import type { CubeState } from '../core/cubeState';
import type { LiveHintResult } from '../core/liveHint';
import { getRankTier } from '../core/rank';
import { formatCooldownMs, type SmashPenaltySnapshot } from '../core/smashPenalty';
import { formatTimeMs, type SpeedcubeTimer } from '../core/timer';
import type {
  BindableId,
  CustomAppearance,
  FaceColor,
  MoveId,
  SavedScrambleSlot,
  SolveRecord,
  UserProfile,
  ViewBasis,
} from '../core/types';
import { getDict } from '../i18n/translations';
import { formatComboLabel, type KeyCombo, type KeymapStore } from '../input/keymaps';
import { renderMiniCube2D } from '../render/miniCube2D';
import { BEGINNER_STEPS } from '../tutorial/beginnerGuide';
import {
  CFOP_ALGORITHMS,
  type CfopAlgorithm,
  type CfopCategory,
} from '../tutorial/cfopAlgorithms';
import type { TutorialSessionSnapshot } from '../tutorial/practiceSession';
import { buildTopLayerSvg } from './cfopModal';
import { ICONS } from './icons';
import { renderModalByKind, type AppSettings, type ModalKind } from './modals';
import { RealTimerOverlay } from './realTimerOverlay';

const PINNED_CFOP_STORAGE_KEY = 'cubezero.pinned_cfop.v1';

export type KeypadTab = 'faces' | 'wide' | 'sliceRot';

export interface UIHandlers {
  onMoveInput: (moveId: MoveId) => void;
  onScramble: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSmashTrigger: () => void;
  onAutoReassemble: () => void;
  onToggleLiveHint: () => void;
  onLiveHintStep: () => void;
  onLiveHintRunSubstep: () => void;
  onLiveHintRefresh: () => void;
  onLiveHintClose: () => void;
  onResetCamera: () => void;
  onSettingsChange: (patch: Partial<AppSettings>) => void;
  onAppearanceChange: (patch: Partial<CustomAppearance>) => void;
  onResetAppearance: () => void;
  onExplodeChange: (factor: number) => void;
  onStartRebind: (id: BindableId, done: (combo: KeyCombo | null) => void) => void;
  onClearBinding: (id: BindableId) => void;
  onResetBindings: () => void;
  onImportScramble: (notation: string, animated: boolean) => void;
  onResumeSavedSlot: (slot: SavedScrambleSlot) => void;
  onStartTutorialStep: (stepIndex: number) => void;
  onPracticeCfopAlgorithm: (alg: CfopAlgorithm, autoRun?: boolean) => void;
  onRunCfopAlgorithm: (alg: CfopAlgorithm) => void;
  onTutorialDemoStep: () => void;
  onTutorialAutoPlay: () => void;
  onTutorialResetCase: () => void;
  onTutorialExit: () => void;
  onClearHistory: () => void;
  getMoveHistory: () => readonly MoveId[];
  getCurrentCubeState: () => CubeState;
  onApplyImportedCubeState: (state: CubeState, openLiveHint: boolean) => void;
  onCreateCheckpoint: (name: string) => CubeCheckpoint | null;
  onRestoreCheckpoint: (cp: CubeCheckpoint) => void;
  onRealTimerBeep?: (kind: 'ready' | 'stop') => void;
}

export type TutorialDockState = TutorialSessionSnapshot;

export interface LiveHintDockState {
  active: boolean;
  hint: LiveHintResult | null;
  cursor: number;
  autoRunning: boolean;
}

const TAB_MOVES: Record<KeypadTab, readonly MoveId[]> = {
  faces: ['R', 'U', 'F', 'L', 'D', 'B', "R'", "U'", "F'", "L'", "D'", "B'"],
  wide: ['r', 'u', 'f', 'l', 'd', 'b', "r'", "u'", "f'", "l'", "d'", "b'"],
  sliceRot: ['M', "M'", 'E', "E'", 'S', "S'", 'z', "z'", 'r', "r'", 'u', "u'"],
};

const STAGE_DIRECTION_ARROWS: readonly {
  move: MoveId;
  cls: string;
  symbol: string;
  titleVi: string;
  titleEn: string;
}[] = [
  { move: 'x', cls: 'stage-nav-up', symbol: '▲', titleVi: 'Xoay khối lên (x / ↑)', titleEn: 'Rotate cube up (x / ↑)' },
  { move: "x'", cls: 'stage-nav-down', symbol: '▼', titleVi: "Xoay khối xuống (x' / ↓)", titleEn: "Rotate cube down (x' / ↓)" },
  { move: 'y', cls: 'stage-nav-left', symbol: '◀', titleVi: 'Xoay khối sang trái (y / ←)', titleEn: 'Rotate cube left (y / ←)' },
  { move: "y'", cls: 'stage-nav-right', symbol: '▶', titleVi: "Xoay khối sang phải (y' / →)", titleEn: "Rotate cube right (y' / →)" },
];

function basisAxisColor(vec: readonly [number, number, number], colors: Record<FaceColor, string>): string {
  if (vec[1] === 1) return colors.W;
  if (vec[1] === -1) return colors.Y;
  if (vec[2] === 1) return colors.G;
  if (vec[2] === -1) return colors.B;
  if (vec[0] === 1) return colors.R;
  return colors.O;
}

export class AppUI {
  private root: HTMLElement;
  private settings: AppSettings;
  private appearance: CustomAppearance;
  private explodeFactor = 0;
  private keymap: KeymapStore;
  private timer: SpeedcubeTimer;
  private cloud: CloudService;
  private matchmaking: MatchmakingManager;
  private checkpoints: CheckpointStore;
  private handlers: UIHandlers;

  private activeTab: KeypadTab = 'faces';
  private openModal: ModalKind = 'none';
  private modalCleanup: (() => void) | null = null;
  private listeningBindId: BindableId | null = null;
  private keybindTab: 'moves' | 'doubles' | 'actions' = 'moves';
  private cfopCategory: CfopCategory = 'pll';
  private cfopSearch = '';
  private pinnedAlgId: string | null = null;
  private pinnedAlgCollapsed = false;
  private activeCheckpointId: string | null = null;
  private toastTimeout: number | null = null;
  private currentBasis: ViewBasis = { R: [1, 0, 0], U: [0, 1, 0], F: [0, 0, 1] };

  public readonly canvasHost: HTMLDivElement;
  private bgLayerEl!: HTMLElement;
  private bgDimEl!: HTMLElement;
  private timerEl!: HTMLElement;
  private tpsValEl!: HTMLElement;
  private pbValEl!: HTMLElement;
  private scrambleLineEl!: HTMLElement;
  private moveTickerEl!: HTMLElement;
  private cameraBadgeEl!: HTMLElement;
  private desktopHintEl!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private smashBtn!: HTMLButtonElement;
  private hintBtn!: HTMLButtonElement;
  private rankBadgeEl!: HTMLElement;
  private keypadDockEl!: HTMLElement;
  private keypadGridEl!: HTMLElement;
  private smashOverlayEl!: HTMLElement;
  private solvedToastEl!: HTMLElement;
  private matchHudEl!: HTMLElement;
  private tutorialDockEl!: HTMLElement;
  private pinnedAlgCardEl!: HTMLElement;
  private checkpointQuickPillEl!: HTMLElement;
  private modalBackdropEl!: HTMLElement;
  private modalCardEl!: HTMLElement;
  private realTimerOverlay!: RealTimerOverlay;

  constructor(
    root: HTMLElement,
    settings: AppSettings,
    appearance: CustomAppearance,
    keymap: KeymapStore,
    timer: SpeedcubeTimer,
    cloud: CloudService,
    matchmaking: MatchmakingManager,
    checkpoints: CheckpointStore,
    handlers: UIHandlers,
  ) {
    this.root = root;
    this.settings = settings;
    this.appearance = appearance;
    this.keymap = keymap;
    this.timer = timer;
    this.cloud = cloud;
    this.matchmaking = matchmaking;
    this.checkpoints = checkpoints;
    this.handlers = handlers;

    this.canvasHost = document.createElement('div');
    this.canvasHost.className = 'canvas-host';
    this.pinnedAlgId = this.loadPinnedAlgId();

    this.buildShell();
    this.applyBackgroundAppearance(appearance);
    this.renderKeypadButtons();
    this.renderPinnedAlgCard();
    this.renderCheckpointQuickPill();
    this.updateCameraBadge();
    this.updateDesktopHint();
    this.updateProfileBadge(cloud.getProfile());
    this.updateStatsDisplay(0, 0, 0);
  }

  private loadPinnedAlgId(): string | null {
    try {
      const id = localStorage.getItem(PINNED_CFOP_STORAGE_KEY);
      if (id && CFOP_ALGORITHMS.some((a) => a.id === id)) return id;
    } catch {
      // ignore
    }
    return null;
  }

  private setPinnedAlgId(id: string | null): void {
    this.pinnedAlgId = id;
    this.pinnedAlgCollapsed = false;
    try {
      if (id) localStorage.setItem(PINNED_CFOP_STORAGE_KEY, id);
      else localStorage.removeItem(PINNED_CFOP_STORAGE_KEY);
    } catch {
      // ignore
    }
    this.renderPinnedAlgCard();
  }

  private renderPinnedAlgCard(): void {
    const alg = this.pinnedAlgId ? CFOP_ALGORITHMS.find((a) => a.id === this.pinnedAlgId) : null;
    if (!alg) {
      this.pinnedAlgCardEl.classList.remove('is-visible', 'is-collapsed');
      this.pinnedAlgCardEl.innerHTML = '';
      this.pinnedAlgCardEl.onclick = null;
      return;
    }

    const isVi = this.settings.locale === 'vi';

    if (this.pinnedAlgCollapsed) {
      this.pinnedAlgCardEl.classList.add('is-visible', 'is-collapsed');
      this.pinnedAlgCardEl.innerHTML = `
        <span class="pinned-alg-title">📌 ${alg.name}</span>
        <button type="button" class="btn btn-icon" style="height:20px;width:20px;font-size:11px;border-radius:999px" data-pin-act="toggle-collapse" title="${isVi ? 'Hiện công thức đang ghim' : 'Expand pinned formula'}">▾</button>
      `;
      this.pinnedAlgCardEl.onclick = () => {
        this.pinnedAlgCollapsed = false;
        this.renderPinnedAlgCard();
      };
      return;
    }

    this.pinnedAlgCardEl.onclick = null;
    this.pinnedAlgCardEl.classList.remove('is-collapsed');
    const svg = buildTopLayerSvg(alg);
    this.pinnedAlgCardEl.innerHTML = `
      ${svg ? `<div class="pinned-alg-diagram">${svg}</div>` : ''}
      <div class="pinned-alg-body">
        <div class="pinned-alg-head">
          <span class="pinned-alg-title">📌 ${alg.name}</span>
          <div class="pinned-alg-actions">
            <button type="button" class="btn btn-icon" style="height:24px;width:24px;font-size:11px" data-pin-act="practice" title="${isVi ? 'Thực hành 3D' : 'Practice 3D'}">▶</button>
            <button type="button" class="btn btn-icon" style="height:24px;width:24px;font-size:11px" data-pin-act="run" title="${isVi ? 'Chạy thử' : 'Run'}">⚡</button>
            <button type="button" class="btn btn-icon" style="height:24px;width:24px;font-size:11px" data-pin-act="list" title="${isVi ? 'Đổi công thức' : 'CFOP Sheet'}">📐</button>
            <button type="button" class="btn btn-icon" style="height:24px;width:24px;font-size:12px" data-pin-act="toggle-collapse" title="${isVi ? 'Tạm ẩn (thu gọn)' : 'Minimize'}">▴</button>
            <button type="button" class="btn btn-icon" style="height:24px;width:24px" data-pin-act="unpin" title="${isVi ? 'Bỏ ghim' : 'Unpin'}">${ICONS.close}</button>
          </div>
        </div>
        <div class="pinned-alg-formula">${alg.algorithm}</div>
      </div>
    `;

    this.pinnedAlgCardEl.classList.add('is-visible');
    this.pinnedAlgCardEl
      .querySelector('[data-pin-act="practice"]')
      ?.addEventListener('click', () => this.handlers.onPracticeCfopAlgorithm(alg, false));
    this.pinnedAlgCardEl
      .querySelector('[data-pin-act="run"]')
      ?.addEventListener('click', () => this.handlers.onPracticeCfopAlgorithm(alg, true));
    this.pinnedAlgCardEl
      .querySelector('[data-pin-act="list"]')
      ?.addEventListener('click', () => this.openModalKind('cfop'));
    this.pinnedAlgCardEl
      .querySelector('[data-pin-act="toggle-collapse"]')
      ?.addEventListener('click', () => {
        this.pinnedAlgCollapsed = true;
        this.renderPinnedAlgCard();
      });
    this.pinnedAlgCardEl
      .querySelector('[data-pin-act="unpin"]')
      ?.addEventListener('click', () => this.setPinnedAlgId(null));
  }

  private setActiveCheckpointId(id: string | null): void {
    this.activeCheckpointId = id;
    this.renderCheckpointQuickPill();
  }

  private renderCheckpointQuickPill(): void {
    const cp = this.activeCheckpointId ? this.checkpoints.getById(this.activeCheckpointId) : null;
    if (!cp) {
      this.activeCheckpointId = null;
      this.checkpointQuickPillEl.classList.remove('is-visible');
      this.checkpointQuickPillEl.innerHTML = '';
      return;
    }

    const isVi = this.settings.locale === 'vi';
    this.checkpointQuickPillEl.innerHTML = `
      <span class="checkpoint-quick-name" title="${cp.name}">🚩 ${cp.name}</span>
      <button type="button" class="btn btn-primary" style="height:24px;padding:0 8px;font-size:11px;border-radius:999px" data-cpq="restore">
        ↩ ${isVi ? 'Reset CP' : 'Reset CP'}
      </button>
      <button type="button" class="btn btn-icon" style="height:24px;width:24px;font-size:11px;border-radius:999px" data-cpq="list" title="${isVi ? 'Quản lý Checkpoint' : 'Manage Checkpoints'}">📋</button>
      <button type="button" class="btn btn-icon" style="height:24px;width:24px;border-radius:999px" data-cpq="hide" title="${isVi ? 'Ẩn nút nhanh' : 'Hide pill'}">${ICONS.close}</button>
    `;

    this.checkpointQuickPillEl.classList.add('is-visible');
    this.checkpointQuickPillEl
      .querySelector('[data-cpq="restore"]')
      ?.addEventListener('click', () => {
        const latest = this.checkpoints.getById(cp.id);
        if (latest) this.handlers.onRestoreCheckpoint(latest);
      });
    this.checkpointQuickPillEl
      .querySelector('[data-cpq="list"]')
      ?.addEventListener('click', () => this.openModalKind('checkpoints'));
    this.checkpointQuickPillEl
      .querySelector('[data-cpq="hide"]')
      ?.addEventListener('click', () => this.setActiveCheckpointId(null));
  }

  public isModalOpen(): boolean {
    return this.openModal !== 'none' || Boolean(this.realTimerOverlay?.isOpen());
  }

  public openRealTimer(): void {
    this.closeModal();
    this.realTimerOverlay.show();
  }

  public openModalKind(kind: ModalKind): void {
    this.runModalCleanup();
    this.openModal = kind;
    this.listeningBindId = null;
    if (kind === 'cfop') {
      const analysis = analyzeCfopState(this.handlers.getCurrentCubeState());
      if (analysis.stage !== 'solved') {
        this.cfopCategory = analysis.recommendedCategory;
        this.cfopSearch = '';
      }
    }
    this.renderModalContent(false);
    this.modalBackdropEl.classList.add('is-open');
  }

  public closeModal(): void {
    this.runModalCleanup();
    this.openModal = 'none';
    this.listeningBindId = null;
    this.modalBackdropEl.classList.remove('is-open');
  }

  private runModalCleanup(): void {
    if (this.modalCleanup) {
      try {
        this.modalCleanup();
      } catch {
        // ignore
      }
      this.modalCleanup = null;
    }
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
      this.renderPinnedAlgCard();
      this.renderCheckpointQuickPill();
      this.realTimerOverlay.setLocale(this.settings.locale);
    }
    if (presetChanged || localeChanged) {
      this.renderKeypadButtons();
      this.updateDesktopHint();
    }

    this.keypadDockEl.classList.toggle('is-hidden', !this.settings.keypadVisible);
    this.root.classList.toggle('keypad-open', this.settings.keypadVisible);
    this.desktopHintEl.style.display = this.settings.keypadVisible ? 'none' : '';
    this.updateCameraBadge();

    if (this.openModal !== 'none') {
      this.renderModalContent(true);
    }
  }

  public updateAppearance(next: CustomAppearance): void {
    this.appearance = { ...next };
    this.applyBackgroundAppearance(this.appearance);
    this.updateCameraBadge();
  }

  public setExplodeFactorDisplay(factor: number): void {
    this.explodeFactor = factor;
  }

  public updateViewBasis(basis: ViewBasis): void {
    this.currentBasis = basis;
    this.updateCameraBadge();
  }

  public updateSmashState(
    isSmashed: boolean,
    assembled: number,
    total: number,
    penalty: SmashPenaltySnapshot,
  ): void {
    this.root.classList.toggle('is-smashed', isSmashed);
    this.smashOverlayEl.classList.toggle('is-visible', isSmashed);
    this.smashBtn.classList.toggle('is-active', isSmashed);
    if (!isSmashed) return;

    if (this.openModal !== 'none') {
      this.closeModal();
    }

    const isVi = this.settings.locale === 'vi';
    const pct = Math.min(100, Math.round((assembled / Math.max(1, total)) * 100));
    const remaining = penalty.remainingMs;
    const unlocked = penalty.canAutoReassemble;

    const autoBtnLabel = unlocked
      ? isVi
        ? '🧲 Tự lắp lại'
        : '🧲 Auto-Reassemble'
      : isVi
        ? `🔒 Tự lắp (${formatCooldownMs(remaining)} • #${penalty.smashCount})`
        : `🔒 Auto (${formatCooldownMs(remaining)} • #${penalty.smashCount})`;

    this.smashOverlayEl.innerHTML = `
      <div class="smash-progress-row">
        <span>🧩 ${isVi ? 'Lắp lại từng mảnh' : 'Reassemble Pieces'}</span>
        <span style="font-family:var(--font-mono);color:var(--accent)">${assembled}/${total}</span>
      </div>
      <div class="smash-bar-track"><div class="smash-bar-fill" style="width:${pct}%"></div></div>
      <div class="smash-mini-hint">
        ${
          isVi
            ? 'Click từng mảnh rời để lắp lại (không kéo quét).'
            : 'Click each scattered piece individually to snap back.'
        }
      </div>
      <button type="button" class="btn ${unlocked ? 'btn-primary' : ''} reassemble-pill" data-action="auto-reassemble" ${unlocked ? '' : 'disabled'}>
        ${autoBtnLabel}
      </button>
    `;

    this.smashOverlayEl
      .querySelector('[data-action="auto-reassemble"]')
      ?.addEventListener('click', () => this.handlers.onAutoReassemble());
  }

  public updateLiveHintDock(state: LiveHintDockState): void {
    this.hintBtn.classList.toggle('is-active', state.active);
    if (!state.active || !state.hint) {
      this.tutorialDockEl.classList.remove('is-visible');
      return;
    }

    const isVi = this.settings.locale === 'vi';
    const h = state.hint;

    const tokensHtml = h.solved
      ? ''
      : h.moves
          .map((m, idx) => {
            let cls = 'tut-token';
            if (idx < state.cursor) cls += ' is-done';
            else if (idx === state.cursor) cls += ' is-current';
            return `<span class="${cls}">${m}</span>`;
          })
          .join('');

    this.tutorialDockEl.innerHTML = `
      <div class="tutorial-dock-head">
        <span class="tutorial-dock-title">💡 ${isVi ? h.stageTitleVi : h.stageTitleEn}</span>
        <div style="display:flex;gap:4px">
          <button type="button" class="btn" style="height:26px;padding:0 7px;font-size:11px" data-hint="notation">📖 ${isVi ? 'Ký hiệu' : 'Notation'}</button>
          <button type="button" class="btn btn-icon" style="height:26px;width:26px" data-hint="close">${ICONS.close}</button>
        </div>
      </div>
      <div class="setting-desc">${isVi ? h.explanationVi : h.explanationEn}</div>
      ${tokensHtml ? `<div class="tutorial-tokens">${tokensHtml}</div>` : ''}
      ${
        !h.solved
          ? `<div class="tutorial-dock-actions">
              <button type="button" class="btn btn-primary" style="height:30px;font-size:11.5px" data-hint="step">${isVi ? '▶ Làm 1 bước' : '▶ Do 1 Move'}</button>
              <button type="button" class="btn btn-success" style="height:30px;font-size:11.5px" data-hint="run">${
                state.autoRunning
                  ? isVi
                    ? '⏸ Dừng chạy'
                    : '⏸ Pause'
                  : isVi
                    ? '⏩ Chạy hết bước này'
                    : '⏩ Run Sub-step'
              }</button>
              <button type="button" class="btn" style="height:30px;font-size:11.5px" data-hint="refresh">${isVi ? '↻ Tính lại' : '↻ Recalc'}</button>
            </div>`
          : ''
      }
    `;

    this.tutorialDockEl.classList.add('is-visible');
    this.tutorialDockEl
      .querySelector('[data-hint="notation"]')
      ?.addEventListener('click', () => this.openModalKind('notation'));
    this.tutorialDockEl
      .querySelector('[data-hint="close"]')
      ?.addEventListener('click', () => this.handlers.onLiveHintClose());
    this.tutorialDockEl
      .querySelector('[data-hint="step"]')
      ?.addEventListener('click', () => this.handlers.onLiveHintStep());
    this.tutorialDockEl
      .querySelector('[data-hint="run"]')
      ?.addEventListener('click', () => this.handlers.onLiveHintRunSubstep());
    this.tutorialDockEl
      .querySelector('[data-hint="refresh"]')
      ?.addEventListener('click', () => this.handlers.onLiveHintRefresh());
  }

  public updateProfileBadge(profile: UserProfile): void {
    const tier = getRankTier(profile.elo);
    this.rankBadgeEl.textContent = `${tier.icon} ${profile.elo}`;
    this.rankBadgeEl.style.color = tier.color;
    this.rankBadgeEl.style.background = tier.bg;
    if (this.openModal === 'online' || this.openModal === 'account') {
      this.renderModalContent(true);
    }
  }

  public updateMatchHud(mState: MatchSessionState): void {
    if (mState.phase === 'idle') {
      this.matchHudEl.classList.remove('is-visible');
      return;
    }

    const isVi = this.settings.locale === 'vi';
    const opp = mState.opponent;
    this.matchHudEl.classList.add('is-visible');

    if (mState.phase === 'searching' || mState.phase === 'waiting_room') {
      this.matchHudEl.innerHTML = `
        <div class="match-info">
          <div class="match-vs-title">${
            mState.phase === 'searching'
              ? isVi
                ? '🔍 Đang tìm đối thủ 1v1...'
                : '🔍 Finding opponent...'
              : `${isVi ? '🚪 Phòng' : '🚪 Room'}: ${mState.roomCode}`
          }</div>
          <div class="match-sub">${isVi ? 'Chờ người chơi vào phòng' : 'Waiting for opponent'}</div>
        </div>
        <button type="button" class="btn btn-danger" style="height:30px;font-size:11.5px" data-action="leave-match">${isVi ? 'Thoát' : 'Leave'}</button>
      `;
    } else if (mState.phase === 'countdown') {
      this.matchHudEl.innerHTML = `
        <div class="match-countdown-big">${mState.countdownSec}</div>
        <div class="match-info">
          <div class="match-vs-title">VS ${opp?.username ?? 'Opponent'}</div>
          <div class="match-sub">${isVi ? 'Chuẩn bị xuất phát!' : 'Get ready!'}</div>
        </div>
      `;
    } else if (mState.phase === 'playing' && opp) {
      const tier = getRankTier(opp.elo);
      let canvas = this.matchHudEl.querySelector<HTMLCanvasElement>('.match-mini-canvas');
      if (!canvas) {
        this.matchHudEl.innerHTML = `
          <canvas class="match-mini-canvas" width="96" height="96"></canvas>
          <div class="match-info">
            <div class="match-vs-title">VS ${opp.username} <span style="color:${tier.color};font-size:11px">${tier.icon}${opp.elo}</span></div>
            <div class="match-sub" data-ref="opp-moves"></div>
          </div>
          <button type="button" class="btn btn-danger" style="height:28px;font-size:11px" data-action="leave-match">✕</button>
        `;
        canvas = this.matchHudEl.querySelector<HTMLCanvasElement>('.match-mini-canvas');
      }
      const oppMovesEl = this.matchHudEl.querySelector('[data-ref="opp-moves"]');
      if (oppMovesEl) {
        oppMovesEl.textContent = `${isVi ? 'Đối thủ:' : 'Opponent:'} ${opp.moves} ${isVi ? 'bước' : 'moves'}`;
      }
      if (canvas) {
        renderMiniCube2D(canvas, opp.cubeState, this.appearance.faceColors);
      }
    } else if (mState.phase === 'finished') {
      const won = mState.winnerId === this.cloud.getProfile().id;
      const deltaStr =
        mState.eloDelta !== 0
          ? ` (${mState.eloDelta > 0 ? '+' : ''}${mState.eloDelta} ELO)`
          : '';
      this.matchHudEl.innerHTML = `
        <div class="match-info">
          <div class="match-vs-title" style="color:${won ? 'var(--success)' : 'var(--danger)'}">
            ${won ? (isVi ? '🏆 CHIẾN THẮNG!' : '🏆 VICTORY!') : isVi ? '💀 THẤT BẠI!' : '💀 DEFEAT!'}${deltaStr}
          </div>
          <div class="match-sub">
            VS ${opp?.username ?? 'Opponent'} • ${
              mState.myFinishedMs
                ? formatTimeMs(mState.myFinishedMs)
                : opp?.finishedMs
                  ? `${isVi ? 'Đối thủ' : 'Opp'}: ${formatTimeMs(opp.finishedMs)}`
                  : ''
            }
          </div>
        </div>
        <button type="button" class="btn btn-primary" style="height:30px;font-size:12px" data-action="rematch">${isVi ? 'Trận mới' : 'Lobby'}</button>
        <button type="button" class="btn" style="height:30px;font-size:12px" data-action="leave-match">✕</button>
      `;
    }

    this.matchHudEl.querySelector('[data-action="leave-match"]')?.addEventListener('click', () => {
      this.matchmaking.leaveMatch();
    });
    this.matchHudEl.querySelector('[data-action="rematch"]')?.addEventListener('click', () => {
      this.matchmaking.leaveMatch();
      this.openModalKind('online');
    });
  }

  public nudgeTutorialDockShake(): void {
    this.tutorialDockEl.classList.remove('is-shake');
    void this.tutorialDockEl.offsetWidth; // trigger reflow to restart animation
    this.tutorialDockEl.classList.add('is-shake');
  }

  public updateTutorialDock(state: TutorialDockState, hasSavedSolve = false): void {
    this.tutorialDockEl.classList.toggle('is-locked', state.active && state.lockedWrongMove);
    if (!state.active) {
      this.tutorialDockEl.classList.remove('is-visible', 'is-locked');
      return;
    }

    const isVi = this.settings.locale === 'vi';
    const isCustom = state.customMeta !== null;
    const step = isCustom ? null : BEGINNER_STEPS[state.stepIndex];
    const moves = state.moves;

    const titleText = isCustom
      ? isVi
        ? state.customMeta!.titleVi
        : state.customMeta!.titleEn
      : isVi
        ? step!.titleVi
        : step!.titleEn;

    const goalText = isCustom
      ? isVi
        ? state.customMeta!.goalVi
        : state.customMeta!.goalEn
      : isVi
        ? step!.goalVi
        : step!.goalEn;

    const tokensHtml = moves
      .map((m, idx) => {
        let cls = 'tut-token';
        if (idx < state.cursor) cls += ' is-done';
        else if (idx === state.cursor) cls += state.lockedWrongMove ? ' is-wrong' : ' is-current';
        return `<span class="${cls}">${m}</span>`;
      })
      .join('');

    const lockedNotice = state.lockedWrongMove
      ? `<div class="status-banner is-error">
          ${
            isVi
              ? `🔒 Sai bước! Bạn vừa xoay <strong>${state.wrongMovePlayed}</strong> thay vì <strong>${state.expectedMove}</strong>. Đã khóa xoay — hãy Hoàn tác (Ctrl+Z) để xoay lại!`
              : `🔒 Wrong move! Played <strong>${state.wrongMovePlayed}</strong> instead of <strong>${state.expectedMove}</strong>. Turns locked — Undo (Ctrl+Z) to retry!`
          }
        </div>`
      : '';

    this.tutorialDockEl.innerHTML = `
      <div class="tutorial-dock-head">
        <span class="tutorial-dock-title">${titleText}</span>
        <div style="display:flex;gap:4px">
          <button type="button" class="btn" style="height:26px;padding:0 7px;font-size:11px" data-tut="notation">📖 ${isVi ? 'Ký hiệu' : 'Notation'}</button>
          <button type="button" class="btn btn-icon" style="height:26px;width:26px" data-tut="exit" title="${
            hasSavedSolve
              ? isVi
                ? 'Thoát & quay lại trạng thái đang giải'
                : 'Exit & restore active solve'
              : isVi
                ? 'Đóng'
                : 'Close'
          }">${ICONS.close}</button>
        </div>
      </div>
      ${lockedNotice}
      <div class="setting-desc">${
        state.completed
          ? isVi
            ? '🎉 Tuyệt vời! Bạn đã hoàn thành chính xác công thức này!'
            : '🎉 Awesome! You nailed this algorithm!'
          : goalText
      }</div>
      <div class="tutorial-tokens">${tokensHtml}</div>
      <div class="tutorial-dock-actions">
        ${
          state.lockedWrongMove
            ? `<button type="button" class="btn btn-danger" style="height:32px;font-size:12px" data-tut="undo">↩ ${isVi ? 'Hoàn tác bước sai (Ctrl+Z)' : 'Undo Wrong Move (Ctrl+Z)'}</button>`
            : `<button type="button" class="btn btn-primary" style="height:30px;font-size:11.5px" data-tut="step" ${state.completed ? 'disabled' : ''}>${isVi ? 'Mô phỏng 1 bước' : 'Demo Step'}</button>
               <button type="button" class="btn" style="height:30px;font-size:11.5px" data-tut="auto" ${state.completed ? 'disabled' : ''}>${isVi ? 'Chạy chậm' : 'Auto Play'}</button>`
        }
        <button type="button" class="btn" style="height:30px;font-size:11.5px" data-tut="retry">${isVi ? 'Thử lại' : 'Retry'}</button>
        ${
          isCustom
            ? `<button type="button" class="btn" style="height:30px;font-size:11.5px" data-tut="cfop-list">📐 ${isVi ? 'Bảng CFOP' : 'CFOP Sheet'}</button>`
            : state.stepIndex < BEGINNER_STEPS.length - 1
              ? `<button type="button" class="btn btn-success" style="height:30px;font-size:11.5px" data-tut="next">${isVi ? 'Bước tiếp →' : 'Next →'}</button>`
              : ''
        }
      </div>
    `;

    this.tutorialDockEl.classList.add('is-visible');
    this.tutorialDockEl.querySelector('[data-tut="notation"]')?.addEventListener('click', () => this.openModalKind('notation'));
    this.tutorialDockEl.querySelector('[data-tut="cfop-list"]')?.addEventListener('click', () => this.openModalKind('cfop'));
    this.tutorialDockEl.querySelector('[data-tut="exit"]')?.addEventListener('click', () => this.handlers.onTutorialExit());
    this.tutorialDockEl.querySelector('[data-tut="undo"]')?.addEventListener('click', () => this.handlers.onUndo());
    this.tutorialDockEl.querySelector('[data-tut="step"]')?.addEventListener('click', () => this.handlers.onTutorialDemoStep());
    this.tutorialDockEl.querySelector('[data-tut="auto"]')?.addEventListener('click', () => this.handlers.onTutorialAutoPlay());
    this.tutorialDockEl.querySelector('[data-tut="retry"]')?.addEventListener('click', () => this.handlers.onTutorialResetCase());
    this.tutorialDockEl.querySelector('[data-tut="next"]')?.addEventListener('click', () => {
      this.handlers.onStartTutorialStep(state.stepIndex + 1);
    });
  }

  public updateStatsDisplay(elapsedMs: number, _turnCount: number, tps: number): void {
    const phase = this.timer.getPhase();
    this.timerEl.textContent = formatTimeMs(elapsedMs);
    this.timerEl.dataset.phase = phase;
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

  public flashMoveButton(moveId: MoveId): void {
    const btn = this.root.querySelector<HTMLElement>(`[data-move="${CSS.escape(moveId)}"]`);
    if (!btn) return;
    btn.classList.add('is-pressed');
    window.setTimeout(() => btn.classList.remove('is-pressed'), 95);
  }

  private applyBackgroundAppearance(app: CustomAppearance): void {
    this.bgLayerEl.dataset.preset = app.bgPreset;
    if (app.bgPreset === 'custom' && app.bgImageDataUrl) {
      this.bgLayerEl.style.backgroundImage = `url("${app.bgImageDataUrl}")`;
    } else {
      this.bgLayerEl.style.backgroundImage = '';
    }
    this.bgLayerEl.style.filter = app.bgBlurPx > 0 && app.bgImageDataUrl ? `blur(${app.bgBlurPx}px)` : '';
    this.bgDimEl.style.background =
      app.bgImageDataUrl && app.bgDim > 0 ? `rgba(0, 0, 0, ${app.bgDim})` : 'rgba(0, 0, 0, 0)';
  }

  private buildShell(): void {
    this.root.innerHTML = '';

    // 0. Custom Background Layer + Dim overlay
    this.bgLayerEl = document.createElement('div');
    this.bgLayerEl.className = 'bg-layer';
    this.bgDimEl = document.createElement('div');
    this.bgDimEl.className = 'bg-dim-overlay';
    this.root.appendChild(this.bgLayerEl);
    this.root.appendChild(this.bgDimEl);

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
        <button type="button" class="btn btn-icon desktop-only-btn" data-action="redo" title="Redo">${ICONS.redo}</button>
        <button type="button" class="btn btn-icon" data-action="quick-checkpoint" title="Lưu nhanh Checkpoint tạm">${ICONS.flag}</button>
        <button type="button" class="btn btn-danger" data-action="smash" title="Smash">
          ${ICONS.smash}<span class="btn-label-desktop" data-i18n="smash"></span>
        </button>
      </div>
      <div class="topbar-right">
        <button type="button" class="btn" data-action="open-online">
          ${ICONS.swords}<span class="rank-mini-pill" data-ref="rank-badge"></span>
        </button>
        <button type="button" class="btn btn-icon desktop-only-btn" data-action="toggle-live-hint" title="Gợi ý giải bước hiện tại">${ICONS.bulb}</button>
        <button type="button" class="btn" data-action="open-more-menu" title="Khác">
          ${ICONS.more}<span class="btn-label-desktop" data-i18n="more"></span>
        </button>
      </div>
    `;
    this.root.appendChild(topbar);

    // 2. HUD Strip
    const hud = document.createElement('section');
    hud.className = 'hud-bar';
    hud.innerHTML = `
      <div class="hud-stats">
        <span class="timer-value" data-ref="timer" data-phase="idle">0.00</span>
        <span class="stat-chip"><span data-i18n="tpsLabel"></span><strong data-ref="tps">0.0</strong></span>
        <span class="stat-chip"><span data-i18n="pbLabel"></span><strong data-ref="pb">--</strong></span>
        <button type="button" class="btn mobile-only-btn real-timer-pill-btn" data-action="open-real-timer" title="Timer giải Rubik thật">
          ${ICONS.stopwatch}<span data-ref="real-timer-pill-label">${this.settings.locale === 'vi' ? 'Timer thật' : 'Real Timer'}</span>
        </button>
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

    this.matchHudEl = document.createElement('div');
    this.matchHudEl.className = 'match-hud';
    stage.appendChild(this.matchHudEl);

    this.tutorialDockEl = document.createElement('div');
    this.tutorialDockEl.className = 'tutorial-dock';
    stage.appendChild(this.tutorialDockEl);

    this.pinnedAlgCardEl = document.createElement('div');
    this.pinnedAlgCardEl.className = 'pinned-alg-card';
    stage.appendChild(this.pinnedAlgCardEl);

    this.checkpointQuickPillEl = document.createElement('div');
    this.checkpointQuickPillEl.className = 'checkpoint-quick-pill';
    stage.appendChild(this.checkpointQuickPillEl);

    this.smashOverlayEl = document.createElement('div');
    this.smashOverlayEl.className = 'smash-overlay';
    stage.appendChild(this.smashOverlayEl);

    this.moveTickerEl = document.createElement('div');
    this.moveTickerEl.className = 'move-ticker';
    stage.appendChild(this.moveTickerEl);

    this.desktopHintEl = document.createElement('div');
    this.desktopHintEl.className = 'desktop-hint-bar';
    stage.appendChild(this.desktopHintEl);

    this.cameraBadgeEl = document.createElement('div');
    this.cameraBadgeEl.className = 'camera-badge';
    stage.appendChild(this.cameraBadgeEl);

    // 4 directional navigation arrows around the 3D stage (replacing x/x'/y/y' buttons)
    for (const arrow of STAGE_DIRECTION_ARROWS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stage-nav-arrow ${arrow.cls}`;
      btn.dataset.move = arrow.move;
      btn.dataset.navArrow = arrow.move;
      btn.textContent = arrow.symbol;
      btn.title = this.settings.locale === 'vi' ? arrow.titleVi : arrow.titleEn;
      this.attachInstantMovePointer(btn, arrow.move);
      stage.appendChild(btn);
    }

    this.root.appendChild(stage);

    // 4. Virtual Keypad Dock
    this.keypadDockEl = document.createElement('section');
    this.keypadDockEl.className = 'keypad-dock';
    this.keypadDockEl.innerHTML = `
      <div class="keypad-tabs">
        <div class="tab-group" role="tablist" style="width:100%;justify-content:space-between">
          <button type="button" class="tab-btn is-active" style="flex:1" data-tab="faces" data-i18n="tabFaces"></button>
          <button type="button" class="tab-btn" style="flex:1" data-tab="wide" data-i18n="tabWide"></button>
          <button type="button" class="tab-btn" style="flex:1" data-tab="sliceRot" data-i18n="tabSliceRot"></button>
        </div>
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

    // 6. Full-screen Real Cube Timer Overlay (for solving a physical Rubik's Cube)
    this.realTimerOverlay = new RealTimerOverlay(this.root, this.settings.locale, {
      onReadyBeep: () => this.handlers.onRealTimerBeep?.('ready'),
      onStopBeep: () => this.handlers.onRealTimerBeep?.('stop'),
    });

    // Cache refs
    this.timerEl = hud.querySelector('[data-ref="timer"]')!;
    this.tpsValEl = hud.querySelector('[data-ref="tps"]')!;
    this.pbValEl = hud.querySelector('[data-ref="pb"]')!;
    this.scrambleLineEl = hud.querySelector('[data-ref="scramble-line"]')!;
    this.undoBtn = topbar.querySelector('[data-action="undo"]')!;
    this.redoBtn = topbar.querySelector('[data-action="redo"]')!;
    this.smashBtn = topbar.querySelector('[data-action="smash"]')!;
    this.hintBtn = topbar.querySelector('[data-action="toggle-live-hint"]')!;
    this.rankBadgeEl = topbar.querySelector('[data-ref="rank-badge"]')!;
    this.keypadGridEl = this.keypadDockEl.querySelector('[data-ref="keypad-grid"]')!;

    // Bind Topbar & Overlay Events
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
    topbar.querySelector('[data-action="quick-checkpoint"]')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const isVi = this.settings.locale === 'vi';
      const label = isVi
        ? `Checkpoint tạm #${this.checkpoints.list().length + 1}`
        : `Temp CP #${this.checkpoints.list().length + 1}`;
      const created = this.handlers.onCreateCheckpoint(label);
      if (created) {
        this.setActiveCheckpointId(created.id);
        btn.classList.add('is-active');
        window.setTimeout(() => btn.classList.remove('is-active'), 450);
      }
    });
    this.smashBtn.addEventListener('click', () => this.handlers.onSmashTrigger());
    this.hintBtn.addEventListener('click', () => this.handlers.onToggleLiveHint());

    topbar.querySelector('[data-action="open-online"]')?.addEventListener('click', () => this.openModalKind('online'));
    topbar.querySelector('[data-action="open-more-menu"]')?.addEventListener('click', () => this.openModalKind('mobileMenu'));
    hud.querySelector('[data-action="open-real-timer"]')?.addEventListener('click', () => this.openRealTimer());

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

    this.modalBackdropEl.addEventListener('click', (e) => {
      if (e.target === this.modalBackdropEl) this.closeModal();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.openModal !== 'none' && !this.listeningBindId) {
        this.closeModal();
      }
    });

    this.refreshStaticLabels();
    this.keypadDockEl.classList.toggle('is-hidden', !this.settings.keypadVisible);
    this.root.classList.toggle('keypad-open', this.settings.keypadVisible);
    this.desktopHintEl.style.display = this.settings.keypadVisible ? 'none' : '';
  }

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
      btn.dataset.face = moveId[0].toUpperCase();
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

    const quickCpBtn = this.root.querySelector<HTMLButtonElement>('[data-action="quick-checkpoint"]');
    if (quickCpBtn) {
      quickCpBtn.title =
        this.settings.locale === 'vi'
          ? 'Lưu Checkpoint tạm thời ngay'
          : 'Save Quick Temp Checkpoint';
    }
    const realTimerLabel = this.root.querySelector<HTMLElement>('[data-ref="real-timer-pill-label"]');
    if (realTimerLabel) {
      realTimerLabel.textContent = this.settings.locale === 'vi' ? 'Timer thật' : 'Real Timer';
    }
    for (const arrow of STAGE_DIRECTION_ARROWS) {
      const arrowBtn = this.root.querySelector<HTMLButtonElement>(
        `[data-nav-arrow="${CSS.escape(arrow.move)}"]`,
      );
      if (arrowBtn) {
        arrowBtn.title = this.settings.locale === 'vi' ? arrow.titleVi : arrow.titleEn;
      }
    }

    this.updateScrambleBanner();
    this.updateCameraBadge();
  }

  private updateCameraBadge(): void {
    const dict = getDict(this.settings.locale);
    const fCol = basisAxisColor(this.currentBasis.F, this.appearance.faceColors);
    const uCol = basisAxisColor(this.currentBasis.U, this.appearance.faceColors);
    const rCol = basisAxisColor(this.currentBasis.R, this.appearance.faceColors);

    const axisDots = this.settings.dynamicAxis
      ? `<span>F<i class="axis-dot" style="background:${fCol}"></i> U<i class="axis-dot" style="background:${uCol}"></i> R<i class="axis-dot" style="background:${rCol}"></i></span>`
      : `<span>${dict.peekHint}</span>`;

    this.cameraBadgeEl.innerHTML = `
      ${axisDots}
      <button type="button" class="camera-reset-btn" data-action="reset-cam">${ICONS.camera} ${dict.resetCamera}</button>
    `;
    this.cameraBadgeEl
      .querySelector('[data-action="reset-cam"]')
      ?.addEventListener('click', () => this.handlers.onResetCamera());
  }

  private updateDesktopHint(): void {
    const isVi = this.settings.locale === 'vi';
    if (this.settings.keyPreset === 'cstimer') {
      this.desktopHintEl.innerHTML = `
        <span><kbd>I</kbd>/<kbd>K</kbd> R/R'</span>
        <span><kbd>J</kbd>/<kbd>F</kbd> U/U'</span>
        <span><kbd>H</kbd>/<kbd>G</kbd> F/F'</span>
        <span>${isVi ? 'Kéo/Cuộn trên khối = Xoay' : 'Drag/Wheel on cube = Turn'}</span>
      `;
    } else {
      this.desktopHintEl.innerHTML = `
        <span><kbd>R</kbd><kbd>L</kbd><kbd>U</kbd><kbd>D</kbd><kbd>F</kbd><kbd>B</kbd></span>
        <span><kbd>Shift</kbd>='</span>
        <span><kbd>Alt</kbd>=Wide</span>
        <span>${isVi ? 'Kéo/Cuộn khối = Xoay • Kéo nền = Góc nhìn' : 'Drag/Wheel cube = Turn • Drag bg = Orbit'}</span>
      `;
    }
  }

  private renderModalContent(preserveScroll = false): void {
    const prevScrollTop = preserveScroll
      ? (this.modalCardEl.querySelector<HTMLElement>('.modal-body')?.scrollTop ?? 0)
      : 0;

    this.runModalCleanup();
    const cleanup = renderModalByKind(this.openModal, {
      card: this.modalCardEl,
      settings: this.settings,
      appearance: this.appearance,
      explodeFactor: this.explodeFactor,
      keymap: this.keymap,
      timer: this.timer,
      cloud: this.cloud,
      matchmaking: this.matchmaking,
      checkpoints: this.checkpoints,
      activeCheckpointId: this.activeCheckpointId,
      getMoveHistory: this.handlers.getMoveHistory,
      listeningBindId: this.listeningBindId,
      setListeningBindId: (id) => {
        this.listeningBindId = id;
      },
      keybindTab: this.keybindTab,
      setKeybindTab: (t) => {
        this.keybindTab = t;
      },
      cfopCategory: this.cfopCategory,
      setCfopCategory: (c) => {
        this.cfopCategory = c;
      },
      cfopSearch: this.cfopSearch,
      setCfopSearch: (q) => {
        this.cfopSearch = q;
      },
      pinnedAlgId: this.pinnedAlgId,
      onTogglePinAlgorithm: (alg) => {
        this.setPinnedAlgId(this.pinnedAlgId === alg.id ? null : alg.id);
      },
      closeModal: () => this.closeModal(),
      openModal: (k) => this.openModalKind(k),
      rerender: () => {
        this.renderKeypadButtons();
        this.renderModalContent(true);
      },
      onSettingsChange: this.handlers.onSettingsChange,
      onAppearanceChange: this.handlers.onAppearanceChange,
      onResetAppearance: this.handlers.onResetAppearance,
      onExplodeChange: this.handlers.onExplodeChange,
      onStartRebind: this.handlers.onStartRebind,
      onClearBinding: this.handlers.onClearBinding,
      onResetBindings: this.handlers.onResetBindings,
      onImportScramble: this.handlers.onImportScramble,
      onResumeSavedSlot: this.handlers.onResumeSavedSlot,
      onStartTutorialStep: this.handlers.onStartTutorialStep,
      onPracticeCfopAlgorithm: this.handlers.onPracticeCfopAlgorithm,
      onRunCfopAlgorithm: this.handlers.onRunCfopAlgorithm,
      onOpenLiveHint: () => this.handlers.onToggleLiveHint(),
      onOpenRealTimer: () => this.openRealTimer(),
      onTryMove: (moveId) => this.handlers.onMoveInput(moveId),
      getCurrentCubeState: this.handlers.getCurrentCubeState,
      onApplyImportedCubeState: this.handlers.onApplyImportedCubeState,
      onCreateCheckpoint: (name) => {
        const created = this.handlers.onCreateCheckpoint(name);
        if (created) this.setActiveCheckpointId(created.id);
        return created;
      },
      onRestoreCheckpoint: (cp, shouldClose) => {
        this.setActiveCheckpointId(cp.id);
        if (shouldClose) this.closeModal();
        this.handlers.onRestoreCheckpoint(cp);
      },
      onRenameCheckpoint: (id, name) => {
        this.checkpoints.rename(id, name);
        this.renderCheckpointQuickPill();
      },
      onDeleteCheckpoint: (id) => {
        this.checkpoints.remove(id);
        if (this.activeCheckpointId === id) this.setActiveCheckpointId(null);
      },
      onClearAllCheckpoints: () => {
        this.checkpoints.clearAll();
        this.setActiveCheckpointId(null);
      },
      onClearHistory: this.handlers.onClearHistory,
    });
    if (typeof cleanup === 'function') {
      this.modalCleanup = cleanup;
    }

    if (preserveScroll && prevScrollTop > 0) {
      const nextBody = this.modalCardEl.querySelector<HTMLElement>('.modal-body');
      if (nextBody) {
        nextBody.scrollTop = prevScrollTop;
      }
    }
  }
}
