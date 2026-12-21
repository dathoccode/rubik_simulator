import * as THREE from 'three';
import { IDENTITY_BASIS } from '../core/moves';
import type { CameraMode, IntVec3, LayerCoord, ViewBasis } from '../core/types';

// Canonical F / U / R isometric view angle
const HOME_THETA = 0.62;
const HOME_PHI = 1.07;
const MIN_PHI = 0.16;
const MAX_PHI = Math.PI - 0.16;

const CARDINALS: readonly IntVec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

function dotInt(v: THREE.Vector3, c: IntVec3): number {
  return v.x * c[0] + v.y * c[1] + v.z * c[2];
}

function crossInt(a: IntVec3, b: IntVec3): IntVec3 {
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  return [
    (x === 0 ? 0 : x) as LayerCoord,
    (y === 0 ? 0 : y) as LayerCoord,
    (z === 0 ? 0 : z) as LayerCoord,
  ];
}

function basisKey(b: ViewBasis): string {
  return `${b.R.join(',')}|${b.U.join(',')}|${b.F.join(',')}`;
}

export class CubeCameraController {
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private mode: CameraMode = 'orbit';

  private theta = HOME_THETA;
  private phi = HOME_PHI;
  private targetTheta = HOME_THETA;
  private targetPhi = HOME_PHI;
  private radius = 10.2;

  private isDragging = false;
  private activePointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private hasMovedPastDeadzone = false;
  private lastX = 0;
  private lastY = 0;
  private lastTapTime = 0;
  private freeOrbitOverride = false;
  private shakeTimeLeft = 0;
  private shakeIntensity = 0;

  private currentBasis: ViewBasis = IDENTITY_BASIS;
  private currentBasisKey = basisKey(IDENTITY_BASIS);

  private onDirty: () => void;
  private onBasisChange?: (basis: ViewBasis) => void;
  private orbitGate?: (clientX: number, clientY: number) => boolean;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    onDirty: () => void,
    onBasisChange?: (basis: ViewBasis) => void,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.onDirty = onDirty;
    this.onBasisChange = onBasisChange;

