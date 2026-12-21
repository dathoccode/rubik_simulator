import * as THREE from 'three';
import { findMoveBySpec } from '../core/moves';
import type { Axis, IntVec3, LayerCoord, MoveId, TurnDir } from '../core/types';
import { resolveWorldWheelMove } from '../core/wheelRules';
import type { CubeScene } from './cubeScene';

const DRAG_THRESHOLD_PX = 18;
const CLICK_MAX_MOVE_PX = 12;
const WHEEL_COOLDOWN_MS = 65;

interface DragHitState {
  pointerId: number;
  startX: number;
  startY: number;
  cubieCoord: [LayerCoord, LayerCoord, LayerCoord];
  worldNormal: THREE.Vector3;
  worldPoint: THREE.Vector3;
  triggered: boolean;
}

interface PendingScatteredClick {
  pointerId: number;
  cubieId: number;
  startX: number;
  startY: number;
}

function snapToCardinal(v: THREE.Vector3): THREE.Vector3 {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return new THREE.Vector3(Math.sign(v.x) || 1, 0, 0);
  if (ay >= ax && ay >= az) return new THREE.Vector3(0, Math.sign(v.y) || 1, 0);
  return new THREE.Vector3(0, 0, Math.sign(v.z) || 1);
}

function vectorToAxisSign(v: THREE.Vector3): { axis: Axis; sign: TurnDir } {
  if (Math.abs(v.x) > 0.5) return { axis: 'x', sign: (v.x > 0 ? 1 : -1) as TurnDir };
  if (Math.abs(v.y) > 0.5) return { axis: 'y', sign: (v.y > 0 ? 1 : -1) as TurnDir };
  return { axis: 'z', sign: (v.z > 0 ? 1 : -1) as TurnDir };
}

/**
 * Handles direct raycast interaction on the 3D Rubik's Cube:
 * - Dragging on any cubie face turns that exact row/column (or middle slice).
 * - Scrolling the mouse wheel while hovering a cubie face turns that face 90° (Shift + wheel = middle slice).
 * - Dragging outside the cube (background) passes through to the camera orbit controller.
 */
export class CubePointerInteraction {
  private scene: CubeScene;
  private domElement: HTMLElement;
  private onPhysicalMove: (moveId: MoveId, logicalMove?: MoveId) => void;
  private onPickScatteredCubie?: (cubieId: number) => void;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private dragState: DragHitState | null = null;
  private pendingScatteredClick: PendingScatteredClick | null = null;
  private lastWheelTime = 0;
  private enabled = true;
  private dynamicAxis = true;

  constructor(
    scene: CubeScene,
    domElement: HTMLElement,
    onPhysicalMove: (moveId: MoveId, logicalMove?: MoveId) => void,
    onPickScatteredCubie?: (cubieId: number) => void,
  ) {
    this.scene = scene;
    this.domElement = domElement;
    this.onPhysicalMove = onPhysicalMove;
    this.onPickScatteredCubie = onPickScatteredCubie;
    this.bindEvents();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public setDynamicAxis(enabled: boolean): void {
    this.dynamicAxis = enabled;
  }

  /** Returns true if screen coordinates (clientX, clientY) hit any cubie of the 3D cube. */
  public hitTestCube(clientX: number, clientY: number): THREE.Intersection | null {
    if (!this.enabled || this.scene.isSmashed()) return null;
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.scene.getCamera());
    const hits = this.raycaster.intersectObjects(this.scene.getPickableMeshes(), false);
    return hits.length > 0 ? hits[0] : null;
  }

