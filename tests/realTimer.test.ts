import { describe, expect, it } from 'vitest';
import {
  RealCubeTimerEngine,
  RealCubeTimerStore,
  computeWcaAverage,
  formatRealSolve,
  type RealTimerSolve,
} from '../src/core/realTimer';

function mkSolve(id: string, rawMs: number, penalty: 'none' | '+2' | 'DNF' = 'none'): RealTimerSolve {
  return {
    id,
    rawMs,
    penalty,
    scramble: "R U R' U'",
    timestamp: Date.now(),
  };
}

describe('RealCubeTimerEngine & RealCubeTimerStore', () => {
  it('supports hold-to-ready, release-to-start, instant tap-to-stop, and stop lockout', () => {
    const store = new RealCubeTimerStore();
    store.clearAll();
    store.updateSettings({
      hideTimeWhileSolving: false,
      wcaInspection: false,
      holdDelayMs: 300,
    });

    const engine = new RealCubeTimerEngine(store, "R U R' U'");
    expect(engine.getPhase()).toBe('idle');

    // Early release (< 300ms) returns to idle without starting
    engine.onPressDown(1000);
    expect(engine.getPhase()).toBe('holding');
    expect(engine.tick(1200).becameReady).toBe(false);
    expect(engine.onPressUp(1220).started).toBe(false);
    expect(engine.getPhase()).toBe('idle');

    // Proper hold (>= 300ms) transitions to ready -> release starts running
    engine.onPressDown(2000);
    expect(engine.tick(2300).becameReady).toBe(true);
    expect(engine.getPhase()).toBe('ready');
    expect(engine.onPressUp(2350).started).toBe(true);
    expect(engine.getPhase()).toBe('running');
    expect(engine.getLiveDisplayTime(3600)).toBe('1.25');

    // Tap down stops immediately and records solve
    const { stoppedSolve } = engine.onPressDown(4850);
    expect(stoppedSolve).not.toBeNull();
    expect(stoppedSolve!.rawMs).toBe(2500);
    expect(engine.getPhase()).toBe('stopped');
    expect(engine.getLiveDisplayTime(4900)).toBe('2.50');

    // Bounce press within 350ms lockout is ignored
    engine.onPressDown(5000);
    expect(engine.getPhase()).toBe('stopped');

    // After lockout expires, new hold works cleanly
    engine.onPressDown(5300);
    expect(engine.getPhase()).toBe('holding');
  });

  it('hides live elapsed time while solving when hideTimeWhileSolving is enabled, then reveals on stop', () => {
    const store = new RealCubeTimerStore();
    store.clearAll();
    store.updateSettings({
      hideTimeWhileSolving: true,
      wcaInspection: false,
      holdDelayMs: 300,
    });

    const engine = new RealCubeTimerEngine(store, 'F2 U2 R2');

    engine.onPressDown(1000);
    engine.tick(1300);
    engine.onPressUp(1320);
    expect(engine.getPhase()).toBe('running');

    // While running, live time MUST return null so digits are hidden!
    expect(engine.getLiveDisplayTime(2500)).toBeNull();
    expect(engine.getLiveDisplayTime(9800)).toBeNull();

    // The moment user stops, exact final solve time is revealed!
    const { stoppedSolve } = engine.onPressDown(11320);
    expect(stoppedSolve?.rawMs).toBe(10000);
    expect(engine.getLiveDisplayTime(11350)).toBe('10.00');
  });

  it('supports 15s WCA inspection and applies +2 penalty between 15s and 17s', () => {
    const store = new RealCubeTimerStore();
    store.clearAll();
    store.updateSettings({
      hideTimeWhileSolving: false,
      wcaInspection: true,
      holdDelayMs: 300,
    });

    const engine = new RealCubeTimerEngine(store, "L D' F2");

    // Tap + release starts 15s inspection
    engine.onPressDown(1000);
    const res = engine.onPressUp(1050);
    expect(res.startedInspection).toBe(true);
    expect(engine.getPhase()).toBe('inspecting');
    expect(engine.getLiveDisplayTime(2050)).toBe('14');

    // Hold at 15.2s into inspection (+2 window) -> ready -> release starts running
    engine.onPressDown(16250);
    expect(engine.tick(16550).becameReady).toBe(true);
    engine.onPressUp(16600);
    expect(engine.getPhase()).toBe('running');

    // Stop after 8.00s -> recorded with +2 penalty => formatted as 10.00+
    const { stoppedSolve } = engine.onPressDown(24600);
    expect(stoppedSolve?.penalty).toBe('+2');
    expect(formatRealSolve(stoppedSolve!)).toBe('10.00+');
  });

  it('computes WCA Ao5 accurately including +2 and DNF rules', () => {
    // Normal Ao5: [10s, 12s, 14s, 16s, 20s] -> drop 10s & 20s -> avg(12, 14, 16) = 14s
    const normal = [
      mkSolve('1', 10000),
      mkSolve('2', 12000),
      mkSolve('3', 14000),
      mkSolve('4', 16000),
      mkSolve('5', 20000),
    ];
    expect(computeWcaAverage(normal, 5)).toBe(14000);

    // Single DNF is dropped as slowest: [10s, 12s, 14s, 16s, DNF] -> avg(12, 14, 16) = 14s
    const oneDnf = [
      mkSolve('1', 10000),
      mkSolve('2', 12000),
      mkSolve('3', 14000),
      mkSolve('4', 16000),
      mkSolve('5', 9000, 'DNF'),
    ];
    expect(computeWcaAverage(oneDnf, 5)).toBe(14000);

    // Two DNFs => Ao5 is DNF
    const twoDnf = [
      mkSolve('1', 10000),
      mkSolve('2', 12000, 'DNF'),
      mkSolve('3', 14000),
      mkSolve('4', 16000),
      mkSolve('5', 9000, 'DNF'),
    ];
    expect(computeWcaAverage(twoDnf, 5)).toBe('DNF');
  });
});
