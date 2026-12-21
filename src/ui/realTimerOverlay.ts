import {
  RealCubeTimerEngine,
  RealCubeTimerStore,
  formatAverageStat,
  formatRealSolve,
  type RealTimerPenalty,
} from '../core/realTimer';
import type { Locale } from '../core/types';
import { ICONS } from './icons';

export interface RealTimerOverlayCallbacks {
  onClose?: () => void;
  onReadyBeep?: () => void;
  onStopBeep?: () => void;
}

/**
 * Full-screen touch-first Speedcube Timer overlay for solving a physical Rubik's Cube.
 * Built for mobile (huge hold-to-ready touch pad) with Spacebar support on desktop,
 * WCA scrambles, optional 15s WCA inspection, and toggleable hide-time-while-solving mode.
 */
export class RealTimerOverlay {
  private readonly root: HTMLElement;
  private readonly store: RealCubeTimerStore;
  private readonly engine: RealCubeTimerEngine;
  private readonly callbacks: RealTimerOverlayCallbacks;

  private locale: Locale;
  private open = false;
  private historyExpanded = false;
  private rafId: number | null = null;
  private spaceHeld = false;
  private activePointerId: number | null = null;

  private overlayEl!: HTMLDivElement;
  private padEl!: HTMLElement;
  private displayEl!: HTMLElement;
  private hintEl!: HTMLElement;
  private scrambleEl!: HTMLElement;
  private hideToggleBtn!: HTMLButtonElement;
  private inspectionToggleBtn!: HTMLButtonElement;
  private penaltyBarEl!: HTMLElement;
  private statsBarEl!: HTMLElement;
  private historyDrawerEl!: HTMLElement;
  private historyToggleBtn!: HTMLButtonElement;

  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;

  constructor(
    root: HTMLElement,
    locale: Locale,
    callbacks: RealTimerOverlayCallbacks = {},
  ) {
    this.root = root;
    this.locale = locale;
    this.callbacks = callbacks;
    this.store = new RealCubeTimerStore();
    this.engine = new RealCubeTimerEngine(this.store);

    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.handleKeyUp(e);

    this.buildDom();
  }

  public isOpen(): boolean {
    return this.open;
  }

  public setLocale(locale: Locale): void {
    this.locale = locale;
    if (this.open) {
      this.renderStaticText();
      this.refreshFooter();
      this.renderFrame(performance.now());
    }
  }

  public show(): void {
    if (this.open) return;
    this.open = true;
    this.engine.cancelActive();
    this.engine.syncLastSolveFromStore();
    this.overlayEl.classList.add('is-open');
    this.renderStaticText();
    this.refreshScramble();
    this.refreshToggleButtons();
    this.refreshFooter();
    this.renderFrame(performance.now());

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.startLoop();
  }

  public hide(): void {
    if (!this.open) return;
    this.open = false;
    this.spaceHeld = false;
    this.activePointerId = null;
    this.engine.cancelActive();
    this.overlayEl.classList.remove('is-open');
    this.overlayEl.dataset.phase = 'idle';

    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.stopLoop();
    this.callbacks.onClose?.();
  }