  /** Raycasts scattered cubies during Smash mode for manual hand reassembly. */
  public hitTestScatteredHit(clientX: number, clientY: number): THREE.Intersection | null {
    if (this.scene.getPhysicsPhase() !== 'smashed') return null;
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.scene.getCamera());
    const hits = this.raycaster.intersectObjects(this.scene.getScatteredPickableMeshes(), false);
    return hits.length > 0 ? hits[0] : null;
  }

  public hitTestScatteredCubie(clientX: number, clientY: number): number | null {
    const hit = this.hitTestScatteredHit(clientX, clientY);
    if (!hit) return null;
    const id = hit.object.userData.cubieId;
    return typeof id === 'number' ? id : null;
  }

  private extractHitInfo(hit: THREE.Intersection): {
    cubieCoord: [LayerCoord, LayerCoord, LayerCoord];
    worldNormal: THREE.Vector3;
    worldPoint: THREE.Vector3;
  } | null {
    if (!hit.face) return null;
    const mesh = hit.object as THREE.Mesh;
    const cubieGroup = mesh.parent;
    if (!cubieGroup) return null;

    // World position of cubie center -> exact integer layer coord {-1, 0, 1}
    const spacing = this.scene.getCurrentSpacing();
    const worldPos = new THREE.Vector3();
    cubieGroup.getWorldPosition(worldPos);
    const cx = Math.max(-1, Math.min(1, Math.round(worldPos.x / spacing))) as LayerCoord;
    const cy = Math.max(-1, Math.min(1, Math.round(worldPos.y / spacing))) as LayerCoord;
    const cz = Math.max(-1, Math.min(1, Math.round(worldPos.z / spacing))) as LayerCoord;

    // Face normal transformed into world space & snapped to cardinal axis
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const worldNormal = hit.face.normal.clone().applyMatrix3(normalMatrix).normalize();
    const snappedNormal = snapToCardinal(worldNormal);

    return {
      cubieCoord: [cx, cy, cz],
      worldNormal: snappedNormal,
      worldPoint: hit.point.clone(),
    };
  }

  private projectToScreen(worldPos: THREE.Vector3): THREE.Vector2 {
    const projected = worldPos.clone().project(this.scene.getCamera());
    const rect = this.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((projected.x + 1) * 0.5) * rect.width,
      ((-projected.y + 1) * 0.5) * rect.height,
    );
  }

  private resolveDragMove(state: DragHitState, dx: number, dy: number): MoveId | null {
    const dragVec = new THREE.Vector2(dx, dy).normalize();
    const n = state.worldNormal;

    // Build the two cardinal tangent directions perpendicular to face normal
    const tangents: THREE.Vector3[] = [];
    if (Math.abs(n.x) < 0.5) tangents.push(new THREE.Vector3(1, 0, 0));
    if (Math.abs(n.y) < 0.5) tangents.push(new THREE.Vector3(0, 1, 0));
    if (Math.abs(n.z) < 0.5) tangents.push(new THREE.Vector3(0, 0, 1));

    const p0 = this.projectToScreen(state.worldPoint);
    let bestTangent: THREE.Vector3 | null = null;
    let bestScore = -Infinity;

    for (const t of tangents) {
      for (const sign of [1, -1] as const) {
        const candidate = t.clone().multiplyScalar(sign);
        const p1 = this.projectToScreen(state.worldPoint.clone().add(candidate));
        const screenDir = p1.sub(p0);
        if (screenDir.lengthSq() < 1e-4) continue;
        screenDir.normalize();
        const score = screenDir.dot(dragVec);
        if (score > bestScore) {
          bestScore = score;
          bestTangent = candidate;
        }
      }
    }

    if (!bestTangent || bestScore < 0.35) return null;

    // Right-hand rotation axis vector = faceNormal x dragTangent
    const rotVec = new THREE.Vector3().crossVectors(n, bestTangent);
    const { axis, sign: dir } = vectorToAxisSign(rotVec);
    const layerCoord: LayerCoord =
      axis === 'x'
        ? state.cubieCoord[0]
        : axis === 'y'
          ? state.cubieCoord[1]
          : state.cubieCoord[2];

    return findMoveBySpec(axis, dir, [layerCoord]);
  }

  private bindEvents(): void {
    const el = this.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      // Manual hand reassembly: strict click-only (NO drag/sweep) on each scattered cubie
      if (this.scene.getPhysicsPhase() === 'smashed') {
        const cubieId = this.hitTestScatteredCubie(e.clientX, e.clientY);
        if (cubieId !== null) {
          this.pendingScatteredClick = {
            pointerId: e.pointerId,
            cubieId,
            startX: e.clientX,
            startY: e.clientY,
          };
        } else {
          this.pendingScatteredClick = null;
        }
        return;
      }

      if (!this.enabled || this.scene.isSmashed()) return;

      const hit = this.hitTestCube(e.clientX, e.clientY);
      if (!hit) return;

      const info = this.extractHitInfo(hit);
      if (!info) return;

      this.dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        cubieCoord: info.cubieCoord,
        worldNormal: info.worldNormal,
        worldPoint: info.worldPoint,
        triggered: false,
      };

      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic event errors
      }
    });

    el.addEventListener('pointermove', (e) => {
      // Cancel pending piece click if pointer drags/sweeps instead of clicking
      if (
        this.pendingScatteredClick &&
        this.pendingScatteredClick.pointerId === e.pointerId
      ) {
        const moved = Math.hypot(
          e.clientX - this.pendingScatteredClick.startX,
          e.clientY - this.pendingScatteredClick.startY,
        );
        if (moved > CLICK_MAX_MOVE_PX) {
          this.pendingScatteredClick = null;
        }
        return;
      }

      // Hover cursor & 3D cell highlight on mouseover
      if (!this.dragState && e.pointerType === 'mouse') {
        if (this.scene.getPhysicsPhase() === 'smashed') {
          const hit = this.hitTestScatteredHit(e.clientX, e.clientY);
          el.style.cursor = hit ? 'pointer' : 'grab';
          this.scene.setHoveredHit(hit ? (hit.object as THREE.Mesh) : null);
        } else {
          const hit = this.hitTestCube(e.clientX, e.clientY);
          el.style.cursor = hit ? 'pointer' : 'grab';
          if (hit) {
            const info = this.extractHitInfo(hit);
            this.scene.setHoveredHit(hit.object as THREE.Mesh, info?.worldNormal);
          } else {
            this.scene.clearHoveredHit();
          }
        }
        return;
      }

      if (!this.dragState || e.pointerId !== this.dragState.pointerId || this.dragState.triggered) {
        return;
      }

      const dx = e.clientX - this.dragState.startX;
      const dy = e.clientY - this.dragState.startY;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

      const moveId = this.resolveDragMove(this.dragState, dx, dy);
      this.dragState.triggered = true;
      this.scene.clearHoveredHit();
      if (moveId) {
        this.onPhysicalMove(moveId);
      }
    });

    el.addEventListener('pointerleave', () => {
      this.scene.clearHoveredHit();
    });

    el.addEventListener('pointerup', (e) => {
      if (this.dragState && e.pointerId === this.dragState.pointerId) {
        this.dragState = null;
      }
      if (
        this.pendingScatteredClick &&
        this.pendingScatteredClick.pointerId === e.pointerId
      ) {
        const click = this.pendingScatteredClick;
        this.pendingScatteredClick = null;
        const moved = Math.hypot(e.clientX - click.startX, e.clientY - click.startY);
        if (moved <= CLICK_MAX_MOVE_PX && this.scene.getPhysicsPhase() === 'smashed') {
          this.onPickScatteredCubie?.(click.cubieId);
        }
      }
    });

    el.addEventListener('pointercancel', (e) => {
      if (this.dragState && e.pointerId === this.dragState.pointerId) {
        this.dragState = null;
      }
      if (
        this.pendingScatteredClick &&
        this.pendingScatteredClick.pointerId === e.pointerId
      ) {
        this.pendingScatteredClick = null;
      }
    });

    // Mouse wheel while hovering any cell turns the exact row/column layer per cell rules!
    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled || this.scene.isSmashed()) return;
        const hit = this.hitTestCube(e.clientX, e.clientY);
        if (!hit) return;

        e.preventDefault();
        const now = performance.now();
        if (now - this.lastWheelTime < WHEEL_COOLDOWN_MS) return;

        const info = this.extractHitInfo(hit);
        if (!info) return;

        const worldNormalInt: IntVec3 = [
          Math.round(info.worldNormal.x) as LayerCoord,
          Math.round(info.worldNormal.y) as LayerCoord,
          Math.round(info.worldNormal.z) as LayerCoord,
        ];
        const wheelUp = e.deltaY < 0;
        const { logicalMove, physicalMove } = resolveWorldWheelMove(
          info.cubieCoord,
          worldNormalInt,
          wheelUp,
          this.scene.cameraController.getSnappedBasis(),
          this.dynamicAxis,
        );

        this.lastWheelTime = now;
        this.onPhysicalMove(physicalMove, logicalMove);
      },
      { passive: false },
    );
  }
}
