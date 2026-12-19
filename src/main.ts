import './styles/main.css';
import { CubeState, generateScramble } from './core/cubeState';
import { AdaptiveMoveQueue, type MoveSource } from './core/moveQueue';
import { getMoveSpec } from './core/moves';
import { SpeedcubeTimer } from './core/timer';
import type { MoveId } from './core/types';
import { AudioHaptics } from './input/audioHaptics';
import { KeyboardHandler } from './input/keyboardHandler';
import { KeymapStore } from './input/keymaps';
import { CubeScene } from './render/cubeScene';
import { AppUI, type AppSettings } from './ui/appUI';

const SETTINGS_STORAGE_KEY = 'cubezero.settings.v1';

function detectTouchPrimary(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    window.innerWidth <= 768 ||
    'ontouchstart' in window
  );
}

function loadSettings(): AppSettings {
  const isCompactOrTouch = detectTouchPrimary();
  const defaults: AppSettings = {
    theme: 'dark',
    locale: 'vi',
    speedMs: 80,
    cubeStyle: 'stickered',
    cameraMode: 'peek',
    keyPreset: 'notation',
    soundEnabled: true,
    hapticsEnabled: true,
    keypadVisible: isCompactOrTouch,
  };

  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...defaults,
      ...parsed,
      // Always default virtual keypad ON on mobile/compact screens on load
      keypadVisible: isCompactOrTouch ? true : (parsed.keypadVisible ?? false),
    };
  } catch {
    return defaults;
  }
}

function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