  private startLoop(): void {
    this.stopLoop();
    const step = (now: number) => {
      if (!this.open) return;
      const tickRes = this.engine.tick(now);
      if (tickRes.becameReady) {
        this.callbacks.onReadyBeep?.();
      }
      if (tickRes.inspectionExpired) {
        this.callbacks.onStopBeep?.();
        this.refreshScramble();
        this.refreshFooter();
      }
      this.renderFrame(now);
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private buildDom(): void {
    this.overlayEl = document.createElement('div');
    this.overlayEl.className = 'real-timer-overlay';
    this.overlayEl.dataset.phase = 'idle';
    this.overlayEl.innerHTML = `
      <header class="rt-header">
        <button type="button" class="btn" data-rt-action="close" style="height:34px;padding:0 10px">
          ← <span data-rt-i18n="back"></span>
        </button>
        <div class="rt-header-controls">
          <button type="button" class="btn rt-toggle-btn" data-rt-action="toggle-hide-time"></button>
          <button type="button" class="btn rt-toggle-btn" data-rt-action="toggle-inspection"></button>
        </div>
      </header>

      <div class="rt-scramble-bar">
        <div class="rt-scramble-text" data-rt-ref="scramble"></div>
        <button type="button" class="btn btn-icon" style="width:32px;height:32px;flex:0 0 auto" data-rt-action="next-scramble" title="Scramble mới">
          ${ICONS.shuffle}
        </button>
      </div>

      <section class="rt-touch-pad" data-rt-pad role="button" tabindex="0" aria-label="Real Cube Timer Touch Area">
        <div class="rt-display-wrap">
          <div class="rt-time-display" data-rt-ref="display">0.00</div>
          <div class="rt-status-hint" data-rt-ref="hint"></div>
        </div>
      </section>

      <div class="rt-penalty-bar" data-rt-ref="penalty-bar"></div>

      <footer class="rt-footer">
        <div class="rt-stats-row" data-rt-ref="stats-bar"></div>
        <div class="rt-history-bar">
          <button type="button" class="btn" style="height:30px;font-size:11.5px;flex:1" data-rt-action="toggle-history"></button>
          <button type="button" class="btn btn-danger" style="height:30px;font-size:11.5px" data-rt-action="clear-all"></button>
        </div>
        <div class="rt-history-drawer" data-rt-ref="history-drawer"></div>
      </footer>
    `;

    this.root.appendChild(this.overlayEl);

    this.padEl = this.overlayEl.querySelector('[data-rt-pad]')!;
    this.displayEl = this.overlayEl.querySelector('[data-rt-ref="display"]')!;
    this.hintEl = this.overlayEl.querySelector('[data-rt-ref="hint"]')!;
    this.scrambleEl = this.overlayEl.querySelector('[data-rt-ref="scramble"]')!;
    this.hideToggleBtn = this.overlayEl.querySelector('[data-rt-action="toggle-hide-time"]')!;
    this.inspectionToggleBtn = this.overlayEl.querySelector('[data-rt-action="toggle-inspection"]')!;
    this.penaltyBarEl = this.overlayEl.querySelector('[data-rt-ref="penalty-bar"]')!;
    this.statsBarEl = this.overlayEl.querySelector('[data-rt-ref="stats-bar"]')!;
    this.historyDrawerEl = this.overlayEl.querySelector('[data-rt-ref="history-drawer"]')!;
    this.historyToggleBtn = this.overlayEl.querySelector('[data-rt-action="toggle-history"]')!;

    // Header actions
    this.overlayEl.querySelector('[data-rt-action="close"]')?.addEventListener('click', () => {
      this.hide();
    });

    this.hideToggleBtn.addEventListener('click', () => {
      const cur = this.store.getSettings();
      this.store.updateSettings({ hideTimeWhileSolving: !cur.hideTimeWhileSolving });
      this.refreshToggleButtons();
      this.renderFrame(performance.now());
    });

    this.inspectionToggleBtn.addEventListener('click', () => {
      const cur = this.store.getSettings();
      this.engine.cancelActive();
      this.store.updateSettings({ wcaInspection: !cur.wcaInspection });
      this.refreshToggleButtons();
      this.renderFrame(performance.now());
    });

    this.overlayEl.querySelector('[data-rt-action="next-scramble"]')?.addEventListener('click', () => {
      if (this.engine.getPhase() === 'running') return;
      this.engine.nextScramble();
      this.refreshScramble();
    });

    this.historyToggleBtn.addEventListener('click', () => {
      this.historyExpanded = !this.historyExpanded;
      this.refreshFooter();
    });

    this.overlayEl.querySelector('[data-rt-action="clear-all"]')?.addEventListener('click', () => {
      this.store.clearAll();
      this.engine.syncLastSolveFromStore();
      this.engine.cancelActive();
      this.historyExpanded = false;
      this.refreshFooter();
      this.renderFrame(performance.now());
    });

    // Touch / Mouse pad events — instant zero-latency pointerdown/pointerup!
    this.padEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.activePointerId !== null && this.engine.getPhase() !== 'running') return;
      this.activePointerId = e.pointerId;
      try {
        this.padEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported in synthetic events
      }
      const { stoppedSolve } = this.engine.onPressDown(performance.now());
      if (stoppedSolve) {
        this.callbacks.onStopBeep?.();
        this.refreshScramble();
        this.refreshFooter();
      }
      this.renderFrame(performance.now());
    });

    const handlePointerRelease = (e: PointerEvent) => {
      if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      const res = this.engine.onPressUp(performance.now());
      if (res.started) {
        this.historyExpanded = false;
        this.historyDrawerEl.classList.remove('is-open');
      }
      this.renderFrame(performance.now());
    };

    this.padEl.addEventListener('pointerup', handlePointerRelease);
    this.padEl.addEventListener('pointercancel', handlePointerRelease);

