import * as THREE from 'three';
import type { CubeState } from '../core/cubeState';
import { getMoveSpec } from '../core/moves';
import type { CubeVisualStyle, FaceColor, FaceKey, MoveId, ThemeMode } from '../core/types';
import { CubeCameraController } from './cameraController';

const CUBIE_SIZE = 0.96;
const CUBIE_SPACING = 1.0;

/** Crisp WCA high-contrast speedcube color palette */
const WCA_COLORS: Record<FaceColor, number> = {
  W: 0xf8fafc, // Crisp white
  Y: 0xffd500, // Vivid WCA yellow
  G: 0x00a850, // Vibrant speedcube green
  B: 0x0052cc, // Deep vivid WCA blue
  R: 0xe11d38, // High-contrast speedcube red
  O: 0xff6a00, // Bright unmistakable orange
};

const PLASTIC_DARK = 0x13161e;
const PLASTIC_CORE = 0x1b202c;

interface CubieMeshRecord {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  stickerMeshes: Partial<Record<FaceKey, THREE.Mesh>>;
}

function createRoundedSquareShape(size: number, radius: number): THREE.Shape {
  const half = size / 2;
  const r = Math.min(radius, half * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);
  return shape;
}

/** Creates a smooth bevelled speedcube cubie body geometry */
function createBevelledCubieGeometry(size: number, bevel: number): THREE.BufferGeometry {
  const inner = size - bevel * 2;
  const shape = createRoundedSquareShape(inner, bevel * 1.15);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: inner,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 4,
  });
  geom.center();
  return geom;
}

/** Creates a rounded sticker/tile cap geometry lying on +Z plane */
function createTileGeometry(size: number, radius: number, thickness: number): THREE.BufferGeometry {
  const shape = createRoundedSquareShape(size, radius);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.45,
    bevelSize: thickness * 0.45,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geom.center();
  return geom;
}

const FACE_ORIENTATIONS: Record<
  FaceKey,
  { pos: [number, number, number]; rot: [number, number, number] }
> = {
  F: { pos: [0, 0, 1], rot: [0, 0, 0] },
  B: { pos: [0, 0, -1], rot: [0, Math.PI, 0] },
  R: { pos: [1, 0, 0], rot: [0, Math.PI / 2, 0] },
  L: { pos: [-1, 0, 0], rot: [0, -Math.PI / 2, 0] },
  U: { pos: [0, 1, 0], rot: [-Math.PI / 2, 0, 0] },
  D: { pos: [0, -1, 0], rot: [Math.PI / 2, 0, 0] },
};

