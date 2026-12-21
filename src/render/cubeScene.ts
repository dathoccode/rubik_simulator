import * as THREE from 'three';
import type { CubeState } from '../core/cubeState';
import { getMoveSpec } from '../core/moves';
import type {
  CubeVisualStyle,
  CustomAppearance,
  FaceColor,
  FaceKey,
  MoveId,
  ThemeMode,
  ViewBasis,
} from '../core/types';
import { CubeCameraController } from './cameraController';

const CUBIE_SIZE = 0.96;
const BASE_SPACING = 1.0;
const MAX_EXPLODE_EXTRA = 0.56;
const SMASH_GRAVITY = -26;
const SMASH_FLOOR_Y = -2.6;
const SMASH_ARENA_BOUND = 3.2;
const REASSEMBLE_DURATION_MS = 560;
const SINGLE_SNAP_DURATION_MS = 240;

/** Crisp default WCA high-contrast speedcube color palette */
export const DEFAULT_WCA_COLORS: Record<FaceColor, string> = {
  W: '#f8fafc',
  Y: '#ffd500',
  G: '#00a850',
  B: '#0052cc',
  R: '#e11d38',
  O: '#ff6a00',
};

const PLASTIC_DARK = 0x13161e;
const PLASTIC_CORE = 0x1b202c;

interface CubieMeshRecord {
  id: number;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  stickerMeshes: Partial<Record<FaceKey, THREE.Mesh>>;
}

interface SmashBody {
  id: number;
  homePos: THREE.Vector3;
  homeQuat: THREE.Quaternion;
  startPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  piecePhase: 'scattered' | 'snapping' | 'assembled';
  snapElapsedMs: number;
}

type PhysicsPhase = 'normal' | 'smashed' | 'reassembling';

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

  // Normalize planar UVs to [0..1] across the front face so custom sticker/logo textures fit cleanly!
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  const half = size / 2;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    uv.setXY(i, THREE.MathUtils.clamp((px + half) / size, 0, 1), THREE.MathUtils.clamp((py + half) / size, 0, 1));
  }
  uv.needsUpdate = true;
  return geom;
}