function bootstrap(): void {
  const root = document.getElementById('app');
  if (!root) return;

  let settings = loadSettings();
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.lang = settings.locale;

  const cubeState = new CubeState();
  const timer = new SpeedcubeTimer();
  const keymap = new KeymapStore(settings.keyPreset);
  const audio = new AudioHaptics();
  audio.setSoundEnabled(settings.soundEnabled);
  audio.setHapticsEnabled(settings.hapticsEnabled);

  let scene!: CubeScene;
  let ui!: AppUI;
  let keyboard!: KeyboardHandler;
  let wasSolvedBeforeMove = true;

  const moveQueue = new AdaptiveMoveQueue(
    {
      onTurnStart: (moveId: MoveId) => {
        scene.beginTurnAnimation(moveId, cubeState);
      },
      onTurnProgress: (moveId: MoveId, eased: number) => {
        scene.updateTurnAnimation(moveId, eased);
      },
      onTurnComplete: (moveId: MoveId, source: MoveSource) => {
        scene.finishTurnAnimation(moveId);
        cubeState.applyMove(moveId);

        // Check solved transition only when a scramble solve is active
        if (source === 'user' || source === 'undo' || source === 'redo') {
          const solvedNow = cubeState.isSolved();
          if (solvedNow && !wasSolvedBeforeMove && timer.getPhase() === 'running') {
            const result = timer.onCubeSolved(performance.now());
            if (result) {
              audio.playSolvedChime();
              ui.showSolvedToast(result.record, result.isNewPB);
              ui.updateStatsDisplay(result.record.timeMs, result.record.moves, result.record.tps);
            }
          }
          wasSolvedBeforeMove = solvedNow;
        }
      },
      onHistoryChange: () => {
        ui.updateHistoryControls(
          moveQueue.getMoveHistory(),
          moveQueue.canUndo(),
          moveQueue.canRedo(),
        );
      },
    },
    settings.speedMs,
  );

  const handleUserMove = (moveId: MoveId, fromKeyboard = false): void => {
    const spec = getMoveSpec(moveId);
    const now = performance.now();

    // Start/increment timer immediately on input (zero animation delay for accurate speedcubing timing)
    timer.onUserMove(spec.countsAsTurn, now);
    audio.playTurnClick(spec.category === 'rotation');

    moveQueue.enqueue(moveId, 'user');

    // Immediate same-tick render for zero-frame-lag perceived response!
    scene.renderNow();

    if (fromKeyboard && settings.keypadVisible) {
      ui.flashMoveButton(moveId);
    }

    ui.updateStatsDisplay(timer.getElapsedMs(now), timer.getTurnCount(), timer.getTps(now));
  };

  const handleScramble = (): void => {
    moveQueue.cancelAll();
    cubeState.reset();
    const scramble = generateScramble(20);
    cubeState.applyMoves(scramble.quarterMoves);
    scene.syncFromState(cubeState);
    scene.renderNow();

    wasSolvedBeforeMove = false;
    timer.armForScramble(scramble.notation);
    ui.updateScrambleBanner();
    ui.updateStatsDisplay(0, 0, 0);
    audio.playTurnClick(true);
  };

  const handleReset = (): void => {
    moveQueue.cancelAll();
    cubeState.reset();
    scene.syncFromState(cubeState);
    scene.renderNow();

    wasSolvedBeforeMove = true;
    timer.reset();
    ui.updateScrambleBanner();
    ui.updateStatsDisplay(0, 0, 0);
  };

  const handleUndo = (): void => {
    const inv = moveQueue.undo();
    if (inv) {
      audio.playTurnClick(false);
      scene.renderNow();
    }
  };

  const handleRedo = (): void => {
    const move = moveQueue.redo();
    if (move) {
      audio.playTurnClick(false);
      scene.renderNow();
    }
  };

  ui = new AppUI(root, settings, keymap, timer, {
    onMoveInput: (moveId) => handleUserMove(moveId, false),
    onScramble: handleScramble,
    onReset: handleReset,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onResetCamera: () => scene.cameraController.resetView(),
    onSettingsChange: (patch) => {
      settings = { ...settings, ...patch };
      saveSettings(settings);

      if (patch.speedMs !== undefined) {
        moveQueue.setBaseDurationMs(settings.speedMs);
      }
      if (patch.theme !== undefined) {
        scene.setTheme(settings.theme);
      }
      if (patch.cubeStyle !== undefined) {
        moveQueue.flushAll();
        scene.setVisualStyle(settings.cubeStyle, cubeState);
      }
      if (patch.cameraMode !== undefined) {
        scene.cameraController.setMode(settings.cameraMode);
      }
      if (patch.keyPreset !== undefined) {
        keymap.setPreset(settings.keyPreset);
      }
      if (patch.soundEnabled !== undefined) {
        audio.setSoundEnabled(settings.soundEnabled);
      }
      if (patch.hapticsEnabled !== undefined) {
        audio.setHapticsEnabled(settings.hapticsEnabled);
      }

      ui.updateSettings(settings);
      // Force resize calculation when virtual keypad visibility toggles
      if (patch.keypadVisible !== undefined) {
        requestAnimationFrame(() => {
          const rect = ui.canvasHost.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) scene.resize(rect.width, rect.height);
        });
      }
    },
    onStartRebind: (moveId, done) => {
      keyboard.startCapture((combo) => {
        if (combo) {
          keymap.setCustomBinding(moveId, combo);
        }
        done(combo);
      });
    },
    onResetBindings: () => {
      keymap.resetPresetBindings();
    },
    onClearHistory: () => {
      timer.clearRecords();
      ui.updateStatsDisplay(timer.getElapsedMs(), timer.getTurnCount(), timer.getTps());
    },
  });

  scene = new CubeScene(ui.canvasHost, cubeState);
  scene.setTheme(settings.theme);
  scene.setVisualStyle(settings.cubeStyle, cubeState);
  scene.cameraController.setMode(settings.cameraMode);

  keyboard = new KeyboardHandler(keymap, {
    onMove: (moveId) => handleUserMove(moveId, true),
    onUndo: handleUndo,
    onRedo: handleRedo,
    onScramble: () => {
      ui.hideSolvedToast();
      handleScramble();
    },
    onReset: () => {
      ui.hideSolvedToast();
      handleReset();
    },
    isModalOpen: () => ui.isModalOpen(),
  });

  ui.updateScrambleBanner();
  ui.updateHistoryControls([], false, false);

  // High-refresh animation & HUD loop
  let lastFrameTime = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(50, Math.max(0, now - lastFrameTime));
    lastFrameTime = now;

    if (moveQueue.tick(dt)) {
      scene.markDirty();
    }
    scene.renderIfNeeded(dt);

    if (timer.getPhase() === 'running') {
      ui.updateStatsDisplay(timer.getElapsedMs(now), timer.getTurnCount(), timer.getTps(now));
    }

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  // Register lightweight PWA service worker in production
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

bootstrap();
