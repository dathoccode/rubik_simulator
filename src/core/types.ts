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
export type KeyPresetId = 'notation' | 'cstimer';
export type Locale = 'vi' | 'en';

export interface SolveRecord {
  id: string;
  timeMs: number;
  moves: number;
  tps: number;
  scramble: string;
  timestamp: number;
}
