import './styles/main.css';
import { CloudService } from './cloud/cloudService';
import { MatchmakingManager } from './cloud/matchmaking';
import { CheckpointStore, type CubeCheckpoint } from './core/checkpoints';
import { CubeState, generateScramble } from './core/cubeState';
import { computeLiveSolveHint } from './core/liveHint';
import { AdaptiveMoveQueue, type MoveSource } from './core/moveQueue';
import { getMoveSpec, mapViewRelativeMove, parseNotation } from './core/moves';
import { SmashPenaltyTracker } from './core/smashPenalty';
import { SpeedcubeTimer, type TimerSnapshot } from './core/timer';
import type { ActionId, CustomAppearance, MoveId, SavedScrambleSlot } from './core/types';
import { AudioHaptics } from './input/audioHaptics';
import { KeyboardHandler } from './input/keyboardHandler';
import { KeymapStore } from './input/keymaps';
import { CubePointerInteraction } from './render/cubeInteraction';
import { CubeScene, DEFAULT_WCA_COLORS } from './render/cubeScene';
import { BEGINNER_STEPS, getStepSetupMoves } from './tutorial/beginnerGuide';
import {
  getCfopMoves,
  getCfopSetupMoves,
  type CfopAlgorithm,
} from './tutorial/cfopAlgorithms';
import { TutorialPracticeSession } from './tutorial/practiceSession';
import { AppUI, type LiveHintDockState } from './ui/appUI';
import type { AppSettings } from './ui/modals';

const SETTINGS_STORAGE_KEY = 'cubezero.settings.v2';
const APPEARANCE_STORAGE_KEY = 'cubezero.appearance.v1';

function detectTouchPrimary(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    window.innerWidth <= 820 ||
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
    cameraMode: 'orbit',
    dynamicAxis: true,
    mouseCubeEnabled: true,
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
    // ignore
  }
}

function createDefaultAppearance(): CustomAppearance {
  return {
    bgPreset: 'default',
    bgImageDataUrl: null,
    bgBlurPx: 4,
    bgDim: 0.35,
    faceColors: { ...DEFAULT_WCA_COLORS },
    faceImages: {},
    centerLogoDataUrl: null,
  };
}

function loadAppearance(): CustomAppearance {
  const defaults = createDefaultAppearance();
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CustomAppearance>;
    return {
      ...defaults,
      ...parsed,
      faceColors: { ...DEFAULT_WCA_COLORS, ...(parsed.faceColors ?? {}) },
      faceImages: { ...(parsed.faceImages ?? {}) },
    };
  } catch {
    return defaults;
  }
}

function saveAppearance(app: CustomAppearance): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(app));
  } catch {
    // Storage quota exceeded on very large uploaded images: keep in memory for current session
  }
}