export class CubeScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  public readonly cameraController: CubeCameraController;

  private cubeRoot = new THREE.Group();
  private pivotGroup = new THREE.Group();
  private cubieMeshes = new Map<number, CubieMeshRecord>();
  private activeCubieIds: number[] = [];
  private activeMoveId: MoveId | null = null;

  private visualStyle: CubeVisualStyle = 'stickered';
  private bodyGeometry: THREE.BufferGeometry;
  private stickeredTileGeom: THREE.BufferGeometry;
  private stickerlessTileGeom: THREE.BufferGeometry;
  private bodyMaterial: THREE.MeshStandardMaterial;
  private stickerlessBodyMaterial: THREE.MeshStandardMaterial;
  private faceMaterials: Record<FaceColor, THREE.MeshStandardMaterial>;

  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private dirty = true;
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, initialState: CubeState) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, rect.width || window.innerWidth);
    const height = Math.max(1, rect.height || window.innerHeight * 0.55);

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    this.cameraController = new CubeCameraController(this.camera, this.renderer.domElement, () => {
      this.markDirty();
    });

    // Studio lighting: crisp readability on every face without washing out Yellow vs White
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    this.keyLight.position.set(5, 9, 7);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xdbeafe, 0.58);
    this.fillLight.position.set(-7, -3, 5);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xe0e7ff, 0.48);
    this.rimLight.position.set(-4, 6, -8);
    this.scene.add(this.rimLight);

    // Shared geometries & materials for minimal draw overhead
    this.bodyGeometry = createBevelledCubieGeometry(CUBIE_SIZE, 0.085);
    this.stickeredTileGeom = createTileGeometry(0.81, 0.11, 0.022);
    this.stickerlessTileGeom = createTileGeometry(0.92, 0.12, 0.042);

    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: PLASTIC_DARK,
      roughness: 0.36,
      metalness: 0.08,
    });
    this.stickerlessBodyMaterial = new THREE.MeshStandardMaterial({
      color: PLASTIC_CORE,
      roughness: 0.42,
      metalness: 0.04,
    });

    this.faceMaterials = {
      W: this.makeColorMaterial(WCA_COLORS.W, 0.24),
      Y: this.makeColorMaterial(WCA_COLORS.Y, 0.26),
      G: this.makeColorMaterial(WCA_COLORS.G, 0.28),
      B: this.makeColorMaterial(WCA_COLORS.B, 0.28),
      R: this.makeColorMaterial(WCA_COLORS.R, 0.26),
      O: this.makeColorMaterial(WCA_COLORS.O, 0.26),
    };

    this.scene.add(this.cubeRoot);
    this.cubeRoot.add(this.pivotGroup);

    this.syncFromState(initialState);

    this.resize(width, height);
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect;
        if (w > 0 && h > 0) this.resize(w, h);
      }
    });
    this.resizeObserver.observe(this.container);
  }

  private makeColorMaterial(hex: number, roughness: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness: 0.04,
    });
  }

  public markDirty(): void {
    this.dirty = true;
  }

  public setTheme(theme: ThemeMode): void {
    if (theme === 'light') {
      this.ambientLight.intensity = 0.98;
      this.keyLight.intensity = 1.2;
      this.fillLight.intensity = 0.65;
    } else {
      this.ambientLight.intensity = 0.85;
      this.keyLight.intensity = 1.35;
      this.fillLight.intensity = 0.58;
    }
    this.markDirty();
  }

  public setVisualStyle(style: CubeVisualStyle, currentState: CubeState): void {
    if (this.visualStyle === style) return;
    this.visualStyle = style;
    this.syncFromState(currentState);
  }

  public getVisualStyle(): CubeVisualStyle {
    return this.visualStyle;
  }

  public resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.cameraController.updateViewport(width, height);
    this.markDirty();
  }

  /**
   * Rebuilds/re-syncs every cubie mesh cleanly from exact integer CubeState.
   * Guarantees zero floating-point drift and instant 1-frame Scramble / Reset.
   */
  public syncFromState(state: CubeState): void {
    // Clear any active pivot first
    this.activeCubieIds = [];
    this.activeMoveId = null;
    this.pivotGroup.rotation.set(0, 0, 0);

    // Clear existing meshes cleanly
    for (const rec of this.cubieMeshes.values()) {
      rec.group.parent?.remove(rec.group);
    }
    this.cubieMeshes.clear();

    const isStickerless = this.visualStyle === 'stickerless';
    const tileGeom = isStickerless ? this.stickerlessTileGeom : this.stickeredTileGeom;
    const tileOffset = isStickerless ? CUBIE_SIZE * 0.485 : CUBIE_SIZE * 0.495;
    const bodyMat = isStickerless ? this.stickerlessBodyMaterial : this.bodyMaterial;

    for (const cubie of state.cubies) {
      // Skip invisible inner core cubie (0,0,0) for fewer draw calls
      if (cubie.x === 0 && cubie.y === 0 && cubie.z === 0) continue;

      const group = new THREE.Group();
      group.position.set(
        cubie.x * CUBIE_SPACING,
        cubie.y * CUBIE_SPACING,
        cubie.z * CUBIE_SPACING,
      );

      const bodyMesh = new THREE.Mesh(this.bodyGeometry, bodyMat);
      if (isStickerless) {
        bodyMesh.scale.setScalar(0.94);
      }
      group.add(bodyMesh);

      const stickerMeshes: Partial<Record<FaceKey, THREE.Mesh>> = {};
      for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
        const color = cubie.stickers[face];
        if (!color) continue;

        const orient = FACE_ORIENTATIONS[face];
        const tile = new THREE.Mesh(tileGeom, this.faceMaterials[color]);
        tile.position.set(
          orient.pos[0] * tileOffset,
          orient.pos[1] * tileOffset,
          orient.pos[2] * tileOffset,
        );
        tile.rotation.set(orient.rot[0], orient.rot[1], orient.rot[2]);
        group.add(tile);
        stickerMeshes[face] = tile;
      }

      this.cubeRoot.add(group);
      this.cubieMeshes.set(cubie.id, { group, bodyMesh, stickerMeshes });
    }

    this.markDirty();
  }

  /** Attaches affected layer cubies to pivotGroup to begin animating a move. */
  public beginTurnAnimation(moveId: MoveId, state: CubeState): void {
    const spec = getMoveSpec(moveId);
    this.activeMoveId = moveId;
    this.activeCubieIds = [];
    this.pivotGroup.rotation.set(0, 0, 0);

    for (const cubie of state.cubies) {
      if (cubie.x === 0 && cubie.y === 0 && cubie.z === 0) continue;
      const coord = spec.axis === 'x' ? cubie.x : spec.axis === 'y' ? cubie.y : cubie.z;
      if (!spec.layers.includes(coord)) continue;

      const rec = this.cubieMeshes.get(cubie.id);
      if (rec) {
        this.pivotGroup.attach(rec.group);
        this.activeCubieIds.push(cubie.id);
      }
    }

    this.markDirty();
  }

  /** Updates pivot rotation immediately for the current eased progress [0..1]. */
  public updateTurnAnimation(moveId: MoveId, easedProgress: number): void {
    if (this.activeMoveId !== moveId) return;
    const spec = getMoveSpec(moveId);
    const angle = spec.dir * (Math.PI / 2) * easedProgress;
    this.pivotGroup.rotation.set(
      spec.axis === 'x' ? angle : 0,
      spec.axis === 'y' ? angle : 0,
      spec.axis === 'z' ? angle : 0,
    );
    this.markDirty();
  }

  /**
   * Completes the turn cleanly by snapping pivot to exact 90°, re-attaching cubies
   * to cubeRoot, and snapping their coordinates & orthogonal rotation matrix.
   */
  public finishTurnAnimation(moveId: MoveId): void {
    if (this.activeMoveId !== moveId) return;
    const spec = getMoveSpec(moveId);
    const finalAngle = spec.dir * (Math.PI / 2);
    this.pivotGroup.rotation.set(
      spec.axis === 'x' ? finalAngle : 0,
      spec.axis === 'y' ? finalAngle : 0,
      spec.axis === 'z' ? finalAngle : 0,
    );
    this.pivotGroup.updateMatrixWorld(true);

    for (const id of this.activeCubieIds) {
      const rec = this.cubieMeshes.get(id);
      if (!rec) continue;
      this.cubeRoot.attach(rec.group);

      // Snap position to exact integer grid
      rec.group.position.set(
        Math.round(rec.group.position.x / CUBIE_SPACING) * CUBIE_SPACING,
        Math.round(rec.group.position.y / CUBIE_SPACING) * CUBIE_SPACING,
        Math.round(rec.group.position.z / CUBIE_SPACING) * CUBIE_SPACING,
      );

      // Snap rotation matrix elements to exact {-1, 0, 1} to prevent any floating-point drift
      rec.group.updateMatrix();
      const m = new THREE.Matrix4().makeRotationFromQuaternion(rec.group.quaternion);
      const e = m.elements;
      for (let i = 0; i < 16; i++) {
        e[i] = Math.round(e[i]);
      }
      rec.group.quaternion.setFromRotationMatrix(m);
    }

    this.pivotGroup.rotation.set(0, 0, 0);
    this.activeCubieIds = [];
    this.activeMoveId = null;
    this.markDirty();
  }

  public renderIfNeeded(dtMs: number): void {
    const camMoved = this.cameraController.tick(dtMs);
    if (camMoved || this.dirty) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
  }

  /** Force an immediate synchronous render on the same tick as user input when desired. */
  public renderNow(): void {
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.bodyGeometry.dispose();
    this.stickeredTileGeom.dispose();
    this.stickerlessTileGeom.dispose();
    this.bodyMaterial.dispose();
    this.stickerlessBodyMaterial.dispose();
    for (const mat of Object.values(this.faceMaterials)) {
      mat.dispose();
    }
    this.renderer.dispose();
  }
}
