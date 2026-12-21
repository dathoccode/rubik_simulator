import type { CloudService } from '../cloud/cloudService';
import type { MatchmakingManager } from '../cloud/matchmaking';
import { isFirebaseConfigured, isRealtimeConfigured } from '../cloud/firebaseClient';
import { ACTION_IDS, ALL_MOVE_IDS, DOUBLE_MOVES, validateNotation } from '../core/moves';
import { formatRankLabel, getRankTier } from '../core/rank';
import { formatTimeMs, type SpeedcubeTimer } from '../core/timer';
import type {
  ActionId,
  BackgroundPresetId,
  BindableId,
  CameraMode,
  CubeVisualStyle,
  CustomAppearance,
  FaceColor,
  FaceKey,
  KeyPresetId,
  Locale,
  MoveId,
  SavedScrambleSlot,
  ThemeMode,
  UserProfile,
} from '../core/types';
import { getDict } from '../i18n/translations';
import { formatComboLabel, type KeyCombo, type KeymapStore } from '../input/keymaps';
import { DEFAULT_WCA_COLORS } from '../render/cubeScene';
import { BEGINNER_STEPS } from '../tutorial/beginnerGuide';
import type { CfopAlgorithm, CfopCategory } from '../tutorial/cfopAlgorithms';
import type { CheckpointStore, CubeCheckpoint } from '../core/checkpoints';
import type { CubeState } from '../core/cubeState';
import { renderCfopModal } from './cfopModal';
import { renderCheckpointModal } from './checkpointModal';
import { renderCubeInputModal } from './cubeInputModal';
import { ICONS } from './icons';
import { renderNotationModal } from './notationModal';

export type ModalKind =
  | 'none'
  | 'settings'
  | 'tutorial'
  | 'cfop'
  | 'checkpoints'
  | 'notation'
  | 'cubeInput'
  | 'scrambleIo'
  | 'customize'
  | 'online'
  | 'account'
  | 'history'
  | 'mobileMenu';

export interface AppSettings {
  theme: ThemeMode;
  locale: Locale;
  speedMs: number;
  cubeStyle: CubeVisualStyle;
  cameraMode: CameraMode;
  dynamicAxis: boolean;
  mouseCubeEnabled: boolean;
  keyPreset: KeyPresetId;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  keypadVisible: boolean;
}

export interface ModalContext {
  card: HTMLElement;
  settings: AppSettings;
  appearance: CustomAppearance;
  explodeFactor: number;
  keymap: KeymapStore;
  timer: SpeedcubeTimer;
  cloud: CloudService;
  matchmaking: MatchmakingManager;
  checkpoints: CheckpointStore;
  activeCheckpointId: string | null;
  getMoveHistory: () => readonly MoveId[];
  listeningBindId: BindableId | null;
  setListeningBindId: (id: BindableId | null) => void;
  keybindTab: 'moves' | 'doubles' | 'actions';
  setKeybindTab: (t: 'moves' | 'doubles' | 'actions') => void;
  cfopCategory: CfopCategory;
  setCfopCategory: (c: CfopCategory) => void;
  cfopSearch: string;
  setCfopSearch: (q: string) => void;
  pinnedAlgId: string | null;
  onTogglePinAlgorithm: (alg: CfopAlgorithm) => void;
  closeModal: () => void;
  openModal: (kind: ModalKind) => void;
  rerender: () => void;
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
  onPracticeCfopAlgorithm: (alg: CfopAlgorithm) => void;
  onRunCfopAlgorithm: (alg: CfopAlgorithm) => void;
  onOpenLiveHint: () => void;
  onOpenRealTimer: () => void;
  onTryMove: (moveId: MoveId) => void;
  getCurrentCubeState: () => CubeState;
  onApplyImportedCubeState: (state: CubeState, openLiveHint: boolean) => void;
  onCreateCheckpoint: (name: string) => CubeCheckpoint | null;
  onRestoreCheckpoint: (cp: CubeCheckpoint, closeModal: boolean) => void;
  onRenameCheckpoint: (id: string, name: string) => void;
  onDeleteCheckpoint: (id: string) => void;
  onClearAllCheckpoints: () => void;
  onClearHistory: () => void;
}

const ACTION_LABELS: Record<ActionId, { vi: string; en: string }> = {
  'act:scramble': { vi: 'Trộn (Scramble)', en: 'Scramble' },
  'act:reset': { vi: 'Reset khối', en: 'Reset Cube' },
  'act:undo': { vi: 'Hoàn tác (Undo)', en: 'Undo' },
  'act:redo': { vi: 'Làm lại (Redo)', en: 'Redo' },
  'act:smash': { vi: 'Đập Rubik (Smash)', en: 'Smash Cube' },
  'act:resetCamera': { vi: 'Về góc chuẩn', en: 'Reset Camera' },
};