function bootstrap(): void {
  const root = document.getElementById('app');
  if (!root) return;

  let settings = loadSettings();
  let appearance = loadAppearance();
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.lang = settings.locale;

  const cubeState = new CubeState();
  const timer = new SpeedcubeTimer();
  const smashPenalty = new SmashPenaltyTracker();
  const checkpoints = new CheckpointStore();
  const keymap = new KeymapStore(settings.keyPreset);
  const audio = new AudioHaptics();
  audio.setSoundEnabled(settings.soundEnabled);
  audio.setHapticsEnabled(settings.hapticsEnabled);

  let scene!: CubeScene;
  let interaction!: CubePointerInteraction;
  let ui!: AppUI;
  let keyboard!: KeyboardHandler;
  let wasSolvedBeforeMove = true;

  // Interactive 7-step tutorial & CFOP practice session state
  const tutorialSession = new TutorialPracticeSession();
  let activeCfopPracticeAlg: CfopAlgorithm | null = null;
  let tutorialAutoTimer: number | null = null;

  interface SuspendedSolveSnapshot {
    cubeState: CubeState;
    timerSnapshot: TimerSnapshot;
    moveHistory: MoveId[];
    wasSolvedBeforeMove: boolean;
    liveHintWasActive: boolean;
  }
  let suspendedSolve: SuspendedSolveSnapshot | null = null;

  // Live guided solver state for current scramble
  let liveHintState: LiveHintDockState = {
    active: false,
    hint: null,
    cursor: 0,
    autoRunning: false,
  };
  let liveHintAutoTimer: number | null = null;

  const cloud = new CloudService((profile) => {
    ui?.updateProfileBadge(profile);
  });

  const matchmaking = new MatchmakingManager({
    onStateChange: (mState) => {
      ui?.updateMatchHud(mState);
    },
    onStartRace: (scrambleNotation) => {
      stopTutorial();
      applyScrambleNotation(scrambleNotation, false);
    },
    onMatchFinished: (result) => {
      audio.playSolvedChime();
      void cloud.applyRankedMatchResult(result.won, result.eloDelta, result.myTimeMs);
    },
  });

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

        if (source === 'user' || source === 'undo' || source === 'redo') {
          const solvedNow = cubeState.isSolved();
          if (solvedNow && !wasSolvedBeforeMove && timer.getPhase() === 'running') {
            const result = timer.onCubeSolved(performance.now());
            if (result) {
              audio.playSolvedChime();
              void cloud.syncSolveRecord(result.record);

              if (matchmaking.isPlaying()) {
                matchmaking.reportMySolve(result.record.timeMs);
              } else {
                ui.showSolvedToast(result.record, result.isNewPB);
              }
              ui.updateStatsDisplay(result.record.timeMs, result.record.moves, result.record.tps);
            }
          }
          wasSolvedBeforeMove = solvedNow;

          // Keep Live Guided Hint synchronized with every completed move!
          if (liveHintState.active && liveHintState.hint) {
            const expected = liveHintState.hint.moves[liveHintState.cursor];
            if (expected === moveId) {
              liveHintState.cursor += 1;
              if (liveHintState.cursor >= liveHintState.hint.moves.length) {
                stopLiveHintAuto();
                liveHintState.hint = computeLiveSolveHint(cubeState);
                liveHintState.cursor = 0;
              }
            } else {
              stopLiveHintAuto();
              liveHintState.hint = computeLiveSolveHint(cubeState);
              liveHintState.cursor = 0;
            }
            ui.updateLiveHintDock(liveHintState);
          }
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

  const stopLiveHintAuto = (): void => {
    if (liveHintAutoTimer !== null) {
      window.clearInterval(liveHintAutoTimer);
      liveHintAutoTimer = null;
    }
    liveHintState.autoRunning = false;
  };

  const stopLiveHint = (): void => {
    stopLiveHintAuto();
    if (liveHintState.active) {
      liveHintState = { active: false, hint: null, cursor: 0, autoRunning: false };
      ui.updateLiveHintDock(liveHintState);
    }
  };

  const refreshLiveHint = (): void => {
    stopLiveHintAuto();
    moveQueue.flushAll();
    liveHintState = {
      active: true,
      hint: computeLiveSolveHint(cubeState),
      cursor: 0,
      autoRunning: false,
    };
    ui.updateLiveHintDock(liveHintState);
  };

  const toggleLiveHint = (): void => {
    if (scene.isSmashed() || matchmaking.isPlaying()) return;
    if (liveHintState.active) {
      stopLiveHint();
      return;
    }
    stopTutorial();
    refreshLiveHint();
  };

  const runLiveHintSingleStep = (): void => {
    if (!liveHintState.active || !liveHintState.hint || liveHintState.hint.solved) return;
    const nextMove = liveHintState.hint.moves[liveHintState.cursor];
    if (!nextMove) {
      refreshLiveHint();
      return;
    }
    executePhysicalMove(nextMove, false, nextMove);
  };

  const toggleLiveHintRunSubstep = (): void => {
    if (!liveHintState.active || !liveHintState.hint || liveHintState.hint.solved) return;
    if (liveHintAutoTimer !== null) {
      stopLiveHintAuto();
      ui.updateLiveHintDock(liveHintState);
      return;
    }
    liveHintState.autoRunning = true;
    ui.updateLiveHintDock(liveHintState);
    runLiveHintSingleStep();
    liveHintAutoTimer = window.setInterval(() => {
      if (!liveHintState.active || !liveHintState.hint || liveHintState.hint.solved) {
        stopLiveHintAuto();
        ui.updateLiveHintDock(liveHintState);
        return;
      }
      runLiveHintSingleStep();
    }, 320);
  };

  const stopTutorialAuto = (): void => {
    if (tutorialAutoTimer !== null) {
      window.clearInterval(tutorialAutoTimer);
      tutorialAutoTimer = null;
    }
  };

  const captureSuspendedSolveIfNeeded = (): void => {
    if (suspendedSolve !== null) return;
    moveQueue.flushAll();
    const now = performance.now();
    suspendedSolve = {
      cubeState: cubeState.clone(),
      timerSnapshot: timer.captureSnapshot(now),
      moveHistory: [...moveQueue.getMoveHistory()],
      wasSolvedBeforeMove,
      liveHintWasActive: liveHintState.active,
    };
  };

  const restoreSuspendedSolve = (): void => {
    const saved = suspendedSolve;
    suspendedSolve = null;
    if (!saved) return;

    const now = performance.now();
    moveQueue.cancelAll();
    cubeState.cubies = saved.cubeState.clone().cubies;
    scene.syncFromState(cubeState);
    scene.renderNow();

    moveQueue.restoreHistory(saved.moveHistory);
    timer.restoreSnapshot(saved.timerSnapshot, now);
    wasSolvedBeforeMove = saved.wasSolvedBeforeMove;

    ui.updateScrambleBanner();
    ui.updateStatsDisplay(timer.getElapsedMs(now), timer.getTurnCount(), timer.getTps(now));
    audio.playTurnClick(true);

    if (saved.liveHintWasActive) {
      refreshLiveHint();
    }
  };

  const stopTutorial = (restoreSavedSolve = false): void => {
    stopTutorialAuto();
    activeCfopPracticeAlg = null;
    if (tutorialSession.isActive()) {
      ui.updateTutorialDock(tutorialSession.stop(), false);
    }
    if (restoreSavedSolve) {
      restoreSuspendedSolve();
    } else {
      suspendedSolve = null;
    }
  };

  const executePhysicalMove = (
    physicalMove: MoveId,
    fromKeyboard = false,
    logicalDisplayMove?: MoveId,
  ): void => {
    if (scene.isSmashed()) return;

    // Interactive Tutorial practice checking with strict lock-on-wrong-move!
    if (tutorialSession.isActive()) {
      const verdict = tutorialSession.evaluateMove(physicalMove, logicalDisplayMove);
      if (verdict === 'blocked') {
        audio.playWrongTone();
        ui.nudgeTutorialDockShake();
        return;
      }
      if (verdict === 'wrong') {
        stopTutorialAuto();
        audio.playWrongTone();
        ui.updateTutorialDock(tutorialSession.getSnapshot(), suspendedSolve !== null);
        ui.nudgeTutorialDockShake();
      } else if (verdict === 'correct') {
        const snap = tutorialSession.getSnapshot();
        if (snap.completed) {
          stopTutorialAuto();
          audio.playSolvedChime();
        }
        ui.updateTutorialDock(snap, suspendedSolve !== null);
      }
    }

    const spec = getMoveSpec(physicalMove);
    const now = performance.now();

    timer.onUserMove(spec.countsAsTurn, now);
    audio.playTurnClick(spec.category === 'rotation');

    moveQueue.enqueue(physicalMove, 'user');
    scene.renderNow();

    if (matchmaking.isPlaying()) {
      matchmaking.sendMyMove(physicalMove);
    }

    if (fromKeyboard) {
      ui.flashMoveButton(logicalDisplayMove ?? physicalMove);
    }

    ui.updateStatsDisplay(timer.getElapsedMs(now), timer.getTurnCount(), timer.getTps(now));
  };

  /** Dispatches a logical user move (mapped through Dynamic View Axis when enabled). */
  const handleLogicalUserMove = (logicalMove: MoveId, fromKeyboard = false): void => {
    const physicalMove = settings.dynamicAxis
      ? mapViewRelativeMove(logicalMove, scene.cameraController.getSnappedBasis())
      : logicalMove;
    executePhysicalMove(physicalMove, fromKeyboard, logicalMove);
  };

  const applyScrambleNotation = (notation: string, animated: boolean): void => {
    if (scene.isSmashed()) return;
    const moves = parseNotation(notation);
    moveQueue.cancelAll();
    cubeState.reset();

    if (animated) {
      scene.syncFromState(cubeState);
      scene.renderNow();
      wasSolvedBeforeMove = false;
      for (const m of moves) {
        moveQueue.enqueue(m, 'scramble');
      }
    } else {
      cubeState.applyMoves(moves);
      scene.syncFromState(cubeState);
      scene.renderNow();
      wasSolvedBeforeMove = false;
    }

    timer.armForScramble(notation);
    ui.updateScrambleBanner();
    ui.updateStatsDisplay(0, 0, 0);
    audio.playTurnClick(true);
    if (liveHintState.active && !animated) {
      refreshLiveHint();
    }
  };

  const handleScramble = (): void => {
    if (scene.isSmashed()) return;
    stopTutorial();
    if (matchmaking.isActive()) matchmaking.leaveMatch();
    const scramble = generateScramble(20);
    applyScrambleNotation(scramble.notation, false);
  };

  const handleReset = (): void => {
    if (scene.isSmashed()) return;
    stopTutorial();
    stopLiveHint();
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
    if (scene.isSmashed()) return;
    const inv = moveQueue.undo();
    if (inv) {
      if (tutorialSession.isActive()) {
        stopTutorialAuto();
        ui.updateTutorialDock(tutorialSession.onUndo(), suspendedSolve !== null);
      }
      audio.playTurnClick(false);
      scene.renderNow();
    }
  };

  const handleRedo = (): void => {
    if (scene.isSmashed()) return;
    if (tutorialSession.isLocked()) {
      audio.playWrongTone();
      ui.nudgeTutorialDockShake();
      return;
    }
    const move = moveQueue.redo();
    if (move) {
      if (tutorialSession.isActive()) {
        stopTutorialAuto();
        const res = tutorialSession.onRedo(move);
        if (res === 'wrong') {
          audio.playWrongTone();
          ui.nudgeTutorialDockShake();
        }
        ui.updateTutorialDock(tutorialSession.getSnapshot(), suspendedSolve !== null);
      }
      audio.playTurnClick(false);
      scene.renderNow();
    }
  };

  const syncSmashHud = (): void => {
    const isSmashed = scene.getPhysicsPhase() === 'smashed';
    const prog = scene.getManualAssemblyProgress();
    ui.updateSmashState(isSmashed, prog.assembled, prog.total, smashPenalty.getSnapshot());
  };

  const handleSmashTrigger = (): void => {
    if (scene.getPhysicsPhase() !== 'normal') return;
    stopTutorial();
    stopLiveHint();
    moveQueue.flushAll();
    smashPenalty.recordSmash();
    audio.playSmashSound();
    scene.smash();
    syncSmashHud();
  };

  const handleAutoReassemble = (): void => {
    if (scene.getPhysicsPhase() !== 'smashed') return;
    if (!smashPenalty.getSnapshot().canAutoReassemble) return;
    audio.playReassembleSound();
    smashPenalty.markReassembled();
    scene.reassemble();
  };

  const handlePickScatteredCubie = (cubieId: number): void => {
    const res = scene.snapSingleCubie(cubieId);
    if (!res.snapped) return;
    audio.playTurnClick(false);
    if (res.allDone) {
      smashPenalty.markReassembled();
      audio.playSolvedChime();
    }
    syncSmashHud();
  };

  const startTutorialStep = (stepIndex: number): void => {
    if (scene.isSmashed()) return;
    stopLiveHint();
    stopTutorialAuto();
    if (matchmaking.isActive()) matchmaking.leaveMatch();
    activeCfopPracticeAlg = null;

    const step = BEGINNER_STEPS[stepIndex];
    const setupMoves = getStepSetupMoves(step);

    moveQueue.cancelAll();
    cubeState.reset();
    cubeState.applyMoves(setupMoves);
    scene.syncFromState(cubeState);
    scene.cameraController.resetView();
    scene.renderNow();

    wasSolvedBeforeMove = false;
    timer.reset();
    ui.updateScrambleBanner();
    ui.updateStatsDisplay(0, 0, 0);

    ui.updateTutorialDock(tutorialSession.start(stepIndex), suspendedSolve !== null);
  };

  const startCfopPractice = (alg: CfopAlgorithm, autoRun = false): void => {
    if (scene.isSmashed()) return;
    // Save active scramble, cube state, move history & timer before entering formula practice
    captureSuspendedSolveIfNeeded();
    stopLiveHint();
    stopTutorialAuto();
    if (matchmaking.isActive()) matchmaking.leaveMatch();
    activeCfopPracticeAlg = alg;

    moveQueue.cancelAll();
    cubeState.reset();
    // Standard CFOP orientation: Yellow on Top (U), White on Bottom (D)
    cubeState.applyMoves(parseNotation('x2'));
    cubeState.applyMoves(getCfopSetupMoves(alg));
    scene.syncFromState(cubeState);
    scene.cameraController.resetView();
    scene.renderNow();

    wasSolvedBeforeMove = false;
    timer.reset();
    ui.updateScrambleBanner();
    ui.updateStatsDisplay(0, 0, 0);

    ui.updateTutorialDock(
      tutorialSession.startCustom({
        id: alg.id,
        titleVi: `📐 ${alg.name} — ${alg.nicknameVi}`,
        titleEn: `📐 ${alg.name} — ${alg.nicknameEn}`,
        goalVi: alg.tipVi,
        goalEn: alg.tipEn,
        moves: getCfopMoves(alg),
      }),
      suspendedSolve !== null,
    );

    if (autoRun) {
      toggleTutorialAutoPlay();
    }
  };

  const runCfopAlgorithm = (alg: CfopAlgorithm): void => {
    if (scene.isSmashed()) return;
    stopTutorial();
    const moves = getCfopMoves(alg);
    for (const m of moves) {
      moveQueue.enqueue(m, 'user');
    }
    audio.playTurnClick(false);
    scene.renderNow();
  };

  const runOneTutorialDemoStep = (): void => {
    const expected = tutorialSession.getExpectedMove();
    if (!expected) return;
    executePhysicalMove(expected, false, expected);
  };

  const toggleTutorialAutoPlay = (): void => {
    if (tutorialSession.isLocked()) {
      audio.playWrongTone();
      ui.nudgeTutorialDockShake();
      return;
    }
    if (tutorialAutoTimer !== null) {
      stopTutorialAuto();
      return;
    }
    runOneTutorialDemoStep();
    tutorialAutoTimer = window.setInterval(() => {
      if (!tutorialSession.getExpectedMove()) {
        stopTutorialAuto();
        return;
      }
      runOneTutorialDemoStep();
    }, 520);
  };

  const handleResumeSavedSlot = (slot: SavedScrambleSlot): void => {
    if (scene.isSmashed()) return;
    stopTutorial();
    moveQueue.cancelAll();
    cubeState.reset();
    if (slot.scrambleNotation) {
      try {
        cubeState.applyMoves(parseNotation(slot.scrambleNotation));
      } catch {
        // ignore invalid saved scramble
      }
    }
    if (slot.movesDone.length > 0) {
      cubeState.applyMoves(slot.movesDone);
    }
    scene.syncFromState(cubeState);
    scene.renderNow();

    wasSolvedBeforeMove = cubeState.isSolved();
    timer.resumeFromSaved(slot.scrambleNotation, slot.elapsedMs, slot.movesDone.length);
    ui.updateScrambleBanner();
    ui.updateStatsDisplay(slot.elapsedMs, slot.movesDone.length, timer.getTps());
  };

  const handleAction = (action: ActionId): void => {
    switch (action) {
      case 'act:scramble':
        ui.hideSolvedToast();
        handleScramble();
        break;
      case 'act:reset':
        ui.hideSolvedToast();
        handleReset();
        break;
      case 'act:undo':
        handleUndo();
        break;
      case 'act:redo':
        handleRedo();
        break;
      case 'act:smash':
        handleSmashTrigger();
        break;
      case 'act:resetCamera':
        scene.cameraController.resetView();
        break;
    }
  };

  const handleCreateCheckpoint = (name: string): CubeCheckpoint | null => {
    if (scene.isSmashed()) return null;
    moveQueue.flushAll();
    const cp = checkpoints.create(cubeState, {
      name,
      scrambleNotation: timer.getCurrentScramble(),
      elapsedMs: timer.getElapsedMs(),
      movesCount: timer.getTurnCount(),
    });
    audio.playTurnClick(true);
    return cp;
  };

  const handleRestoreCheckpoint = (cp: CubeCheckpoint): void => {
    if (scene.isSmashed()) return;
    stopTutorial();
    if (matchmaking.isActive()) matchmaking.leaveMatch();

    moveQueue.cancelAll();
    const restored = checkpoints.toCubeState(cp);
    cubeState.cubies = restored.cubies;
    scene.syncFromState(cubeState);
    scene.renderNow();

    wasSolvedBeforeMove = cubeState.isSolved();
    if (cp.scrambleNotation) {
      timer.resumeFromSaved(cp.scrambleNotation, cp.elapsedMs, cp.movesCount);
    } else if (wasSolvedBeforeMove) {
      timer.reset();
    } else {
      timer.resumeFromSaved(
        settings.locale === 'vi' ? `(Checkpoint: ${cp.name})` : `(Checkpoint: ${cp.name})`,
        cp.elapsedMs,
        cp.movesCount,
      );
    }

    ui.updateScrambleBanner();
    ui.updateStatsDisplay(timer.getElapsedMs(), timer.getTurnCount(), timer.getTps());
    audio.playTurnClick(false);

    if (liveHintState.active) {
      refreshLiveHint();
    }
  };

  ui = new AppUI(root, settings, appearance, keymap, timer, cloud, matchmaking, checkpoints, {
    onMoveInput: (moveId) => handleLogicalUserMove(moveId, false),
    onScramble: handleScramble,
    onReset: handleReset,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onSmashTrigger: handleSmashTrigger,
    onAutoReassemble: handleAutoReassemble,
    onToggleLiveHint: toggleLiveHint,
    onLiveHintStep: runLiveHintSingleStep,
    onLiveHintRunSubstep: toggleLiveHintRunSubstep,
    onLiveHintRefresh: refreshLiveHint,
    onLiveHintClose: stopLiveHint,
    onResetCamera: () => scene.cameraController.resetView(),
    onSettingsChange: (patch) => {
      settings = { ...settings, ...patch };
      saveSettings(settings);

      if (patch.speedMs !== undefined) moveQueue.setBaseDurationMs(settings.speedMs);
      if (patch.theme !== undefined) scene.setTheme(settings.theme);
      if (patch.cubeStyle !== undefined) {
        moveQueue.flushAll();
        scene.setVisualStyle(settings.cubeStyle, cubeState);
      }
      if (patch.cameraMode !== undefined) scene.cameraController.setMode(settings.cameraMode);
      if (patch.dynamicAxis !== undefined) interaction.setDynamicAxis(settings.dynamicAxis);
      if (patch.mouseCubeEnabled !== undefined) interaction.setEnabled(settings.mouseCubeEnabled);
      if (patch.keyPreset !== undefined) keymap.setPreset(settings.keyPreset);
      if (patch.soundEnabled !== undefined) audio.setSoundEnabled(settings.soundEnabled);
      if (patch.hapticsEnabled !== undefined) audio.setHapticsEnabled(settings.hapticsEnabled);

      ui.updateSettings(settings);
      if (patch.keypadVisible !== undefined) {
        requestAnimationFrame(() => {
          const rect = ui.canvasHost.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) scene.resize(rect.width, rect.height);
        });
      }
    },
    onAppearanceChange: (patch) => {
      appearance = { ...appearance, ...patch };
      saveAppearance(appearance);
      ui.updateAppearance(appearance);
      moveQueue.flushAll();
      void scene.applyCustomAppearance(appearance, cubeState);
    },
    onResetAppearance: () => {
      appearance = createDefaultAppearance();
      saveAppearance(appearance);
      ui.updateAppearance(appearance);
      void scene.applyCustomAppearance(appearance, cubeState);
    },
    onExplodeChange: (factor) => {
      moveQueue.flushAll();
      scene.setExplodeFactor(factor, cubeState);
      ui.setExplodeFactorDisplay(factor);
    },
    onStartRebind: (id, done) => {
      keyboard.startCapture((combo) => {
        if (combo) {
          keymap.setCustomBinding(id, combo);
          void cloud.syncKeybindsToCloud(keymap.exportOverrides());
        }
        done(combo);
      });
    },
    onClearBinding: (id) => {
      keymap.setCustomBinding(id, null);
      void cloud.syncKeybindsToCloud(keymap.exportOverrides());
    },
    onResetBindings: () => {
      keymap.resetPresetBindings();
      void cloud.syncKeybindsToCloud(keymap.exportOverrides());
    },
    onImportScramble: (notation, animated) => {
      stopTutorial();
      applyScrambleNotation(notation, animated);
    },
    onResumeSavedSlot: handleResumeSavedSlot,
    onStartTutorialStep: startTutorialStep,
    onPracticeCfopAlgorithm: startCfopPractice,
    onRunCfopAlgorithm: runCfopAlgorithm,
    onTutorialDemoStep: runOneTutorialDemoStep,
    onTutorialAutoPlay: toggleTutorialAutoPlay,
    onTutorialResetCase: () => {
      if (activeCfopPracticeAlg) startCfopPractice(activeCfopPracticeAlg);
      else startTutorialStep(tutorialSession.getSnapshot().stepIndex);
    },
    onTutorialExit: () => stopTutorial(true),
    onClearHistory: () => {
      timer.clearRecords();
      ui.updateStatsDisplay(timer.getElapsedMs(), timer.getTurnCount(), timer.getTps());
    },
    getMoveHistory: () => moveQueue.getMoveHistory(),
    getCurrentCubeState: () => {
      moveQueue.flushAll();
      return cubeState.clone();
    },
    onApplyImportedCubeState: (importedState, openLiveHint) => {
      if (scene.isSmashed()) return;
      stopTutorial();
      if (matchmaking.isActive()) matchmaking.leaveMatch();
      moveQueue.cancelAll();
      cubeState.cubies = importedState.clone().cubies;
      scene.syncFromState(cubeState);
      scene.cameraController.resetView();
      scene.renderNow();

      wasSolvedBeforeMove = cubeState.isSolved();
      timer.armForScramble(settings.locale === 'vi' ? '(Nhập từ khối Rubik thực tế)' : '(Imported Physical Cube)');
      ui.updateScrambleBanner();
      ui.updateStatsDisplay(0, 0, 0);
      audio.playTurnClick(true);

      if (openLiveHint) {
        refreshLiveHint();
      } else if (liveHintState.active) {
        refreshLiveHint();
      }
    },
    onCreateCheckpoint: handleCreateCheckpoint,
    onRestoreCheckpoint: handleRestoreCheckpoint,
    onRealTimerBeep: (kind) => {
      if (kind === 'ready') audio.playTurnClick(true);
      else audio.playSolvedChime();
    },
  });

  scene = new CubeScene(ui.canvasHost, cubeState, {
    onBasisChange: (basis) => ui.updateViewBasis(basis),
    onSmashPhaseChange: (phase, assembled, total) => {
      if (phase === 'normal') {
        smashPenalty.markReassembled();
      }
      ui.updateSmashState(phase === 'smashed', assembled, total, smashPenalty.getSnapshot());
    },
  });
  scene.setTheme(settings.theme);
  scene.setVisualStyle(settings.cubeStyle, cubeState);
  scene.cameraController.setMode(settings.cameraMode);
  void scene.applyCustomAppearance(appearance, cubeState);

  // Restore smashed state if user refreshed mid-penalty so cooldown cannot be bypassed!
  if (smashPenalty.getSnapshot().isBroken) {
    scene.smash();
    syncSmashHud();
  }

  // Direct raycast drag & wheel on cube faces; click/sweep scattered pieces while smashed!
  interaction = new CubePointerInteraction(
    scene,
    scene.getDomElement(),
    (physicalMove, logicalMove) => executePhysicalMove(physicalMove, false, logicalMove),
    (cubieId) => handlePickScatteredCubie(cubieId),
  );
  interaction.setEnabled(settings.mouseCubeEnabled);
  interaction.setDynamicAxis(settings.dynamicAxis);

  scene.cameraController.setOrbitGate((clientX, clientY) => {
    if (scene.getPhysicsPhase() === 'smashed') {
      return interaction.hitTestScatteredCubie(clientX, clientY) === null;
    }
    if (!settings.mouseCubeEnabled || scene.isSmashed()) return true;
    return interaction.hitTestCube(clientX, clientY) === null;
  });

  keyboard = new KeyboardHandler(keymap, {
    onMove: (moveId) => handleLogicalUserMove(moveId, true),
    onAction: handleAction,
    isModalOpen: () => ui.isModalOpen(),
  });

  ui.updateScrambleBanner();
  ui.updateHistoryControls([], false, false);

  // Initialize Supabase session if configured (graceful offline/guest fallback)
  void cloud.initialize().then(async () => {
    if (cloud.isSignedIn()) {
      const cloudKeys = await cloud.fetchCloudKeybinds();
      if (cloudKeys) keymap.importOverrides(cloudKeys);
    }
  });

  let lastFrameTime = performance.now();
  let lastCooldownTick = 0;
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

    if (scene.getPhysicsPhase() === 'smashed' && now - lastCooldownTick >= 500) {
      lastCooldownTick = now;
      syncSmashHud();
    }

    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

bootstrap();