    // Prevent long-press context menu on mobile
    this.padEl.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.engine.getPhase() === 'running' || this.engine.getPhase() === 'inspecting') {
        this.engine.cancelActive();
        this.renderFrame(performance.now());
      } else {
        this.hide();
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat || this.spaceHeld) return;
      this.spaceHeld = true;
      const { stoppedSolve } = this.engine.onPressDown(performance.now());
      if (stoppedSolve) {
        this.callbacks.onStopBeep?.();
        this.refreshScramble();
        this.refreshFooter();
      }
      this.renderFrame(performance.now());
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (!this.open) return;
    if (e.code === 'Space') {
      e.preventDefault();
      this.spaceHeld = false;
      const res = this.engine.onPressUp(performance.now());
      if (res.started) {
        this.historyExpanded = false;
        this.historyDrawerEl.classList.remove('is-open');
      }
      this.renderFrame(performance.now());
    }
  }

  private renderStaticText(): void {
    const isVi = this.locale === 'vi';
    const backEl = this.overlayEl.querySelector('[data-rt-i18n="back"]');
    if (backEl) backEl.textContent = isVi ? '3D Cube' : '3D Cube';
    const clearBtn = this.overlayEl.querySelector('[data-rt-action="clear-all"]');
    if (clearBtn) clearBtn.textContent = isVi ? 'Xóa lịch sử' : 'Clear';
    this.refreshToggleButtons();
  }

  private refreshToggleButtons(): void {
    const isVi = this.locale === 'vi';
    const s = this.store.getSettings();

    this.hideToggleBtn.classList.toggle('is-active', s.hideTimeWhileSolving);
    this.hideToggleBtn.innerHTML = s.hideTimeWhileSolving
      ? `${ICONS.eyeOff} <span>${isVi ? 'Ẩn giờ khi giải' : 'Hide Time: ON'}</span>`
      : `${ICONS.eye} <span>${isVi ? 'Hiện giờ khi giải' : 'Show Time'}</span>`;
    this.hideToggleBtn.title = isVi
      ? 'Bật để ẩn đồng hồ trong lúc đang giải Rubik thật'
      : 'Hide live timer digits while solving';

    this.inspectionToggleBtn.classList.toggle('is-active', s.wcaInspection);
    this.inspectionToggleBtn.textContent = s.wcaInspection
      ? '15s WCA: ON'
      : '15s WCA';
  }

  private refreshScramble(): void {
    this.scrambleEl.textContent = this.engine.getCurrentScramble();
  }

  private renderFrame(now: number): void {
    const isVi = this.locale === 'vi';
    const phase = this.engine.getPhase();
    const s = this.store.getSettings();

    this.overlayEl.dataset.phase = phase;
    const liveText = this.engine.getLiveDisplayTime(now);

    if (liveText === null) {
      // Hide time while solving is active!
      this.displayEl.classList.add('is-hidden-time');
      this.displayEl.textContent = isVi ? 'Đang giải...' : 'Solving...';
    } else {
      this.displayEl.classList.remove('is-hidden-time');
      this.displayEl.textContent = liveText;
    }

    if (phase === 'holding') {
      this.hintEl.textContent =
        s.wcaInspection && this.engine.getHoldProgress(now) === 0
          ? isVi
            ? 'Thả ra để bắt đầu 15s quan sát WCA'
            : 'Release to start 15s WCA inspection'
          : isVi
            ? 'Giữ yên tay để sẵn sàng...'
            : 'Keep holding until green...';
    } else if (phase === 'ready') {
      this.hintEl.textContent = isVi ? 'THẢ RA ĐỂ BẮT ĐẦU!' : 'RELEASE TO START!';
    } else if (phase === 'inspecting') {
      this.hintEl.textContent = isVi
        ? 'Đang quan sát (15s) • Giữ tay để sẵn sàng giải'
        : 'Inspecting (15s) • Hold to ready';
    } else if (phase === 'running') {
      this.hintEl.textContent = s.hideTimeWhileSolving
        ? isVi
          ? '🙈 Đã ẩn thời gian • Chạm bất kỳ đâu để dừng'
          : '🙈 Time hidden • Tap anywhere to stop'
        : isVi
          ? 'Chạm bất kỳ đâu (hoặc Space) để dừng'
          : 'Tap anywhere (or Space) to stop';
    } else {
      this.hintEl.textContent = s.wcaInspection
        ? isVi
          ? 'Chạm để bắt đầu 15s quan sát WCA'
          : 'Tap to start 15s WCA inspection'
        : isVi
          ? 'Giữ ngón tay lên màn hình (hoặc Space) → Xanh thì thả ra'
          : 'Hold screen (or Space) → Release when green';
    }
  }

  private refreshFooter(): void {
    const isVi = this.locale === 'vi';
    const solves = this.store.list();
    const latest = this.engine.getLastSolve();
    const best = this.store.getBestSingle();
    const ao5 = this.store.getAo5();
    const ao12 = this.store.getAo12();

    // Post-solve penalty quick actions
    if (latest) {
      const mkBtn = (pen: RealTimerPenalty, label: string) =>
        `<button type="button" class="btn rt-pen-btn ${latest.penalty === pen ? 'is-active' : ''}" data-rt-pen="${pen}">${label}</button>`;
      this.penaltyBarEl.classList.add('is-visible');
      this.penaltyBarEl.innerHTML = `
        ${mkBtn('none', 'OK')}
        ${mkBtn('+2', '+2')}
        ${mkBtn('DNF', 'DNF')}
        <button type="button" class="btn btn-danger rt-pen-btn" data-rt-del="${latest.id}">🗑 ${isVi ? 'Xóa lần này' : 'Delete'}</button>
      `;

      this.penaltyBarEl.querySelectorAll<HTMLButtonElement>('[data-rt-pen]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.store.setPenalty(latest.id, btn.dataset.rtPen as RealTimerPenalty);
          this.engine.syncLastSolveFromStore();
          this.refreshFooter();
          this.renderFrame(performance.now());
        });
      });
      this.penaltyBarEl.querySelector('[data-rt-del]')?.addEventListener('click', () => {
        this.store.remove(latest.id);
        this.engine.syncLastSolveFromStore();
        this.engine.cancelActive();
        this.refreshFooter();
        this.renderFrame(performance.now());
      });
    } else {
      this.penaltyBarEl.classList.remove('is-visible');
      this.penaltyBarEl.innerHTML = '';
    }

    // Stats bar
    this.statsBarEl.innerHTML = `
      <div class="rt-stat-chip"><span>PB</span><strong>${best ? formatRealSolve(best) : '--'}</strong></div>
      <div class="rt-stat-chip"><span>Ao5</span><strong>${formatAverageStat(ao5)}</strong></div>
      <div class="rt-stat-chip"><span>Ao12</span><strong>${formatAverageStat(ao12)}</strong></div>
      <div class="rt-stat-chip"><span>${isVi ? 'Số lần' : 'Solves'}</span><strong>${solves.length}</strong></div>
    `;

    this.historyToggleBtn.textContent = this.historyExpanded
      ? isVi
        ? `▼ Ẩn lịch sử (${solves.length})`
        : `▼ Hide History (${solves.length})`
      : isVi
        ? `▲ Lịch sử giải thật (${solves.length})`
        : `▲ Real Solves (${solves.length})`;

    this.historyDrawerEl.classList.toggle('is-open', this.historyExpanded);
    if (!this.historyExpanded) {
      this.historyDrawerEl.innerHTML = '';
      return;
    }

    if (solves.length === 0) {
      this.historyDrawerEl.innerHTML = `<div class="setting-desc" style="text-align:center;padding:12px">${
        isVi ? 'Chưa có lượt giải Rubik thật nào.' : 'No physical solves recorded yet.'
      }</div>`;
      return;
    }

    this.historyDrawerEl.innerHTML = solves
      .slice(0, 30)
      .map(
        (s, idx) => `
          <div class="rt-history-item">
            <div style="min-width:0;flex:1">
              <div class="rt-history-time">#${solves.length - idx} • ${formatRealSolve(s)}</div>
              <div class="rt-history-scramble">${s.scramble}</div>
            </div>
            <div style="display:flex;gap:4px;flex:0 0 auto">
              <button type="button" class="btn ${s.penalty === '+2' ? 'is-active' : ''}" style="height:26px;padding:0 6px;font-size:11px" data-rt-item-pen="+2" data-id="${s.id}">+2</button>
              <button type="button" class="btn ${s.penalty === 'DNF' ? 'is-active' : ''}" style="height:26px;padding:0 6px;font-size:11px" data-rt-item-pen="DNF" data-id="${s.id}">DNF</button>
              <button type="button" class="btn btn-danger" style="height:26px;padding:0 6px;font-size:11px" data-rt-item-del="${s.id}">✕</button>
            </div>
          </div>
        `,
      )
      .join('');

    this.historyDrawerEl.querySelectorAll<HTMLButtonElement>('[data-rt-item-pen]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id!;
        const targetPen = btn.dataset.rtItemPen as RealTimerPenalty;
        const cur = this.store.list().find((x) => x.id === id);
        if (!cur) return;
        this.store.setPenalty(id, cur.penalty === targetPen ? 'none' : targetPen);
        this.engine.syncLastSolveFromStore();
        this.refreshFooter();
        this.renderFrame(performance.now());
      });
    });

    this.historyDrawerEl.querySelectorAll<HTMLButtonElement>('[data-rt-item-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.remove(btn.dataset.rtItemDel!);
        this.engine.syncLastSolveFromStore();
        this.refreshFooter();
        this.renderFrame(performance.now());
      });
    });
  }
}