function readImageAsResizedDataUrl(file: File, maxDim: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Read error'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image load error'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function renderModalByKind(kind: ModalKind, ctx: ModalContext): (() => void) | void {
  switch (kind) {
    case 'settings':
      renderSettingsModal(ctx);
      break;
    case 'tutorial':
      renderTutorialModal(ctx);
      break;
    case 'cfop':
      renderCfopModal({
        card: ctx.card,
        locale: ctx.settings.locale,
        activeCategory: ctx.cfopCategory,
        searchQuery: ctx.cfopSearch,
        pinnedAlgId: ctx.pinnedAlgId,
        onCategoryChange: (cat) => {
          ctx.setCfopCategory(cat);
          ctx.rerender();
        },
        onSearchChange: (q) => {
          ctx.setCfopSearch(q);
          ctx.rerender();
        },
        onTogglePinAlgorithm: (alg) => {
          ctx.onTogglePinAlgorithm(alg);
          ctx.rerender();
        },
        onPracticeAlgorithm: ctx.onPracticeCfopAlgorithm,
        onRunAlgorithm: ctx.onRunCfopAlgorithm,
        onOpenNotation: () => ctx.openModal('notation'),
        onClose: ctx.closeModal,
      });
      break;
    case 'checkpoints':
      renderCheckpointModal({
        card: ctx.card,
        locale: ctx.settings.locale,
        store: ctx.checkpoints,
        faceColors: ctx.appearance.faceColors,
        activeCheckpointId: ctx.activeCheckpointId,
        onCreateCheckpoint: ctx.onCreateCheckpoint,
        onRestoreCheckpoint: ctx.onRestoreCheckpoint,
        onRenameCheckpoint: ctx.onRenameCheckpoint,
        onDeleteCheckpoint: ctx.onDeleteCheckpoint,
        onClearAllCheckpoints: ctx.onClearAllCheckpoints,
        onRerender: ctx.rerender,
        onClose: ctx.closeModal,
      });
      break;
    case 'notation':
      renderNotationModal({
        card: ctx.card,
        locale: ctx.settings.locale,
        keymap: ctx.keymap,
        onTryMove: ctx.onTryMove,
        onClose: ctx.closeModal,
      });
      break;
    case 'cubeInput':
      return renderCubeInputModal({
        card: ctx.card,
        locale: ctx.settings.locale,
        faceColors: ctx.appearance.faceColors,
        currentCubeState: ctx.getCurrentCubeState(),
        onApplyState: ctx.onApplyImportedCubeState,
        onClose: ctx.closeModal,
      });
    case 'scrambleIo':
      renderScrambleIoModal(ctx);
      break;
    case 'customize':
      renderCustomizeModal(ctx);
      break;
    case 'online':
      renderOnlineModal(ctx);
      break;
    case 'account':
      renderAccountModal(ctx);
      break;
    case 'history':
      renderHistoryModal(ctx);
      break;
    case 'mobileMenu':
      renderMobileMenuModal(ctx);
      break;
    default:
      break;
  }
}

function headerHtml(title: string): string {
  return `
    <div class="modal-header">
      <h2>${title}</h2>
      <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
    </div>
  `;
}

function bindClose(ctx: ModalContext): void {
  ctx.card
    .querySelector('[data-action="close-modal"]')
    ?.addEventListener('click', () => ctx.closeModal());
}

/* ============================================================================
 * 1. SETTINGS & ADVANCED KEYBINDER MODAL
 * ============================================================================ */
function renderSettingsModal(ctx: ModalContext): void {
  const { settings, keymap } = ctx;
  const dict = getDict(settings.locale);
  const isVi = settings.locale === 'vi';
  const speedText = settings.speedMs === 0 ? dict.speedInstant : `${settings.speedMs}ms`;

  const presetDesc =
    settings.keyPreset === 'cstimer'
      ? dict.presetCstimerDesc
      : settings.keyPreset === 'custom'
        ? dict.presetCustomDesc
        : dict.presetNotationDesc;

  ctx.card.innerHTML = `
    ${headerHtml(dict.settingsTitle)}
    <div class="modal-body">
      <div class="setting-group">
        <div class="setting-row">
          <span class="setting-label">${dict.speedLabel}</span>
          <strong style="font-family:var(--font-mono);color:var(--accent)" data-ref="speed-readout">${speedText}</strong>
        </div>
        <input type="range" class="range-input" min="0" max="220" step="10" value="${settings.speedMs}" data-ref="speed-slider" />
      </div>

      <div class="setting-group">
        <span class="setting-label">${dict.cubeStyleLabel}</span>
        <div class="seg-control">
          <button type="button" class="seg-btn ${settings.cubeStyle === 'stickered' ? 'is-active' : ''}" data-style="stickered">${dict.styleStickered}</button>
          <button type="button" class="seg-btn ${settings.cubeStyle === 'stickerless' ? 'is-active' : ''}" data-style="stickerless">${dict.styleStickerless}</button>
        </div>
      </div>

      <div class="setting-group">
        <span class="setting-label">${dict.cameraModeLabel}</span>
        <div class="seg-control">
          <button type="button" class="seg-btn ${settings.cameraMode === 'orbit' ? 'is-active' : ''}" data-cam="orbit">${dict.cameraOrbit}</button>
          <button type="button" class="seg-btn ${settings.cameraMode === 'peek' ? 'is-active' : ''}" data-cam="peek">${dict.cameraPeek}</button>
        </div>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-label">${dict.dynamicAxisLabel}</div>
          <div class="setting-desc">${dict.dynamicAxisDesc}</div>
        </div>
        <button type="button" class="toggle-switch" role="switch" aria-checked="${settings.dynamicAxis}" data-toggle="dynamicAxis"></button>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-label">${dict.mouseCubeLabel}</div>
          <div class="setting-desc">${dict.mouseCubeDesc}</div>
        </div>
        <button type="button" class="toggle-switch" role="switch" aria-checked="${settings.mouseCubeEnabled}" data-toggle="mouseCube"></button>
      </div>

      <div class="setting-row">
        <span class="setting-label">${dict.audioLabel}</span>
        <button type="button" class="toggle-switch" role="switch" aria-checked="${settings.soundEnabled}" data-toggle="sound"></button>
      </div>

      <div class="setting-row">
        <span class="setting-label">${dict.hapticsLabel}</span>
        <button type="button" class="toggle-switch" role="switch" aria-checked="${settings.hapticsEnabled}" data-toggle="haptics"></button>
      </div>

      <div class="setting-group">
        <span class="setting-label">${dict.keyPresetLabel}</span>
        <div class="seg-control cols-3">
          <button type="button" class="seg-btn ${settings.keyPreset === 'notation' ? 'is-active' : ''}" data-preset="notation">Notation</button>
          <button type="button" class="seg-btn ${settings.keyPreset === 'cstimer' ? 'is-active' : ''}" data-preset="cstimer">csTimer</button>
          <button type="button" class="seg-btn ${settings.keyPreset === 'custom' ? 'is-active' : ''}" data-preset="custom">Custom</button>
        </div>
        <div class="setting-desc">${presetDesc}</div>
      </div>

      <div class="setting-group">
        <div class="setting-row">
          <span class="setting-label">${dict.rebindTitle}</span>
          <div style="display:flex;gap:5px">
            <button type="button" class="btn" style="height:28px;font-size:11.5px" data-action="export-keys">${isVi ? 'Xuất JSON' : 'Export'}</button>
            <button type="button" class="btn" style="height:28px;font-size:11.5px" data-action="reset-bindings">${dict.resetBindings}</button>
          </div>
        </div>
        <div class="setting-desc">${dict.rebindHint}</div>
        <div class="seg-control cols-3">
          <button type="button" class="seg-btn ${ctx.keybindTab === 'moves' ? 'is-active' : ''}" data-ktab="moves">${isVi ? '36 Bước xoay' : '36 Moves'}</button>
          <button type="button" class="seg-btn ${ctx.keybindTab === 'doubles' ? 'is-active' : ''}" data-ktab="doubles">${isVi ? 'Xoay đôi 180°' : 'Double 180°'}</button>
          <button type="button" class="seg-btn ${ctx.keybindTab === 'actions' ? 'is-active' : ''}" data-ktab="actions">${isVi ? 'Chức năng' : 'Actions'}</button>
        </div>
        <div class="rebind-grid" data-ref="rebind-grid"></div>
      </div>
    </div>
  `;

  bindClose(ctx);

  const slider = ctx.card.querySelector<HTMLInputElement>('[data-ref="speed-slider"]');
  const readout = ctx.card.querySelector<HTMLElement>('[data-ref="speed-readout"]');
  slider?.addEventListener('input', () => {
    const val = Number(slider.value);
    if (readout) readout.textContent = val === 0 ? dict.speedInstant : `${val}ms`;
    ctx.onSettingsChange({ speedMs: val });
  });

  ctx.card.querySelectorAll<HTMLButtonElement>('[data-style]').forEach((btn) => {
    btn.addEventListener('click', () =>
      ctx.onSettingsChange({ cubeStyle: btn.dataset.style as CubeVisualStyle }),
    );
  });
  ctx.card.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () =>
      ctx.onSettingsChange({ cameraMode: btn.dataset.cam as CameraMode }),
    );
  });
  ctx.card.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () =>
      ctx.onSettingsChange({ keyPreset: btn.dataset.preset as KeyPresetId }),
    );
  });
  ctx.card.querySelector('[data-toggle="dynamicAxis"]')?.addEventListener('click', () => {
    ctx.onSettingsChange({ dynamicAxis: !settings.dynamicAxis });
  });
  ctx.card.querySelector('[data-toggle="mouseCube"]')?.addEventListener('click', () => {
    ctx.onSettingsChange({ mouseCubeEnabled: !settings.mouseCubeEnabled });
  });
  ctx.card.querySelector('[data-toggle="sound"]')?.addEventListener('click', () => {
    ctx.onSettingsChange({ soundEnabled: !settings.soundEnabled });
  });
  ctx.card.querySelector('[data-toggle="haptics"]')?.addEventListener('click', () => {
    ctx.onSettingsChange({ hapticsEnabled: !settings.hapticsEnabled });
  });
  ctx.card.querySelector('[data-action="reset-bindings"]')?.addEventListener('click', () => {
    ctx.onResetBindings();
    ctx.rerender();
  });
  ctx.card.querySelector('[data-action="export-keys"]')?.addEventListener('click', () => {
    const json = JSON.stringify(keymap.exportOverrides(), null, 2);
    void navigator.clipboard?.writeText(json);
    const btn = ctx.card.querySelector<HTMLButtonElement>('[data-action="export-keys"]');
    if (btn) btn.textContent = isVi ? 'Đã copy!' : 'Copied!';
  });

  ctx.card.querySelectorAll<HTMLButtonElement>('[data-ktab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.setKeybindTab(btn.dataset.ktab as 'moves' | 'doubles' | 'actions');
      ctx.rerender();
    });
  });

  const grid = ctx.card.querySelector('[data-ref="rebind-grid"]')!;
  const items: readonly BindableId[] =
    ctx.keybindTab === 'moves'
      ? ALL_MOVE_IDS
      : ctx.keybindTab === 'doubles'
        ? DOUBLE_MOVES
        : ACTION_IDS;

  for (const id of items) {
    const row = document.createElement('div');
    row.className = 'rebind-item';
    const isListening = ctx.listeningBindId === id;
    const label = id.startsWith('act:')
      ? isVi
        ? ACTION_LABELS[id as ActionId].vi
        : ACTION_LABELS[id as ActionId].en
      : id;
    const comboLabel = isListening ? dict.rebindListening : formatComboLabel(keymap.getPrimaryCombo(id));

    row.innerHTML = `
      <span class="rebind-move">${label}</span>
      <div style="display:flex;gap:4px">
        <button type="button" class="rebind-key-btn ${isListening ? 'is-listening' : ''}" data-bind="${id}">${comboLabel}</button>
        ${
          keymap.getPrimaryCombo(id)
            ? `<button type="button" class="rebind-key-btn" title="Unbind" data-clear="${id}">×</button>`
            : ''
        }
      </div>
    `;
    row.querySelector(`[data-bind="${CSS.escape(id)}"]`)?.addEventListener('click', () => {
      ctx.setListeningBindId(id);
      ctx.rerender();
      ctx.onStartRebind(id, () => {
        ctx.setListeningBindId(null);
        ctx.rerender();
      });
    });
    row.querySelector(`[data-clear="${CSS.escape(id)}"]`)?.addEventListener('click', () => {
      ctx.onClearBinding(id);
      ctx.rerender();
    });
    grid.appendChild(row);
  }
}

