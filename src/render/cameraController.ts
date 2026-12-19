import * as THREE from 'three';
import type { CameraMode } from '../core/types';

// Canonical F / U / R isometric view angle
const HOME_THETA = 0.62; // ~35.5° toward +X (R) from +Z (F)
const HOME_PHI = 1.07; // ~28.7° elevation above XZ plane
const MIN_PHI = 0.22;
const MAX_PHI = Math.PI - 0.22;

export class CubeCameraController {
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private mode: CameraMode = 'peek';

  private theta = HOME_THETA;
  private phi = HOME_PHI;
  private targetTheta = HOME_THETA;
  private targetPhi = HOME_PHI;
  private radius = 7.4;

  private isDragging = false;
  private activePointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private lastTapTime = 0;
  private onDirty: () => void;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement, onDirty: () => void) {
    this.camera = camera;
    this.domElement = domElement;
    this.onDirty = onDirty;

    this.applyCameraPosition();
    this.bindEvents();
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'peek' && !this.isDragging) {
      this.resetView();
    }
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public resetView(): void {
    this.targetTheta = HOME_THETA;
    this.targetPhi = HOME_PHI;
    this.onDirty();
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

  /**
   * Smooth spring-back / damped orbit interpolation.
   * Returns true if camera moved and requires another render frame.
   */
  public tick(dtMs: number): boolean {
    const dt = Math.min(0.05, dtMs / 1000);
    const stiffness = this.isDragging ? 28 : 13;
    const factor = 1 - Math.exp(-stiffness * dt);

    const dTheta = this.targetTheta - this.theta;
    const dPhi = this.targetPhi - this.phi;

    if (Math.abs(dTheta) < 0.0006 && Math.abs(dPhi) < 0.0006) {
      if (this.theta !== this.targetTheta || this.phi !== this.targetPhi) {
        this.theta = this.targetTheta;
        this.phi = this.targetPhi;
        this.applyCameraPosition();
        return true;
      }
      return false;
    }

    this.theta += dTheta * factor;
    this.phi += dPhi * factor;
    this.applyCameraPosition();
    return true;
  }

  public isMovedFromHome(): boolean {
    return (
      Math.abs(this.targetTheta - HOME_THETA) > 0.02 ||
      Math.abs(this.targetPhi - HOME_PHI) > 0.02
    );
  }

  private applyCameraPosition(): void {
    const sinPhi = Math.sin(this.phi);
    const x = this.radius * sinPhi * Math.sin(this.theta);
    const y = this.radius * Math.cos(this.phi);
    const z = this.radius * sinPhi * Math.cos(this.theta);

    this.camera.position.set(x, y, z);
    this.camera.lookAt(0, 0, 0);
  }

  private bindEvents(): void {
    const el = this.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (this.activePointerId !== null) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      // Double-tap resets view in Free Orbit mode
      const now = performance.now();
      if (this.mode === 'orbit' && now - this.lastTapTime < 280) {
        this.resetView();
        this.lastTapTime = 0;
        return;
      }
      this.lastTapTime = now;

      this.activePointerId = e.pointerId;
      this.isDragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.isDragging || e.pointerId !== this.activePointerId) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      const sensitivity = e.pointerType === 'touch' ? 0.0085 : 0.0068;
      this.targetTheta -= dx * sensitivity;
      this.targetPhi = Math.max(MIN_PHI, Math.min(MAX_PHI, this.targetPhi - dy * sensitivity));

      // Limit peek range slightly in peek mode so user doesn't get lost, while still seeing back/bottom
      if (this.mode === 'peek') {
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
      this.isDragging = false;
      this.activePointerId = null;

      if (this.mode === 'peek') {
        this.targetTheta = HOME_THETA;
        this.targetPhi = HOME_PHI;
        this.onDirty();
      }
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  }
}