    this.applyCameraPosition();
    this.bindEvents();
  }

  /**
   * Sets a predicate that determines whether a pointerdown at (clientX, clientY)
   * should start camera orbit (returns true for background, false when clicking on cube).
   */
  public setOrbitGate(gate: (clientX: number, clientY: number) => boolean): void {
    this.orbitGate = gate;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'peek' && !this.isDragging && !this.freeOrbitOverride) {
      this.resetView();
    }
  }

  /** Enables unrestricted free-orbit camera (used during smash/reassembly so camera is never locked). */
  public setFreeOrbitOverride(enabled: boolean): void {
    this.freeOrbitOverride = enabled;
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public resetView(): void {
    this.targetTheta = HOME_THETA;
    this.targetPhi = HOME_PHI;
    this.onDirty();
  }

  public triggerShake(intensity = 0.35, durationMs = 380): void {
    this.shakeIntensity = intensity;
    this.shakeTimeLeft = durationMs;
    this.onDirty();
  }

  public getSnappedBasis(): ViewBasis {
    return this.currentBasis;
  }

  public updateViewport(width: number, height: number): void {
    const aspect = Math.max(0.35, width / Math.max(1, height));
    this.camera.aspect = aspect;

    // Fit 3x3 cube (~2.58 bounding radius) cleanly inside ~74% of the smaller stage axis
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const halfV = Math.tan(vFovRad / 2);
    const halfH = halfV * aspect;
    const limitingTan = Math.min(halfV, halfH);
    this.radius = Math.max(9.6, 2.58 / (limitingTan * 0.74));

    this.camera.updateProjectionMatrix();
    this.applyCameraPosition();
    this.onDirty();
  }

  public tick(dtMs: number): boolean {
    let moved = false;

    const dt = Math.min(0.05, dtMs / 1000);
    const stiffness = this.isDragging ? 28 : 13;
    const factor = 1 - Math.exp(-stiffness * dt);

    const dTheta = this.targetTheta - this.theta;
    const dPhi = this.targetPhi - this.phi;

    if (Math.abs(dTheta) >= 0.0006 || Math.abs(dPhi) >= 0.0006) {
      this.theta += dTheta * factor;
      this.phi += dPhi * factor;
      moved = true;
    } else if (this.theta !== this.targetTheta || this.phi !== this.targetPhi) {
      this.theta = this.targetTheta;
      this.phi = this.targetPhi;
      moved = true;
    }

    if (this.shakeTimeLeft > 0) {
      this.shakeTimeLeft = Math.max(0, this.shakeTimeLeft - dtMs);
      moved = true;
    }

    if (moved) {
      this.applyCameraPosition();
    }
    return moved;
  }

  private applyCameraPosition(): void {
    const sinPhi = Math.sin(this.phi);
    let x = this.radius * sinPhi * Math.sin(this.theta);
    let y = this.radius * Math.cos(this.phi);
    let z = this.radius * sinPhi * Math.cos(this.theta);

    if (this.shakeTimeLeft > 0) {
      const decay = this.shakeTimeLeft / 380;
      const amp = this.shakeIntensity * decay;
      x += (Math.random() - 0.5) * amp;
      y += (Math.random() - 0.5) * amp;
      z += (Math.random() - 0.5) * amp;
    }

    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld(true);
    this.recomputeSnappedBasis();
  }

  private recomputeSnappedBasis(): void {
    // Outward vector from cube center toward camera = current viewer's Front (+F)
    const camOut = this.camera.position.clone().normalize();
    const camUp = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();

    // 1. Snap F to closest cardinal unit vector
    let bestF: IntVec3 = CARDINALS[4];
    let bestFDot = -Infinity;
    for (const c of CARDINALS) {
      const d = dotInt(camOut, c);
      if (d > bestFDot) {
        bestFDot = d;
        bestF = c;
      }
    }

    // 2. Snap U to closest cardinal perpendicular to F
    let bestU: IntVec3 = CARDINALS[2];
    let bestUDot = -Infinity;
    for (const c of CARDINALS) {
      if (c[0] * bestF[0] + c[1] * bestF[1] + c[2] * bestF[2] !== 0) continue;
      const d = dotInt(camUp, c);
      if (d > bestUDot) {
        bestUDot = d;
        bestU = c;
      }
    }

    // 3. R = U x F (guarantees right-handed SO(3) orthonormal basis!)
    const bestR = crossInt(bestU, bestF);
    const nextBasis: ViewBasis = { R: bestR, U: bestU, F: bestF };
    const nextKey = basisKey(nextBasis);

    if (nextKey !== this.currentBasisKey) {
      this.currentBasis = nextBasis;
      this.currentBasisKey = nextKey;
      this.onBasisChange?.(nextBasis);
    }
  }

  private bindEvents(): void {
    const el = this.domElement;

    const clearDragState = (snapBackPeek: boolean): void => {
      if (!this.isDragging && this.activePointerId === null) return;
      this.isDragging = false;
      this.activePointerId = null;
      this.hasMovedPastDeadzone = false;

      if (snapBackPeek && !this.freeOrbitOverride && this.mode === 'peek') {
        this.targetTheta = HOME_THETA;
        this.targetPhi = HOME_PHI;
        this.onDirty();
      }
    };

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 2 && e.pointerType === 'mouse') return;
      if (this.activePointerId !== null && e.pointerType !== 'mouse') return;

      // Right-click always orbits; left-click / touch only orbits when gate allows (background)
      if (e.button !== 2 && this.orbitGate && !this.orbitGate(e.clientX, e.clientY)) {
        return;
      }

      // Double-tap on background resets view in Free Orbit mode (disabled during smash/reassembly)
      const now = performance.now();
      if (!this.freeOrbitOverride && this.mode === 'orbit' && now - this.lastTapTime < 280) {
        this.resetView();
        this.lastTapTime = 0;
        return;
      }
      this.lastTapTime = now;

      this.activePointerId = e.pointerId;
      this.isDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.hasMovedPastDeadzone = !this.freeOrbitOverride;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
    });

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('pointermove', (e) => {
      if (!this.isDragging || e.pointerId !== this.activePointerId) return;
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        clearDragState(true);
        return;
      }

      if (!this.hasMovedPastDeadzone) {
        if (Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) < 5) {
          return;
        }
        this.hasMovedPastDeadzone = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        return;
      }

      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      const sensitivity = e.pointerType === 'touch' ? 0.0085 : 0.0072;
      this.targetTheta -= dx * sensitivity;
      this.targetPhi = Math.max(MIN_PHI, Math.min(MAX_PHI, this.targetPhi - dy * sensitivity));

      if (!this.freeOrbitOverride && this.mode === 'peek') {
        const maxDeltaTheta = Math.PI * 0.95;
        this.targetTheta = Math.max(
          HOME_THETA - maxDeltaTheta,
          Math.min(HOME_THETA + maxDeltaTheta, this.targetTheta),
        );
      }

      this.onDirty();
    });

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointerId) return;
      clearDragState(true);
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('lostpointercapture', endDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', () => clearDragState(true));
  }
}