/* ============================================================================
 * 2. BEGINNER 7-STEP INTERACTIVE TUTORIAL MODAL
 * ============================================================================ */
function renderTutorialModal(ctx: ModalContext): void {
  const isVi = ctx.settings.locale === 'vi';
  const cardsHtml = BEGINNER_STEPS.map(
    (step, idx) => `
    <div class="step-card">
      <div class="setting-row">
        <strong style="font-size:14px;color:var(--text)">${isVi ? step.titleVi : step.titleEn}</strong>
        <button type="button" class="btn btn-primary" style="height:30px;font-size:12px" data-practice="${idx}">
          ${isVi ? 'Thực hành 3D' : 'Practice 3D'}
        </button>
      </div>
      <div class="setting-desc"><strong>${isVi ? 'Mục tiêu:' : 'Goal:'}</strong> ${isVi ? step.goalVi : step.goalEn}</div>
      <div class="setting-desc">${isVi ? step.explanationVi : step.explanationEn}</div>
      <div class="step-formula-box">${step.formulaDisplay}</div>
      ${
        step.extraFormulaVi
          ? `<div class="setting-desc" style="font-family:var(--font-mono)">${isVi ? step.extraFormulaVi : step.extraFormulaEn}</div>`
          : ''
      }
      <div class="setting-desc" style="color:var(--accent)">💡 ${isVi ? step.tipVi : step.tipEn}</div>
    </div>
  `,
  ).join('');

  ctx.card.innerHTML = `
    ${headerHtml(isVi ? 'Hướng dẫn giải Rubik 3×3 (7 bước cho người mới)' : 'Beginner 7-Step 3×3 Tutorial')}
    <div class="modal-body">
      <div class="status-banner" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span>
          ${
            isVi
              ? 'Mới bắt đầu? Xem bảng ký hiệu xoay hoặc nhập khối Rubik thật của bạn để giải từng bước!'
              : 'New to cubing? Check the notation legend or input your real cube to get step-by-step hints!'
          }
        </span>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn" style="height:30px;font-size:12px" data-action="open-notation">
            📖 ${isVi ? 'Bảng ký hiệu' : 'Notation Guide'}
          </button>
          <button type="button" class="btn" style="height:30px;font-size:12px" data-action="open-cfop">
            📐 ${isVi ? 'F2L / OLL / PLL' : 'CFOP Sheet'}
          </button>
          <button type="button" class="btn" style="height:30px;font-size:12px" data-action="open-cube-input">
            📷 ${isVi ? 'Nhập màu / Chụp 6 mặt' : 'Color / Scan 6 Faces'}
          </button>
          <button type="button" class="btn btn-primary" style="height:30px;font-size:12px" data-action="open-live-hint">
            💡 ${isVi ? 'Gợi ý giải khối hiện tại' : 'Live Hint'}
          </button>
        </div>
      </div>
      ${cardsHtml}
    </div>
  `;

  bindClose(ctx);
  ctx.card.querySelector('[data-action="open-notation"]')?.addEventListener('click', () => {
    ctx.openModal('notation');
  });
  ctx.card.querySelector('[data-action="open-cfop"]')?.addEventListener('click', () => {
    ctx.openModal('cfop');
  });
  ctx.card.querySelector('[data-action="open-cube-input"]')?.addEventListener('click', () => {
    ctx.openModal('cubeInput');
  });
  ctx.card.querySelector('[data-action="open-live-hint"]')?.addEventListener('click', () => {
    ctx.closeModal();
    ctx.onOpenLiveHint();
  });
  ctx.card.querySelectorAll<HTMLButtonElement>('[data-practice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.practice);
      ctx.closeModal();
      ctx.onStartTutorialStep(idx);
    });
  });
}

/* ============================================================================
 * 3. SCRAMBLE EXPORT / IMPORT & CLOUD SAVE SLOTS MODAL
 * ============================================================================ */
