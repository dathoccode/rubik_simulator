import { mapViewRelativeMove } from './moves';
import type { FaceKey, IntVec3, LayerCoord, MoveId, ViewBasis } from './types';

function dotInt(a: IntVec3, b: IntVec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function resolveViewFace(worldNormal: IntVec3, basis: ViewBasis): FaceKey {
  if (dotInt(worldNormal, basis.U) === 1) return 'U';
  if (dotInt(worldNormal, basis.U) === -1) return 'D';
  if (dotInt(worldNormal, basis.F) === 1) return 'F';
  if (dotInt(worldNormal, basis.F) === -1) return 'B';
  if (dotInt(worldNormal, basis.R) === 1) return 'R';
  return 'L';
}

/**
 * Pure cell-based mouse wheel rule table:
 *
 * - Face U (and opposite D):
 *   - Cells 1,2,3 (vf = -1): UP -> B', DOWN -> B
 *   - Cells 4,5,6 (vf =  0): UP -> S,  DOWN -> S'
 *   - Cells 7,8,9 (vf = +1): UP -> F,  DOWN -> F'
 *
 * - Face F (and opposite B):
 *   - Cells 1,4,7 (vr = -1): UP -> L', DOWN -> L
 *   - Cells 2,5,8 (vr =  0): UP -> M', DOWN -> M
 *   - Cells 3,6,9 (vr = +1): UP -> R,  DOWN -> R'
 *
 * - Face R (and opposite L):
 *   - Cells 1,2,3 (vu = +1): UP -> U', DOWN -> U
 *   - Cells 4,5,6 (vu =  0): UP -> E', DOWN -> E
 *   - Cells 7,8,9 (vu = -1): UP -> D,  DOWN -> D'
 */
export function resolveLogicalWheelMove(
  viewFace: FaceKey,
  viewCoord: { vr: LayerCoord; vu: LayerCoord; vf: LayerCoord },
  wheelUp: boolean,
): MoveId {
  if (viewFace === 'U' || viewFace === 'D') {
    if (viewCoord.vf === -1) return wheelUp ? "B'" : 'B';
    if (viewCoord.vf === 0) return wheelUp ? 'S' : "S'";
    return wheelUp ? 'F' : "F'";
  }

  if (viewFace === 'F' || viewFace === 'B') {
    if (viewCoord.vr === -1) return wheelUp ? "L'" : 'L';
    if (viewCoord.vr === 0) return wheelUp ? "M'" : 'M';
    return wheelUp ? 'R' : "R'";
  }

  // viewFace === 'R' || viewFace === 'L'
  if (viewCoord.vu === 1) return wheelUp ? "U'" : 'U';
  if (viewCoord.vu === 0) return wheelUp ? "E'" : 'E';
  return wheelUp ? 'D' : "D'";
}

/**
 * Resolves the exact physical MoveId (and logical MoveId) for a mouse wheel scroll
 * over a hovered cubie coordinate and world face normal under the active view basis.
 */
export function resolveWorldWheelMove(
  cubieCoord: IntVec3,
  worldNormal: IntVec3,
  wheelUp: boolean,
  basis: ViewBasis,
  useDynamicAxis: boolean,
): { logicalMove: MoveId; physicalMove: MoveId } {
  const effectiveBasis: ViewBasis = useDynamicAxis
    ? basis
    : { R: [1, 0, 0], U: [0, 1, 0], F: [0, 0, 1] };

  const viewFace = resolveViewFace(worldNormal, effectiveBasis);
  const vr = dotInt(cubieCoord, effectiveBasis.R) as LayerCoord;
  const vu = dotInt(cubieCoord, effectiveBasis.U) as LayerCoord;
  const vf = dotInt(cubieCoord, effectiveBasis.F) as LayerCoord;

  const logicalMove = resolveLogicalWheelMove(viewFace, { vr, vu, vf }, wheelUp);
  const physicalMove = useDynamicAxis
    ? mapViewRelativeMove(logicalMove, effectiveBasis)
    : logicalMove;

  return { logicalMove, physicalMove };
}