/** Creates a crisp rounded hollow frame + subtle inner sheen for hovering a sticker cell */
function createHoverHighlightGroup(): THREE.Group {
  const group = new THREE.Group();
  group.renderOrder = 10;

  // Outer hollow frame (normalized to 1.0 x 1.0, scaled per style)
  const outer = createRoundedSquareShape(1.04, 0.14);
  const inner = createRoundedSquareShape(0.86, 0.09);
  outer.holes.push(inner);
  const frameGeom = new THREE.ShapeGeometry(outer, 5);
  const frameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const frameMesh = new THREE.Mesh(frameGeom, frameMat);
  frameMesh.position.z = 0.002;
  group.add(frameMesh);

  // Subtle bright inner glow wash
  const fillGeom = new THREE.ShapeGeometry(createRoundedSquareShape(0.88, 0.1), 5);
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fillMesh = new THREE.Mesh(fillGeom, fillMat);
  group.add(fillMesh);

  group.visible = false;
  return group;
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

/** Maps a solved cubie coordinate (x,y,z) on a face to its (col 0..2, row 0..2) grid tile for Picture Cube slicing */
function getFaceGridTile(face: FaceKey, x: number, y: number, z: number): { col: number; row: number } {
  if (face === 'F') return { col: x + 1, row: 1 - y };
  if (face === 'B') return { col: 1 - x, row: 1 - y };
  if (face === 'R') return { col: 1 - z, row: 1 - y };
  if (face === 'L') return { col: z + 1, row: 1 - y };
  if (face === 'U') return { col: x + 1, row: z + 1 };
  return { col: x + 1, row: 1 - z }; // D
}

export class CubeScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  public readonly cameraController: CubeCameraController;

  private cubeRoot = new THREE.Group();
  private pivotGroup = new THREE.Group();
  private cubieMeshes = new Map<number, CubieMeshRecord>();
  private pickableMeshes: THREE.Mesh[] = [];
  private activeCubieIds: number[] = [];
  private activeMoveId: MoveId | null = null;

  private visualStyle: CubeVisualStyle = 'stickered';
  private explodeFactor = 0;
  private physicsPhase: PhysicsPhase = 'normal';
  private smashBodies: SmashBody[] = [];
  private reassembleElapsedMs = 0;
  private onSmashPhaseChange?: (phase: PhysicsPhase, assembled: number, total: number) => void;

  private bodyGeometry: THREE.BufferGeometry;
  private stickeredTileGeom: THREE.BufferGeometry;
  private stickerlessTileGeom: THREE.BufferGeometry;
  private bodyMaterial: THREE.MeshStandardMaterial;
  private stickerlessBodyMaterial: THREE.MeshStandardMaterial;
  private faceMaterials: Record<FaceColor, THREE.MeshStandardMaterial>;
  private customTileMaterials: THREE.MeshStandardMaterial[] = [];
  private customTextures: THREE.Texture[] = [];
  private hoverHighlightGroup: THREE.Group;
  private hoveredTileMesh: THREE.Mesh | null = null;

  private appearance: CustomAppearance = {
    bgPreset: 'default',
    bgImageDataUrl: null,
    bgBlurPx: 4,
    bgDim: 0.35,
    faceColors: { ...DEFAULT_WCA_COLORS },
    faceImages: {},
    centerLogoDataUrl: null,
  };
  private loadedFaceImages = new Map<FaceKey, HTMLImageElement>();
  private loadedCenterLogo: HTMLImageElement | null = null;

  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private dirty = true;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialState: CubeState,
    callbacks?: {
      onBasisChange?: (basis: ViewBasis) => void;
      onSmashPhaseChange?: (phase: PhysicsPhase, assembled: number, total: number) => void;
    },
  ) {
    this.container = container;
    this.onSmashPhaseChange = callbacks?.onSmashPhaseChange;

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

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 120);
    this.cameraController = new CubeCameraController(
      this.camera,
      this.renderer.domElement,
      () => this.markDirty(),
      callbacks?.onBasisChange,
    );

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.88);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.32);
    this.keyLight.position.set(5, 9, 7);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xdbeafe, 0.58);
    this.fillLight.position.set(-7, -3, 5);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xe0e7ff, 0.48);
    this.rimLight.position.set(-4, 6, -8);
    this.scene.add(this.rimLight);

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
      W: this.makeColorMaterial(DEFAULT_WCA_COLORS.W, 0.24),
      Y: this.makeColorMaterial(DEFAULT_WCA_COLORS.Y, 0.26),
      G: this.makeColorMaterial(DEFAULT_WCA_COLORS.G, 0.28),
      B: this.makeColorMaterial(DEFAULT_WCA_COLORS.B, 0.28),
      R: this.makeColorMaterial(DEFAULT_WCA_COLORS.R, 0.26),
      O: this.makeColorMaterial(DEFAULT_WCA_COLORS.O, 0.26),
    };

    this.scene.add(this.cubeRoot);
    this.cubeRoot.add(this.pivotGroup);
    this.hoverHighlightGroup = createHoverHighlightGroup();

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

  private makeColorMaterial(hex: string, roughness: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex),
      roughness,
      metalness: 0.04,
    });
  }

  public getCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  public getDomElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public getPickableMeshes(): THREE.Mesh[] {
    return this.pickableMeshes;
  }

  /** Highlights the exact hovered sticker cell (or closest face of a hovered cubie) cleanly without mutating shared materials. */
  public setHoveredHit(hitMesh: THREE.Mesh | null, worldNormal?: THREE.Vector3): void {
    let targetTile: THREE.Mesh | null = null;

    if (hitMesh) {
      if (hitMesh.userData.isSticker) {
        targetTile = hitMesh;
      } else {
        const cubieId = hitMesh.userData.cubieId as number | undefined;
        const rec = cubieId !== undefined ? this.cubieMeshes.get(cubieId) : undefined;
        if (rec) {
          if (worldNormal) {
            // Find the cubie's sticker whose local outward normal aligns best with worldNormal
            const invQuat = new THREE.Quaternion();
            rec.group.getWorldQuaternion(invQuat).invert();
            const localN = worldNormal.clone().applyQuaternion(invQuat);
            let bestFace: FaceKey | null = null;
            let bestDot = 0.4;
            for (const [fk, tile] of Object.entries(rec.stickerMeshes) as [FaceKey, THREE.Mesh | undefined][]) {
              if (!tile) continue;
              const o = FACE_ORIENTATIONS[fk].pos;
              const d = localN.x * o[0] + localN.y * o[1] + localN.z * o[2];
              if (d > bestDot) {
                bestDot = d;
                bestFace = fk;
              }
            }
            if (bestFace) targetTile = rec.stickerMeshes[bestFace] ?? null;
          }
          if (!targetTile) {
            // Fallback (e.g. scattered cubie body hit): highlight first visible sticker on that cubie
            targetTile = Object.values(rec.stickerMeshes).find((t): t is THREE.Mesh => Boolean(t)) ?? null;
          }
        }
      }
    }

    if (targetTile === this.hoveredTileMesh) return;
    this.hoveredTileMesh = targetTile;

    if (!targetTile) {
      this.hoverHighlightGroup.visible = false;
      this.hoverHighlightGroup.parent?.remove(this.hoverHighlightGroup);
      this.markDirty();
      return;
    }

    const isStickerless = this.visualStyle === 'stickerless';
    const scale = isStickerless ? 0.92 : 0.81;
    const zOffset = isStickerless ? 0.044 : 0.025;
    this.hoverHighlightGroup.scale.set(scale, scale, 1);
    this.hoverHighlightGroup.position.set(0, 0, zOffset);
    this.hoverHighlightGroup.rotation.set(0, 0, 0);
    targetTile.add(this.hoverHighlightGroup);
    this.hoverHighlightGroup.visible = true;
    this.markDirty();
  }

  public clearHoveredHit(): void {
    this.setHoveredHit(null);
  }

  /** Returns only meshes belonging to cubies that are still scattered during Smash mode. */
  public getScatteredPickableMeshes(): THREE.Mesh[] {
    if (this.physicsPhase !== 'smashed') return [];
    const scatteredIds = new Set<number>();
    for (const b of this.smashBodies) {
      if (b.piecePhase === 'scattered') scatteredIds.add(b.id);
    }
    return this.pickableMeshes.filter((m) => scatteredIds.has(m.userData.cubieId as number));
  }

  public getManualAssemblyProgress(): { assembled: number; total: number } {
    const total = this.smashBodies.length || 26;
    let assembled = 0;
    for (const b of this.smashBodies) {
      if (b.piecePhase !== 'scattered') assembled += 1;
    }
    return { assembled, total };
  }

  /** Manually snaps a single scattered cubie back into its exact slot on the Rubik's cube! */
  public snapSingleCubie(cubieId: number): {
    snapped: boolean;
    assembled: number;
    total: number;
    allDone: boolean;
  } {
    if (this.physicsPhase !== 'smashed') {
      return { snapped: false, assembled: 26, total: 26, allDone: true };
    }
    const body = this.smashBodies.find((b) => b.id === cubieId && b.piecePhase === 'scattered');
    if (!body) {
      const prog = this.getManualAssemblyProgress();
      return { snapped: false, ...prog, allDone: prog.assembled >= prog.total };
    }

    const rec = this.cubieMeshes.get(body.id);
    if (rec) {
      body.startPos.copy(rec.group.position);
      body.startQuat.copy(rec.group.quaternion);
    }
    body.piecePhase = 'snapping';
    body.snapElapsedMs = 0;
    body.vel.set(0, 0, 0);
    body.angVel.set(0, 0, 0);

    const prog = this.getManualAssemblyProgress();
    this.onSmashPhaseChange?.('smashed', prog.assembled, prog.total);
    this.markDirty();
    return {
      snapped: true,
      assembled: prog.assembled,
      total: prog.total,
      allDone: prog.assembled >= prog.total,
    };
  }

  public getCurrentSpacing(): number {
    return BASE_SPACING + this.explodeFactor * MAX_EXPLODE_EXTRA;
  }

  public isSmashed(): boolean {
    return this.physicsPhase !== 'normal';
  }

  public getPhysicsPhase(): PhysicsPhase {
    return this.physicsPhase;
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
      this.ambientLight.intensity = 0.88;
      this.keyLight.intensity = 1.32;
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

  /** Sets Exploded View spread (0 = normal compact cube, 1 = fully spread apart, still turnable!) */
  public setExplodeFactor(factor: number, currentState: CubeState): void {
    this.explodeFactor = THREE.MathUtils.clamp(factor, 0, 1);
    if (this.physicsPhase !== 'normal') return;
    const spacing = this.getCurrentSpacing();
    for (const cubie of currentState.cubies) {
      const rec = this.cubieMeshes.get(cubie.id);
      if (!rec) continue;
      rec.group.position.set(cubie.x * spacing, cubie.y * spacing, cubie.z * spacing);
    }
    this.markDirty();
  }

  public getExplodeFactor(): number {
    return this.explodeFactor;
  }

  /** Applies custom 6-face colors, picture-cube face images, and center logo. */
  public async applyCustomAppearance(
    appearance: CustomAppearance,
    currentState: CubeState,
  ): Promise<void> {
    this.appearance = {
      ...appearance,
      faceColors: { ...appearance.faceColors },
      faceImages: { ...appearance.faceImages },
    };

    // Update base 6 face colors immediately
    for (const key of ['W', 'Y', 'G', 'B', 'R', 'O'] as const) {
      this.faceMaterials[key].color.set(this.appearance.faceColors[key] || DEFAULT_WCA_COLORS[key]);
    }

    // Preload any custom face images & center logo
    const loadImg = (src: string): Promise<HTMLImageElement | null> =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });

    this.loadedFaceImages.clear();
    const promises: Promise<void>[] = [];

    for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
      const src = this.appearance.faceImages[face];
      if (src) {
        promises.push(
          loadImg(src).then((img) => {
            if (img) this.loadedFaceImages.set(face, img);
          }),
        );
      }
    }

    if (this.appearance.centerLogoDataUrl) {
      promises.push(
        loadImg(this.appearance.centerLogoDataUrl).then((img) => {
          this.loadedCenterLogo = img;
        }),
      );
    } else {
      this.loadedCenterLogo = null;
    }

    if (promises.length > 0) {
      await Promise.all(promises);
    }
    // Never wipe active smash/reassembly physics state when async textures finish loading
    if (this.physicsPhase === 'normal') {
      this.syncFromState(currentState);
    }
  }

  /** Physics explosion: scatters all 26 cubies outward within a visible bounded arena! */
  public smash(): void {
    if (this.physicsPhase === 'smashed') return;
    this.physicsPhase = 'smashed';
    this.smashBodies = [];

    for (const rec of this.cubieMeshes.values()) {
      const homePos = rec.group.position.clone();
      const homeQuat = rec.group.quaternion.clone();

      const dir = homePos.lengthSq() > 0.01 ? homePos.clone().normalize() : new THREE.Vector3(0, 1, 0);
      const speed = 4.2 + Math.random() * 4.8;
      const vel = new THREE.Vector3(
        dir.x * speed + (Math.random() - 0.5) * 3.4,
        Math.abs(dir.y) * 4.6 + 3.2 + Math.random() * 4.2,
        dir.z * speed + (Math.random() - 0.5) * 3.4,
      );
      const angVel = new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      );

      this.smashBodies.push({
        id: rec.id,
        homePos,
        homeQuat,
        startPos: homePos.clone(),
        startQuat: homeQuat.clone(),
        vel,
        angVel,
        piecePhase: 'scattered',
        snapElapsedMs: 0,
      });
    }

    this.cameraController.setFreeOrbitOverride(true);
    this.cameraController.triggerShake(0.42, 420);
    this.onSmashPhaseChange?.('smashed', 0, this.smashBodies.length);
    this.markDirty();
  }

  /** Magnetically pulls all remaining scattered cubies smoothly back to their exact pre-smash pose! */
  public reassemble(): void {
    if (this.physicsPhase !== 'smashed') return;
    this.physicsPhase = 'reassembling';
    this.reassembleElapsedMs = 0;

    for (const body of this.smashBodies) {
      const rec = this.cubieMeshes.get(body.id);
      if (!rec) continue;
      body.startPos.copy(rec.group.position);
      body.startQuat.copy(rec.group.quaternion);
    }

    this.onSmashPhaseChange?.('reassembling', this.smashBodies.length, this.smashBodies.length);
    this.markDirty();
  }

  public resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.cameraController.updateViewport(width, height);
    this.markDirty();
  }

  private disposeCustomTileResources(): void {
    for (const m of this.customTileMaterials) m.dispose();
    for (const t of this.customTextures) t.dispose();
    this.customTileMaterials = [];
    this.customTextures = [];
  }

  private createCroppedFaceTexture(
    img: HTMLImageElement,
    col: number,
    row: number,
    bgHex: string,
  ): THREE.CanvasTexture {
    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, size, size);

    // Center-crop image into square then extract (col, row) of 3x3 grid
    const minDim = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx0 = ((img.naturalWidth || img.width) - minDim) / 2;
    const sy0 = ((img.naturalHeight || img.height) - minDim) / 2;
    const tileSrc = minDim / 3;

    ctx.drawImage(
      img,
      sx0 + col * tileSrc,
      sy0 + row * tileSrc,
      tileSrc,
      tileSrc,
      0,
      0,
      size,
      size,
    );

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.customTextures.push(tex);
    return tex;
  }

  private createCenterLogoTexture(img: HTMLImageElement, bgHex: string): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, size, size);

    const pad = 28;
    const maxW = size - pad * 2;
    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const scale = Math.min(maxW / iw, maxW / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.customTextures.push(tex);
    return tex;
  }

  private resolveTileMaterial(
    face: FaceKey,
    color: FaceColor,
    x: number,
    y: number,
    z: number,
  ): THREE.MeshStandardMaterial {
    // Check if user uploaded a 3x3 Picture Cube image for this color's home face
    const colorToHomeFace: Record<FaceColor, FaceKey> = {
      W: 'U',
      Y: 'D',
      G: 'F',
      B: 'B',
      R: 'R',
      O: 'L',
    };
    const homeFace = colorToHomeFace[color];
    const customFaceImg = this.loadedFaceImages.get(homeFace);

    if (customFaceImg) {
      // Slice based on cubie's current grid slot on that face
      const { col, row } = getFaceGridTile(face, x, y, z);
      const tex = this.createCroppedFaceTexture(
        customFaceImg,
        col,
        row,
        this.appearance.faceColors[color],
      );
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.28,
        metalness: 0.04,
      });
      this.customTileMaterials.push(mat);
      return mat;
    }

    // Check center logo on White center cubie
    const isCenter =
      (Math.abs(x) + Math.abs(y) + Math.abs(z) === 1) && color === 'W';
    if (isCenter && this.loadedCenterLogo) {
      const tex = this.createCenterLogoTexture(
        this.loadedCenterLogo,
        this.appearance.faceColors.W,
      );
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.24,
        metalness: 0.04,
      });
      this.customTileMaterials.push(mat);
      return mat;
    }

    return this.faceMaterials[color];
  }

  public syncFromState(state: CubeState): void {
    this.clearHoveredHit();
    this.physicsPhase = 'normal';
    this.cameraController.setFreeOrbitOverride(false);
    this.smashBodies = [];
    this.activeCubieIds = [];
    this.activeMoveId = null;
    this.pivotGroup.rotation.set(0, 0, 0);

    for (const rec of this.cubieMeshes.values()) {
      rec.group.parent?.remove(rec.group);
    }
    this.cubieMeshes.clear();
    this.pickableMeshes = [];
    this.disposeCustomTileResources();

    const isStickerless = this.visualStyle === 'stickerless';
    const tileGeom = isStickerless ? this.stickerlessTileGeom : this.stickeredTileGeom;
    const tileOffset = isStickerless ? CUBIE_SIZE * 0.485 : CUBIE_SIZE * 0.495;
    const bodyMat = isStickerless ? this.stickerlessBodyMaterial : this.bodyMaterial;
    const spacing = this.getCurrentSpacing();

    for (const cubie of state.cubies) {
      if (cubie.x === 0 && cubie.y === 0 && cubie.z === 0) continue;

      const group = new THREE.Group();
      group.position.set(cubie.x * spacing, cubie.y * spacing, cubie.z * spacing);

      const bodyMesh = new THREE.Mesh(this.bodyGeometry, bodyMat);
      bodyMesh.userData.cubieId = cubie.id;
      if (isStickerless) {
        bodyMesh.scale.setScalar(0.94);
      }
      group.add(bodyMesh);
      this.pickableMeshes.push(bodyMesh);

      const stickerMeshes: Partial<Record<FaceKey, THREE.Mesh>> = {};
      for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
        const color = cubie.stickers[face];
        if (!color) continue;

        const orient = FACE_ORIENTATIONS[face];
        const tileMat = this.resolveTileMaterial(face, color, cubie.x, cubie.y, cubie.z);
        const tile = new THREE.Mesh(tileGeom, tileMat);
        tile.userData.cubieId = cubie.id;
        tile.userData.isSticker = true;
        tile.userData.faceKey = face;
        tile.position.set(
          orient.pos[0] * tileOffset,
          orient.pos[1] * tileOffset,
          orient.pos[2] * tileOffset,
        );
        tile.rotation.set(orient.rot[0], orient.rot[1], orient.rot[2]);
        group.add(tile);
        this.pickableMeshes.push(tile);
        stickerMeshes[face] = tile;
      }

      this.cubeRoot.add(group);
      this.cubieMeshes.set(cubie.id, { id: cubie.id, group, bodyMesh, stickerMeshes });
    }

    this.onSmashPhaseChange?.('normal', 26, 26);
    this.markDirty();
  }

  public beginTurnAnimation(moveId: MoveId, state: CubeState): void {
    if (this.physicsPhase !== 'normal') return;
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

  public updateTurnAnimation(moveId: MoveId, easedProgress: number): void {
    if (this.activeMoveId !== moveId || this.physicsPhase !== 'normal') return;
    const spec = getMoveSpec(moveId);
    const angle = spec.dir * (Math.PI / 2) * easedProgress;
    this.pivotGroup.rotation.set(
      spec.axis === 'x' ? angle : 0,
      spec.axis === 'y' ? angle : 0,
      spec.axis === 'z' ? angle : 0,
    );
    this.markDirty();
  }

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

    const spacing = this.getCurrentSpacing();
    for (const id of this.activeCubieIds) {
      const rec = this.cubieMeshes.get(id);
      if (!rec) continue;
      this.cubeRoot.attach(rec.group);

      rec.group.position.set(
        Math.round(rec.group.position.x / spacing) * spacing,
        Math.round(rec.group.position.y / spacing) * spacing,
        Math.round(rec.group.position.z / spacing) * spacing,
      );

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

  private tickPhysics(dtMs: number): boolean {
    if (this.physicsPhase === 'normal') return false;
    const dt = Math.min(0.035, dtMs / 1000);

    if (this.physicsPhase === 'smashed') {
      let anyMoving = false;
      let allAssembled = true;

      for (const body of this.smashBodies) {
        const rec = this.cubieMeshes.get(body.id);
        if (!rec) continue;

        if (body.piecePhase === 'assembled') continue;

        if (body.piecePhase === 'snapping') {
          allAssembled = false;
          anyMoving = true;
          body.snapElapsedMs += dtMs;
          const t = Math.min(1, body.snapElapsedMs / SINGLE_SNAP_DURATION_MS);
          const inv = 1 - t;
          const eased = 1 - inv * inv * inv;

          rec.group.position.lerpVectors(body.startPos, body.homePos, eased);
          rec.group.quaternion.slerpQuaternions(body.startQuat, body.homeQuat, eased);

          if (t >= 1) {
            rec.group.position.copy(body.homePos);
            rec.group.quaternion.copy(body.homeQuat);
            body.piecePhase = 'assembled';
          }
          continue;
        }

        // Scattered cubie physics within bounded visible arena so every piece is clickable!
        allAssembled = false;
        body.vel.y += SMASH_GRAVITY * dt;
        rec.group.position.addScaledVector(body.vel, dt);

        if (rec.group.position.x > SMASH_ARENA_BOUND) {
          rec.group.position.x = SMASH_ARENA_BOUND;
          body.vel.x = -Math.abs(body.vel.x) * 0.55;
        } else if (rec.group.position.x < -SMASH_ARENA_BOUND) {
          rec.group.position.x = -SMASH_ARENA_BOUND;
          body.vel.x = Math.abs(body.vel.x) * 0.55;
        }

        if (rec.group.position.z > SMASH_ARENA_BOUND) {
          rec.group.position.z = SMASH_ARENA_BOUND;
          body.vel.z = -Math.abs(body.vel.z) * 0.55;
        } else if (rec.group.position.z < -SMASH_ARENA_BOUND) {
          rec.group.position.z = -SMASH_ARENA_BOUND;
          body.vel.z = Math.abs(body.vel.z) * 0.55;
        }

        if (rec.group.position.y < SMASH_FLOOR_Y) {
          rec.group.position.y = SMASH_FLOOR_Y;
          if (Math.abs(body.vel.y) > 0.6) {
            body.vel.y = -body.vel.y * 0.45;
            body.vel.x *= 0.8;
            body.vel.z *= 0.8;
            body.angVel.multiplyScalar(0.75);
          } else {
            body.vel.y = 0;
            body.vel.x *= 0.72;
            body.vel.z *= 0.72;
            body.angVel.multiplyScalar(0.65);
          }
        }

        rec.group.rotation.x += body.angVel.x * dt;
        rec.group.rotation.y += body.angVel.y * dt;
        rec.group.rotation.z += body.angVel.z * dt;

        if (body.vel.lengthSq() > 0.008 || body.angVel.lengthSq() > 0.01) {
          anyMoving = true;
        }
      }

      if (allAssembled && this.smashBodies.length > 0) {
        const total = this.smashBodies.length;
        this.physicsPhase = 'normal';
        this.cameraController.setFreeOrbitOverride(false);
        this.smashBodies = [];
        this.onSmashPhaseChange?.('normal', total, total);
        return true;
      }

      return anyMoving;
    }

    // Reassembling phase (auto-reassemble once cooldown expires)
    this.reassembleElapsedMs += dtMs;
    const t = Math.min(1, this.reassembleElapsedMs / REASSEMBLE_DURATION_MS);
    const inv = 1 - t;
    const eased = 1 - inv * inv * inv;

    for (const body of this.smashBodies) {
      const rec = this.cubieMeshes.get(body.id);
      if (!rec) continue;
      rec.group.position.lerpVectors(body.startPos, body.homePos, eased);
      rec.group.quaternion.slerpQuaternions(body.startQuat, body.homeQuat, eased);
    }

    if (t >= 1) {
      const total = this.smashBodies.length;
      this.physicsPhase = 'normal';
      this.cameraController.setFreeOrbitOverride(false);
      this.smashBodies = [];
      this.onSmashPhaseChange?.('normal', total, total);
    }
    return true;
  }

  public renderIfNeeded(dtMs: number): void {
    const camMoved = this.cameraController.tick(dtMs);
    const physMoved = this.tickPhysics(dtMs);
    if (camMoved || physMoved || this.dirty) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
    }
  }

  public renderNow(): void {
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.disposeCustomTileResources();
    this.hoverHighlightGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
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