function renderScrambleIoModal(ctx: ModalContext): void {
  const isVi = ctx.settings.locale === 'vi';
  const currentScramble = ctx.timer.getCurrentScramble();
  const movesDone = ctx.getMoveHistory();
  const elapsedMs = ctx.timer.getElapsedMs();
  const signedIn = ctx.cloud.isSignedIn();

  ctx.card.innerHTML = `
    ${headerHtml(isVi ? 'Xuất / Nhập Scramble & Lưu Cloud' : 'Scramble Export / Import & Cloud Saves')}
    <div class="modal-body">
      <div class="card-box">
        <div class="setting-row">
          <span class="setting-label">${isVi ? 'Nhập trạng thái Rubik thực tế' : 'Input Physical Cube State'}</span>
          <button type="button" class="btn btn-primary" style="height:30px;font-size:12px" data-action="go-cube-input">
            🎨 / 📷 ${isVi ? 'Chọn màu / Chụp 6 mặt' : 'Color Picker / Scan'}
          </button>
        </div>
        <div class="setting-desc">${isVi ? 'Tô màu thủ công từng ô hoặc chụp camera 6 mặt khối Rubik ngoài đời của bạn để đưa vào giải ngay.' : 'Paint stickers manually or scan all 6 faces with your camera to solve your physical cube.'}</div>
      </div>

      <div class="card-box">
        <span class="setting-label">${isVi ? 'Xuất Scramble hiện tại' : 'Export Current Scramble'}</span>
        <textarea class="text-area" readonly data-ref="export-box">${currentScramble || (isVi ? '(Chưa có scramble — bấm Scramble để tạo mới)' : '(No active scramble yet)')}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary" data-action="copy-scramble" ${!currentScramble ? 'disabled' : ''}>${isVi ? 'Copy văn bản' : 'Copy Text'}</button>
          <button type="button" class="btn" data-action="download-txt" ${!currentScramble ? 'disabled' : ''}>${isVi ? 'Tải file .txt' : 'Download .txt'}</button>
        </div>
      </div>

      <div class="card-box">
        <span class="setting-label">${isVi ? 'Nhập Scramble từ văn bản' : 'Import Scramble Notation'}</span>
        <textarea class="text-area" placeholder="VD: R U2 F' L D' B2 R2 U' F R' ..." data-ref="import-input"></textarea>
        <div class="setting-desc" data-ref="import-status"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary" data-action="apply-instant">${isVi ? 'Áp dụng ngay' : 'Apply Instant'}</button>
          <button type="button" class="btn" data-action="apply-animated">${isVi ? 'Chạy mô phỏng từng bước' : 'Animate Moves'}</button>
        </div>
      </div>

      <div class="card-box">
        <div class="setting-row">
          <span class="setting-label">${isVi ? 'Lưu trạng thái để giải tiếp' : 'Save In-Progress Solve'}</span>
          <span class="setting-desc">${signedIn ? '☁️ Cloud Sync' : '💾 Local (Guest)'}</span>
        </div>
        <div style="display:flex;gap:8px">
          <input type="text" class="text-input" placeholder="${isVi ? 'Tên gợi nhớ (VD: Đang giải F2L...)' : 'Note (e.g. Halfway F2L...)'}" data-ref="save-title" />
          <button type="button" class="btn btn-success" data-action="save-slot" ${!currentScramble && movesDone.length === 0 ? 'disabled' : ''}>
            ${isVi ? 'Lưu lại' : 'Save'}
          </button>
        </div>
        <div class="setting-desc" data-ref="save-feedback"></div>
        <div class="history-list" data-ref="saved-list">
          <div class="setting-desc">${isVi ? 'Đang tải danh sách...' : 'Loading saved slots...'}</div>
        </div>
      </div>
    </div>
  `;

  bindClose(ctx);

  ctx.card.querySelector('[data-action="go-cube-input"]')?.addEventListener('click', () => {
    ctx.openModal('cubeInput');
  });

  ctx.card.querySelector('[data-action="copy-scramble"]')?.addEventListener('click', () => {
    if (!currentScramble) return;
    void navigator.clipboard?.writeText(currentScramble);
    const btn = ctx.card.querySelector<HTMLButtonElement>('[data-action="copy-scramble"]');
    if (btn) btn.textContent = isVi ? 'Đã copy!' : 'Copied!';
  });

  ctx.card.querySelector('[data-action="download-txt"]')?.addEventListener('click', () => {
    if (!currentScramble) return;
    const content = [
      `CubeZero 3D Scramble Export`,
      `Date: ${new Date().toISOString()}`,
      `Scramble: ${currentScramble}`,
      `Moves Done (${movesDone.length}): ${movesDone.join(' ') || '(none)'}`,
      `Elapsed Time: ${formatTimeMs(elapsedMs)}`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cubezero-scramble-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  });

  const handleImport = (animated: boolean) => {
    const input = ctx.card.querySelector<HTMLTextAreaElement>('[data-ref="import-input"]')?.value ?? '';
    const statusEl = ctx.card.querySelector<HTMLElement>('[data-ref="import-status"]')!;
    const check = validateNotation(input);
    if (!check.ok) {
      statusEl.textContent = `❌ ${check.error}`;
      statusEl.style.color = 'var(--danger)';
      return;
    }
    ctx.closeModal();
    ctx.onImportScramble(check.normalized, animated);
  };

  ctx.card.querySelector('[data-action="apply-instant"]')?.addEventListener('click', () => handleImport(false));
  ctx.card.querySelector('[data-action="apply-animated"]')?.addEventListener('click', () => handleImport(true));

  const loadSlots = async () => {
    const listEl = ctx.card.querySelector<HTMLElement>('[data-ref="saved-list"]');
    if (!listEl) return;
    const slots = await ctx.cloud.listSavedScrambles();
    if (slots.length === 0) {
      listEl.innerHTML = `<div class="setting-desc">${isVi ? 'Chưa có slot nào được lưu.' : 'No saved scrambles yet.'}</div>`;
      return;
    }
    listEl.innerHTML = '';
    for (const slot of slots) {
      const row = document.createElement('div');
      row.className = 'history-row';
      row.innerHTML = `
        <div style="min-width:0">
          <div style="font-weight:700;font-size:13px">${slot.syncedToCloud ? '☁️ ' : '💾 '}${slot.title}</div>
          <div class="history-meta" style="word-break:break-word">${slot.scrambleNotation || '(Custom)'}</div>
          <div class="history-meta">${slot.movesDone.length} ${isVi ? 'bước đã xoay' : 'moves'} • ${formatTimeMs(slot.elapsedMs)}</div>
        </div>
        <div style="display:flex;gap:5px;flex-shrink:0">
          <button type="button" class="btn btn-primary" style="height:30px;font-size:12px" data-resume="${slot.id}">${isVi ? 'Giải tiếp' : 'Resume'}</button>
          <button type="button" class="btn btn-danger" style="height:30px;font-size:12px" data-del="${slot.id}">×</button>
        </div>
      `;
      row.querySelector('[data-resume]')?.addEventListener('click', () => {
        ctx.closeModal();
        ctx.onResumeSavedSlot(slot);
      });
      row.querySelector('[data-del]')?.addEventListener('click', async () => {
        await ctx.cloud.deleteSavedScramble(slot.id);
        void loadSlots();
      });
      listEl.appendChild(row);
    }
  };

  ctx.card.querySelector('[data-action="save-slot"]')?.addEventListener('click', async () => {
    const titleInput = ctx.card.querySelector<HTMLInputElement>('[data-ref="save-title"]');
    const feedback = ctx.card.querySelector<HTMLElement>('[data-ref="save-feedback"]')!;
    const title =
      titleInput?.value.trim() ||
      `Scramble ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const saved = await ctx.cloud.saveScrambleSlot({
      title,
      scrambleNotation: currentScramble,
      movesDone: [...movesDone],
      elapsedMs,
    });
    feedback.textContent = saved.syncedToCloud
      ? isVi
        ? '✅ Đã lưu lên Cloud Database!'
        : '✅ Saved to Cloud Database!'
      : isVi
        ? '✅ Đã lưu vào máy (Đăng nhập để đồng bộ Cloud)!'
        : '✅ Saved locally (Sign in for Cloud sync)!';
    if (titleInput) titleInput.value = '';
    void loadSlots();
  });

  void loadSlots();
}

/* ============================================================================
 * 4. CUSTOM BACKGROUND, EXPLODED VIEW & STICKERS / PICTURE CUBE MODAL
 * ============================================================================ */
function renderCustomizeModal(ctx: ModalContext): void {
  const isVi = ctx.settings.locale === 'vi';
  const app = ctx.appearance;

  const bgPresets: { id: BackgroundPresetId; label: string }[] = [
    { id: 'default', label: 'Default' },
    { id: 'space', label: 'Space' },
    { id: 'neon', label: 'Neon' },
    { id: 'carbon', label: 'Carbon' },
    { id: 'wood', label: 'Wood' },
  ];

  const colorEntries: { key: FaceColor; label: string }[] = [
    { key: 'W', label: isVi ? 'Trên (U)' : 'Up (U)' },
    { key: 'Y', label: isVi ? 'Dưới (D)' : 'Down (D)' },
    { key: 'G', label: isVi ? 'Trước (F)' : 'Front (F)' },
    { key: 'B', label: isVi ? 'Sau (B)' : 'Back (B)' },
    { key: 'R', label: isVi ? 'Phải (R)' : 'Right (R)' },
    { key: 'O', label: isVi ? 'Trái (L)' : 'Left (L)' },
  ];

  const faceKeys: FaceKey[] = ['U', 'F', 'R', 'D', 'B', 'L'];

  ctx.card.innerHTML = `
    ${headerHtml(isVi ? 'Tùy biến Ảnh nền, Sticker & Bung giãn 3D' : 'Customize Background, Stickers & Explode')}
    <div class="modal-body">
      <div class="card-box">
        <div class="setting-row">
          <span class="setting-label">${isVi ? 'Bung giãn khối (Exploded View)' : 'Exploded View Spread'}</span>
          <strong style="font-family:var(--font-mono);color:var(--accent)" data-ref="explode-val">${Math.round(ctx.explodeFactor * 100)}%</strong>
        </div>
        <input type="range" class="range-input" min="0" max="100" step="5" value="${Math.round(ctx.explodeFactor * 100)}" data-ref="explode-slider" />
      </div>

      <div class="card-box">
        <span class="setting-label">${isVi ? 'Ảnh nền (Background)' : 'Background Theme & Image'}</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${bgPresets
            .map(
              (p) =>
                `<button type="button" class="seg-btn ${app.bgPreset === p.id ? 'is-active' : ''}" data-bgpreset="${p.id}">${p.label}</button>`,
            )
            .join('')}
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px">
          <label class="btn btn-primary" style="cursor:pointer">
            ${isVi ? 'Tải ảnh nền từ máy' : 'Upload Background'}
            <input type="file" accept="image/*" hidden data-ref="bg-upload" />
          </label>
          ${
            app.bgImageDataUrl
              ? `<button type="button" class="btn btn-danger" data-action="clear-bg">${isVi ? 'Xóa ảnh nền' : 'Clear Image'}</button>`
              : ''
          }
        </div>
        <div class="setting-row">
          <span class="setting-desc">${isVi ? 'Làm mờ nền (Blur)' : 'Background Blur'}: <strong data-ref="blur-val">${app.bgBlurPx}px</strong></span>
          <input type="range" class="range-input" style="max-width:200px" min="0" max="20" step="1" value="${app.bgBlurPx}" data-ref="blur-slider" />
        </div>
        <div class="setting-row">
          <span class="setting-desc">${isVi ? 'Độ tối phủ (Dim)' : 'Background Dim'}: <strong data-ref="dim-val">${Math.round(app.bgDim * 100)}%</strong></span>
          <input type="range" class="range-input" style="max-width:200px" min="0" max="80" step="5" value="${Math.round(app.bgDim * 100)}" data-ref="dim-slider" />
        </div>
      </div>

      <div class="card-box">
        <div class="setting-row">
          <span class="setting-label">${isVi ? 'Màu Sticker 6 mặt' : '6-Face Sticker Colors'}</span>
          <button type="button" class="btn" style="height:28px;font-size:11.5px" data-action="reset-colors">${isVi ? 'Màu WCA chuẩn' : 'Reset WCA'}</button>
        </div>
        <div class="color-grid">
          ${colorEntries
            .map(
              (c) => `
            <label class="color-item">
              <span>${c.label}</span>
              <input type="color" value="${app.faceColors[c.key]}" data-fcolor="${c.key}" />
            </label>
          `,
            )
            .join('')}
        </div>
      </div>

      <div class="card-box">
        <span class="setting-label">${isVi ? 'Logo ô tâm & Dán ảnh 3×3 (Picture Cube)' : 'Center Logo & 3×3 Picture Cube'}</span>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <label class="btn" style="cursor:pointer">
            ${isVi ? 'Tải Logo ô tâm Trắng' : 'Upload Center Logo'}
            <input type="file" accept="image/*" hidden data-ref="logo-upload" />
          </label>
          ${
            app.centerLogoDataUrl
              ? `<button type="button" class="btn btn-danger" data-action="clear-logo">${isVi ? 'Xóa Logo' : 'Clear Logo'}</button>`
              : ''
          }
        </div>
        <div class="setting-desc">${isVi ? 'Dán ảnh chia đều 3×3 lên bất kỳ mặt nào:' : 'Upload a 3×3 sliced image onto any face:'}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${faceKeys
            .map(
              (fk) => `
            <label class="btn ${app.faceImages[fk] ? 'is-active' : ''}" style="cursor:pointer;height:30px;font-size:12px">
              ${isVi ? `Ảnh mặt ${fk}` : `Face ${fk}`} ${app.faceImages[fk] ? '✓' : ''}
              <input type="file" accept="image/*" hidden data-faceimg="${fk}" />
            </label>
          `,
            )
            .join('')}
          ${
            Object.keys(app.faceImages).length > 0
              ? `<button type="button" class="btn btn-danger" style="height:30px;font-size:12px" data-action="clear-face-imgs">${isVi ? 'Xóa hết ảnh mặt' : 'Clear Face Images'}</button>`
              : ''
          }
        </div>
      </div>
    </div>
  `;

  bindClose(ctx);

  const explodeSlider = ctx.card.querySelector<HTMLInputElement>('[data-ref="explode-slider"]');
  const explodeVal = ctx.card.querySelector<HTMLElement>('[data-ref="explode-val"]');
  explodeSlider?.addEventListener('input', () => {
    const pct = Number(explodeSlider.value);
    if (explodeVal) explodeVal.textContent = `${pct}%`;
    ctx.onExplodeChange(pct / 100);
  });

  ctx.card.querySelectorAll<HTMLButtonElement>('[data-bgpreset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ctx.onAppearanceChange({
        bgPreset: btn.dataset.bgpreset as BackgroundPresetId,
        bgImageDataUrl: null,
      });
      ctx.rerender();
    });
  });

  ctx.card.querySelector<HTMLInputElement>('[data-ref="bg-upload"]')?.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const dataUrl = await readImageAsResizedDataUrl(file, 1440);
    ctx.onAppearanceChange({ bgPreset: 'custom', bgImageDataUrl: dataUrl });
    ctx.rerender();
  });

  ctx.card.querySelector('[data-action="clear-bg"]')?.addEventListener('click', () => {
    ctx.onAppearanceChange({ bgPreset: 'default', bgImageDataUrl: null });
    ctx.rerender();
  });

  const blurSlider = ctx.card.querySelector<HTMLInputElement>('[data-ref="blur-slider"]');
  blurSlider?.addEventListener('input', () => {
    const px = Number(blurSlider.value);
    const el = ctx.card.querySelector('[data-ref="blur-val"]');
    if (el) el.textContent = `${px}px`;
    ctx.onAppearanceChange({ bgBlurPx: px });
  });

  const dimSlider = ctx.card.querySelector<HTMLInputElement>('[data-ref="dim-slider"]');
  dimSlider?.addEventListener('input', () => {
    const pct = Number(dimSlider.value);
    const el = ctx.card.querySelector('[data-ref="dim-val"]');
    if (el) el.textContent = `${pct}%`;
    ctx.onAppearanceChange({ bgDim: pct / 100 });
  });

  ctx.card.querySelectorAll<HTMLInputElement>('[data-fcolor]').forEach((input) => {
    input.addEventListener('input', () => {
      const k = input.dataset.fcolor as FaceColor;
      ctx.onAppearanceChange({
        faceColors: { ...ctx.appearance.faceColors, [k]: input.value },
      });
    });
  });

  ctx.card.querySelector('[data-action="reset-colors"]')?.addEventListener('click', () => {
    ctx.onAppearanceChange({ faceColors: { ...DEFAULT_WCA_COLORS } });
    ctx.rerender();
  });

  ctx.card.querySelector<HTMLInputElement>('[data-ref="logo-upload"]')?.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const dataUrl = await readImageAsResizedDataUrl(file, 320);
    ctx.onAppearanceChange({ centerLogoDataUrl: dataUrl });
    ctx.rerender();
  });

  ctx.card.querySelector('[data-action="clear-logo"]')?.addEventListener('click', () => {
    ctx.onAppearanceChange({ centerLogoDataUrl: null });
    ctx.rerender();
  });

  ctx.card.querySelectorAll<HTMLInputElement>('[data-faceimg]').forEach((input) => {
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      const fk = input.dataset.faceimg as FaceKey;
      const dataUrl = await readImageAsResizedDataUrl(file, 540);
      ctx.onAppearanceChange({
        faceImages: { ...ctx.appearance.faceImages, [fk]: dataUrl },
      });
      ctx.rerender();
    });
  });

  ctx.card.querySelector('[data-action="clear-face-imgs"]')?.addEventListener('click', () => {
    ctx.onAppearanceChange({ faceImages: {} });
    ctx.rerender();
  });
}

/* ============================================================================
 * 5. ONLINE 1V1 MATCHMAKING & RANK LEADERBOARD MODAL
 * ============================================================================ */
function renderOnlineModal(ctx: ModalContext): void {
  const isVi = ctx.settings.locale === 'vi';
  const profile = ctx.cloud.getProfile();
  const tier = getRankTier(profile.elo);
  const configured = isRealtimeConfigured();
  const mState = ctx.matchmaking.getState();

  ctx.card.innerHTML = `
    ${headerHtml(isVi ? 'Đấu Online 1v1 & Bảng Xếp Hạng Rank' : 'Online 1v1 Arena & Ranked Leaderboard')}
    <div class="modal-body">
      <div class="card-box">
        <div class="setting-row">
          <div>
            <div style="font-size:15px;font-weight:800">${profile.username} ${profile.isGuest ? '(Guest)' : ''}</div>
            <div class="setting-desc">${profile.wins}W - ${profile.losses}L • PB: ${profile.bestMs ? formatTimeMs(profile.bestMs) : '--'}</div>
          </div>
          <span class="rank-mini-pill" style="background:${tier.bg};color:${tier.color};border:1px solid ${tier.color};font-size:12.5px;padding:4px 10px">
            ${formatRankLabel(profile.elo, ctx.settings.locale)}
          </span>
        </div>
      </div>

      ${
        mState.phase === 'searching' || mState.phase === 'waiting_room'
          ? `<div class="status-banner">
              ${
                mState.phase === 'searching'
                  ? isVi
                    ? '🔍 Đang tìm đối thủ Ranked 1v1 trực tuyến...'
                    : '🔍 Searching for a Ranked 1v1 opponent...'
                  : isVi
                    ? `🚪 Phòng riêng: <strong>${mState.roomCode}</strong> — gửi mã này cho bạn bè để bắt đầu!`
                    : `🚪 Private Room: <strong>${mState.roomCode}</strong> — share this code to start!`
              }
              <button type="button" class="btn btn-danger" style="height:26px;margin-left:10px;font-size:11.5px" data-action="cancel-match">${isVi ? 'Hủy' : 'Cancel'}</button>
            </div>`
          : ''
      }

      <div class="card-box">
        <span class="setting-label">${isVi ? 'Ghép trận Online Realtime' : 'Realtime Online Matchmaking'}</span>
        ${
          !configured
            ? `<div class="setting-desc">${
                isVi
                  ? 'Máy chủ online hiện chưa sẵn sàng. Bạn có thể đấu thử ngay với Bot 1v1 bên dưới!'
                  : 'Online server is currently unavailable. You can play 1v1 against CubeBot right now!'
              }</div>`
            : ''
        }
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary" data-action="quick-ranked" ${!configured ? 'disabled' : ''}>
            ⚔️ ${isVi ? 'Ghép trận Rank 1v1' : 'Ranked Quick Match'}
          </button>
          <button type="button" class="btn" data-action="create-room" ${!configured ? 'disabled' : ''}>
            ${isVi ? 'Tạo phòng riêng' : 'Create Room'}
          </button>
        </div>
        <div style="display:flex;gap:6px;margin-top:4px">
          <input type="text" class="text-input" placeholder="${isVi ? 'Nhập mã phòng 6 ký tự...' : 'Enter 6-char room code...'}" maxlength="8" data-ref="room-code-input" />
          <button type="button" class="btn" data-action="join-room" ${!configured ? 'disabled' : ''}>${isVi ? 'Vào phòng' : 'Join'}</button>
        </div>
        <div class="setting-desc" style="color:var(--danger)" data-ref="online-err"></div>
      </div>

      <div class="card-box">
        <span class="setting-label">🤖 ${isVi ? 'Đấu thử 1v1 với AI Bot (Tính Rank ngay!)' : 'Instant 1v1 vs CubeBot (Live Mini-Cube + ELO!)'}</span>
        <div class="seg-control cols-3">
          <button type="button" class="btn" data-bot="1000">🥈 Silver (1000)</button>
          <button type="button" class="btn" data-bot="1250">🥇 Gold (1250)</button>
          <button type="button" class="btn" data-bot="1550">💎 Diamond (1550)</button>
        </div>
      </div>

      <div class="card-box">
        <span class="setting-label">🏆 ${isVi ? 'Bảng xếp hạng Top Server' : 'Global Rank Leaderboard'}</span>
        <div class="history-list" data-ref="leaderboard-list">
          <div class="setting-desc">${isVi ? 'Đang tải bảng xếp hạng...' : 'Loading leaderboard...'}</div>
        </div>
      </div>
    </div>
  `;

  bindClose(ctx);

  const errEl = ctx.card.querySelector<HTMLElement>('[data-ref="online-err"]')!;

  ctx.card.querySelector('[data-action="cancel-match"]')?.addEventListener('click', () => {
    ctx.matchmaking.leaveMatch();
    ctx.rerender();
  });

  ctx.card.querySelector('[data-action="quick-ranked"]')?.addEventListener('click', async () => {
    const res = await ctx.matchmaking.startRankedQuickMatch(profile);
    if (!res.ok && res.error) errEl.textContent = res.error;
    else ctx.rerender();
  });

  ctx.card.querySelector('[data-action="create-room"]')?.addEventListener('click', async () => {
    const res = await ctx.matchmaking.createPrivateRoom(profile);
    if (!res.ok && res.error) errEl.textContent = res.error;
    else ctx.rerender();
  });

  ctx.card.querySelector('[data-action="join-room"]')?.addEventListener('click', async () => {
    const code = ctx.card.querySelector<HTMLInputElement>('[data-ref="room-code-input"]')?.value ?? '';
    const res = await ctx.matchmaking.joinPrivateRoom(profile, code);
    if (!res.ok && res.error) errEl.textContent = res.error;
    else ctx.closeModal();
  });

  ctx.card.querySelectorAll<HTMLButtonElement>('[data-bot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const botElo = Number(btn.dataset.bot) || 1050;
      ctx.closeModal();
      ctx.matchmaking.startBotMatch(profile, botElo);
    });
  });

  void ctx.cloud.getLeaderboard(15).then((rows: UserProfile[]) => {
    const host = ctx.card.querySelector<HTMLElement>('[data-ref="leaderboard-list"]');
    if (!host) return;
    host.innerHTML = rows
      .map((u, idx) => {
        const t = getRankTier(u.elo);
        const isMe = u.id === profile.id;
        return `
        <div class="history-row" style="${isMe ? 'border-color:var(--accent);background:var(--accent-soft)' : ''}">
          <div>
            <strong>#${idx + 1} ${u.username}${isMe ? ' (Bạn)' : ''}</strong>
            <div class="history-meta">${u.wins}W / ${u.losses}L • PB: ${u.bestMs ? formatTimeMs(u.bestMs) : '--'}</div>
          </div>
          <span class="rank-mini-pill" style="background:${t.bg};color:${t.color}">${t.icon} ${u.elo}</span>
        </div>
      `;
      })
      .join('');
  });
}

/* ============================================================================
 * 6. ACCOUNT LOGIN / REGISTER MODAL
 * ============================================================================ */
function renderAccountModal(ctx: ModalContext): void {
  const isVi = ctx.settings.locale === 'vi';
  const profile = ctx.cloud.getProfile();
  const signedIn = ctx.cloud.isSignedIn();
  const configured = isFirebaseConfigured();
  const tier = getRankTier(profile.elo);

  ctx.card.innerHTML = `
    ${headerHtml(isVi ? 'Tài khoản' : 'Account')}
    <div class="modal-body">
      ${
        !configured
          ? `<div class="status-banner">${
              isVi
                ? 'Hệ thống tài khoản online hiện chưa sẵn sàng. Bạn vẫn có thể chơi ở chế độ Khách (Guest).'
                : 'Online accounts are currently unavailable. You can still play in Guest mode.'
            }</div>`
          : ''
      }
      ${
        signedIn
          ? `
        <div class="card-box">
          <div class="setting-row">
            <div>
              <strong style="font-size:16px">${profile.username}</strong>
              <div class="setting-desc">${profile.email}</div>
            </div>
            <span class="rank-mini-pill" style="background:${tier.bg};color:${tier.color}">${formatRankLabel(profile.elo, ctx.settings.locale)}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" data-action="sync-keys">${isVi ? 'Đồng bộ phím lên Cloud' : 'Sync Keybinds to Cloud'}</button>
            <button type="button" class="btn btn-danger" data-action="signout">${isVi ? 'Đăng xuất' : 'Sign Out'}</button>
          </div>
          <div class="setting-desc" data-ref="auth-msg"></div>
        </div>
      `
          : `
        <div class="card-box">
          <span class="setting-label">${isVi ? 'Đăng nhập (Username hoặc Email + Mật khẩu)' : 'Sign In (Username or Email + Password)'}</span>
          <input type="text" class="text-input" placeholder="${isVi ? 'Username hoặc Email' : 'Username or Email'}" data-ref="login-id" ${!configured ? 'disabled' : ''} />
          <input type="password" class="text-input" placeholder="${isVi ? 'Mật khẩu' : 'Password'}" data-ref="login-pw" ${!configured ? 'disabled' : ''} />
          <button type="button" class="btn btn-primary" data-action="signin" ${!configured ? 'disabled' : ''}>${isVi ? 'Đăng nhập' : 'Sign In'}</button>
        </div>

        <div class="card-box">
          <span class="setting-label">${isVi ? 'Tạo tài khoản mới' : 'Create Account'}</span>
          <input type="text" class="text-input" placeholder="Username (3-24 ký tự)" data-ref="reg-user" ${!configured ? 'disabled' : ''} />
          <input type="email" class="text-input" placeholder="Email" data-ref="reg-email" ${!configured ? 'disabled' : ''} />
          <input type="password" class="text-input" placeholder="${isVi ? 'Mật khẩu (>= 6 ký tự)' : 'Password (min 6 chars)'}" data-ref="reg-pw" ${!configured ? 'disabled' : ''} />
          <button type="button" class="btn btn-success" data-action="signup" ${!configured ? 'disabled' : ''}>${isVi ? 'Đăng ký tài khoản' : 'Sign Up'}</button>
        </div>
        <div class="setting-desc" data-ref="auth-msg"></div>
      `
      }
    </div>
  `;

  bindClose(ctx);

  const msgEl = ctx.card.querySelector<HTMLElement>('[data-ref="auth-msg"]');

  ctx.card.querySelector('[data-action="signin"]')?.addEventListener('click', async () => {
    const id = ctx.card.querySelector<HTMLInputElement>('[data-ref="login-id"]')?.value ?? '';
    const pw = ctx.card.querySelector<HTMLInputElement>('[data-ref="login-pw"]')?.value ?? '';
    const res = await ctx.cloud.signIn(id, pw);
    if (!res.ok) {
      if (msgEl) {
        msgEl.textContent = `❌ ${res.error}`;
        msgEl.style.color = 'var(--danger)';
      }
      return;
    }
    const cloudKeys = await ctx.cloud.fetchCloudKeybinds();
    if (cloudKeys) ctx.keymap.importOverrides(cloudKeys);
    ctx.rerender();
  });

  ctx.card.querySelector('[data-action="signup"]')?.addEventListener('click', async () => {
    const user = ctx.card.querySelector<HTMLInputElement>('[data-ref="reg-user"]')?.value ?? '';
    const email = ctx.card.querySelector<HTMLInputElement>('[data-ref="reg-email"]')?.value ?? '';
    const pw = ctx.card.querySelector<HTMLInputElement>('[data-ref="reg-pw"]')?.value ?? '';
    const res = await ctx.cloud.signUp(user, email, pw);
    if (!res.ok) {
      if (msgEl) {
        msgEl.textContent = `❌ ${res.error}`;
        msgEl.style.color = 'var(--danger)';
      }
      return;
    }
    if (res.needsEmailConfirm && msgEl) {
      msgEl.textContent = isVi
        ? '✅ Đã tạo tài khoản! Hãy kiểm tra email xác nhận để đăng nhập.'
        : '✅ Account created! Check your email to confirm before signing in.';
      msgEl.style.color = 'var(--success)';
      return;
    }
    ctx.rerender();
  });

  ctx.card.querySelector('[data-action="sync-keys"]')?.addEventListener('click', async () => {
    await ctx.cloud.syncKeybindsToCloud(ctx.keymap.exportOverrides());
    if (msgEl) {
      msgEl.textContent = isVi ? '✅ Đã đồng bộ bảng phím lên Cloud!' : '✅ Keybinds synced to Cloud!';
      msgEl.style.color = 'var(--success)';
    }
  });

  ctx.card.querySelector('[data-action="signout"]')?.addEventListener('click', async () => {
    await ctx.cloud.signOut();
    ctx.rerender();
  });
}

/* ============================================================================
 * 7. SOLVE HISTORY MODAL
 * ============================================================================ */
function renderHistoryModal(ctx: ModalContext): void {
  const dict = getDict(ctx.settings.locale);
  const records = ctx.timer.getRecords();
  const best = ctx.timer.getBestRecord();
  const ao5 = ctx.timer.getAo5();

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

  ctx.card.innerHTML = `
    ${headerHtml(dict.historyTitle)}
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

  bindClose(ctx);
  ctx.card.querySelector('[data-action="clear-history"]')?.addEventListener('click', () => {
    ctx.onClearHistory();
    ctx.rerender();
  });
}

/* ============================================================================
 * 8. MORE MENU MODAL ("Khác" — unified overflow menu for Desktop & Mobile)
 * ============================================================================ */
function renderMobileMenuModal(ctx: ModalContext): void {
  const dict = getDict(ctx.settings.locale);
  const s = ctx.settings;
  const isVi = s.locale === 'vi';

  ctx.card.innerHTML = `
    ${headerHtml(dict.more)}
    <div class="modal-body">
      <div class="setting-group">
        <span class="setting-label">${isVi ? 'Giải & Học Rubik' : 'Solve & Learn'}</span>
        <div class="menu-grid">
          <button type="button" class="btn btn-primary" data-act="real-timer">${ICONS.stopwatch} ${isVi ? 'Timer giải Rubik thật' : 'Real Cube Timer'}</button>
          <button type="button" class="btn btn-primary" data-act="live-hint">${ICONS.bulb} ${isVi ? 'Gợi ý giải khối hiện tại' : 'Live Solve Hint'}</button>
          <button type="button" class="btn btn-primary" data-go="cubeInput">${ICONS.scan} ${isVi ? 'Nhập màu / Chụp 6 mặt' : 'Color / Scan 6 Faces'}</button>
          <button type="button" class="btn" data-go="cfop">📐 ${isVi ? 'Bảng F2L • OLL • PLL' : 'CFOP (F2L/OLL/PLL)'}</button>
          <button type="button" class="btn" data-go="tutorial">${ICONS.book} ${dict.tutorial}</button>
          <button type="button" class="btn" data-go="notation">${ICONS.help} ${isVi ? 'Giải thích ký hiệu' : 'Notation Guide'}</button>
        </div>
      </div>

      <div class="setting-group">
        <span class="setting-label">${isVi ? 'Tiện ích & Cá nhân' : 'Tools & Profile'}</span>
        <div class="menu-grid">
          <button type="button" class="btn btn-primary" data-go="checkpoints">🚩 ${isVi ? `Checkpoint (${ctx.checkpoints.list().length})` : `Checkpoints (${ctx.checkpoints.list().length})`}</button>
          <button type="button" class="btn" data-go="scrambleIo">${ICONS.cloud} ${dict.scrambleIo}</button>
          <button type="button" class="btn" data-go="customize">${ICONS.palette} ${dict.customize}</button>
          <button type="button" class="btn" data-go="history">${ICONS.trophy} ${dict.history}</button>
          <button type="button" class="btn" data-go="account">${ICONS.user} ${dict.account}</button>
        </div>
      </div>

      <div class="setting-group">
        <span class="setting-label">${isVi ? 'Cài đặt & Chuyển nhanh' : 'Settings & Quick Toggles'}</span>
        <div class="menu-grid">
          <button type="button" class="btn" data-go="settings">${ICONS.settings} ${dict.settings}</button>
          <button type="button" class="btn ${s.keypadVisible ? 'is-active' : ''}" data-act="toggle-keypad">${ICONS.keypad} ${dict.keypadToggle}: ${s.keypadVisible ? 'ON' : 'OFF'}</button>
          <button type="button" class="btn" data-act="toggle-theme">${s.theme === 'dark' ? ICONS.sun : ICONS.moon} ${dict.themeToggle}</button>
          <button type="button" class="btn" data-act="toggle-lang">🌐 ${isVi ? 'Ngôn ngữ' : 'Language'}: ${s.locale.toUpperCase()}</button>
        </div>
      </div>
    </div>
  `;

  bindClose(ctx);
  ctx.card.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.openModal(btn.dataset.go as ModalKind));
  });
  ctx.card.querySelector('[data-act="real-timer"]')?.addEventListener('click', () => {
    ctx.closeModal();
    ctx.onOpenRealTimer();
  });
  ctx.card.querySelector('[data-act="live-hint"]')?.addEventListener('click', () => {
    ctx.closeModal();
    ctx.onOpenLiveHint();
  });
  ctx.card.querySelector('[data-act="toggle-keypad"]')?.addEventListener('click', () => {
    ctx.onSettingsChange({ keypadVisible: !s.keypadVisible });
    ctx.closeModal();
  });
  ctx.card.querySelector('[data-act="toggle-theme"]')?.addEventListener('click', () => {
    ctx.onSettingsChange({ theme: s.theme === 'dark' ? 'light' : 'dark' });
    ctx.rerender();
  });
  ctx.card.querySelector('[data-act="toggle-lang"]')?.addEventListener('click', () => {
    ctx.onSettingsChange({ locale: s.locale === 'vi' ? 'en' : 'vi' });
    ctx.rerender();
  });
}
