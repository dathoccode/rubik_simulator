export type Axis = 'x' | 'y' | 'z';
export type TurnDir = 1 | -1;
export type LayerCoord = -1 | 0 | 1;

export type FaceKey = 'U' | 'D' | 'F' | 'B' | 'R' | 'L';
export type FaceColor = 'W' | 'Y' | 'G' | 'B' | 'R' | 'O';

export type BaseMove =
  | 'R' | 'L' | 'U' | 'D' | 'F' | 'B'
  | 'M' | 'E' | 'S'
  | 'r' | 'l' | 'u' | 'd' | 'f' | 'b'
  | 'x' | 'y' | 'z';

export type MoveId = BaseMove | `${BaseMove}'`;

export type DoubleMoveId = 'R2' | 'L2' | 'U2' | 'D2' | 'F2' | 'B2' | 'M2';

export type ActionId =
  | 'act:scramble'
  | 'act:reset'
  | 'act:undo'
  | 'act:redo'
  | 'act:smash'
  | 'act:resetCamera';

export type BindableId = MoveId | DoubleMoveId | ActionId;

export type MoveCategory = 'face' | 'slice' | 'wide' | 'rotation';

export interface MoveSpec {
  id: MoveId;
  base: BaseMove;
  prime: boolean;
  inverse: MoveId;
  axis: Axis;
  dir: TurnDir;
  layers: readonly LayerCoord[];
  category: MoveCategory;
  /** Whether this move counts as a face/slice/wide turn (not a whole-cube rotation) for move count / timer start */
  countsAsTurn: boolean;
}

export type IntVec3 = readonly [LayerCoord, LayerCoord, LayerCoord];

/** Orthonormal right-handed signed-axis basis representing current view orientation */
export interface ViewBasis {
  R: IntVec3;
  U: IntVec3;
  F: IntVec3;
}

export interface CubieState {
  /** Immutable unique cubie index 0..26 */
  readonly id: number;
  x: LayerCoord;
  y: LayerCoord;
  z: LayerCoord;
  stickers: Record<FaceKey, FaceColor | null>;
}

export type ThemeMode = 'dark' | 'light';
export type CubeVisualStyle = 'stickered' | 'stickerless';
export type CameraMode = 'peek' | 'orbit';
export type KeyPresetId = 'notation' | 'cstimer' | 'custom';
export type Locale = 'vi' | 'en';

export type BackgroundPresetId = 'default' | 'space' | 'neon' | 'carbon' | 'wood' | 'custom';

export interface CustomAppearance {
  bgPreset: BackgroundPresetId;
  bgImageDataUrl: string | null;
  bgBlurPx: number;
  bgDim: number; // 0..0.85
  faceColors: Record<FaceColor, string>;
  faceImages: Partial<Record<FaceKey, string>>; // DataURL for 3x3 picture-cube face
  centerLogoDataUrl: string | null; // Optional logo on U center sticker
}

export interface SolveRecord {
  id: string;
  timeMs: number;
  moves: number;
  tps: number;
  scramble: string;
  timestamp: number;
}

export interface SavedScrambleSlot {
  id: string;
  title: string;
  scrambleNotation: string;
  movesDone: MoveId[];
  elapsedMs: number;
  updatedAt: number;
  syncedToCloud: boolean;
}

export type RankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master'
  | 'grandmaster';

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  elo: number;
  wins: number;
  losses: number;
  bestMs: number | null;
  solvesCount: number;
  isGuest?: boolean;
}
