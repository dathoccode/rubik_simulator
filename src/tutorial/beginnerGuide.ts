import { getInverseMove, parseNotation } from '../core/moves';
import type { MoveId } from '../core/types';

export interface TutorialStep {
  id: number;
  titleVi: string;
  titleEn: string;
  goalVi: string;
  goalEn: string;
  explanationVi: string;
  explanationEn: string;
  tipVi: string;
  tipEn: string;
  formulaDisplay: string;
  extraFormulaVi?: string;
  extraFormulaEn?: string;
  /** Moves that solve the demo case cleanly back to solved cube */
  solutionNotation: string;
}

export const BEGINNER_STEPS: readonly TutorialStep[] = [
  {
    id: 1,
    titleVi: 'Bước 1: Dấu cộng trắng (White Cross)',
    titleEn: 'Step 1: White Cross',
    goalVi: 'Tạo hình dấu cộng (+) màu Trắng ở mặt trên sao cho màu cạnh hông khớp với 4 tâm xung quanh.',
    goalEn: 'Form a White plus (+) on top while matching each edge side color with its side center.',
    explanationVi:
      'Tâm của mỗi mặt là cố định, vì vậy màu của mặt đó chính là màu của viên tâm. Hãy đưa 4 viên cạnh có màu Trắng lên quanh tâm Trắng. Nếu viên cạnh đã nằm đúng vị trí nhưng bị lật ngược màu (màu Trắng quay ra mặt trước thay vì hướng lên trên), dùng công thức ngắn bên dưới để lật lại mà không phá các cạnh khác.',
    explanationEn:
      'Center pieces never move relative to each other, so each center defines its face color. Bring the 4 White edges around the White center while matching side colors. If an edge is in the right slot but flipped upside-down, use the short sequence below to flip it cleanly.',
    tipVi: 'Mẹo: Luôn kiểm tra 2 màu cùng lúc — mặt trên Trắng VÀ mặt hông trùng màu tâm bên dưới.',
    tipEn: 'Tip: Always check both colors — White on top AND side color matching the side center.',
    formulaDisplay: "F  U'  R  U",
    solutionNotation: "F U' R U",
  },
  {
    id: 2,
    titleVi: 'Bước 2: Hoàn thiện 4 góc tầng 1 (Sexy Move)',
    titleEn: 'Step 2: First Layer Corners (Sexy Move)',
    goalVi: 'Hoàn thành toàn bộ mặt Trắng và dải màu đều nhau ở tầng 1.',
    goalEn: 'Complete the entire White face and matching bottom row around all four sides.',
    explanationVi:
      'Đưa viên góc cần lắp vào vị trí ngay phía trên khe của nó (góc trên-trước-phải UFR), sau đó lặp lại bộ 4 bước kinh điển "Sexy Move" (R U R\' U\') từ 1, 3 hoặc 5 lần. Chỉ cần 1 công thức duy nhất này, viên góc sẽ tự xoay đúng chiều và rơi gọn xuống tầng dưới!',
    explanationEn:
      'Place the target corner directly above its destination slot (front-right-top), then repeat the famous 4-move "Sexy Move" (R U R\' U\') 1, 3, or 5 times until the corner drops neatly into place with matching side colors.',
    tipVi: 'Mẹo: Hãy thuộc nằm lòng R U R\' U\' — đây là chuỗi cơ bản nhất của mọi speedcuber!',
    tipEn: 'Tip: Memorize R U R\' U\' — it is the single most useful trigger in all of cubing!',
    formulaDisplay: "R  U  R'  U'",
    solutionNotation: "R U R' U'",
  },
  {
    id: 3,
    titleVi: 'Bước 3: Ghép 4 cạnh tầng giữa (Tầng 2)',
    titleEn: 'Step 3: Middle Layer Edges (F2L Layer 2)',
    goalVi: 'Đưa 4 viên cạnh không chứa màu Vàng vào đúng 4 khe giữa của tầng 2.',
    goalEn: 'Insert the 4 non-Yellow edges into their matching middle-layer slots.',
    explanationVi:
      'Tìm một viên cạnh ở tầng trên không có màu Vàng. Xoay tầng U sao cho mặt hông của viên cạnh trùng màu tâm tạo hình chữ T. Sau đó nhìn màu mặt trên của viên cạnh xem nó cần đi sang khe bên Phải hay bên Trái: đẩy xa khe trước, nhấc góc tầng 1 lên ghép cặp, rồi đưa cả cặp vào khe!',
    explanationEn:
      'Find a top-layer edge without Yellow. Align its front sticker with the matching center to form a T. Look at its top color to see if it belongs to the Right or Left slot: push away from the target, pair it with the corner, and insert both together.',
    tipVi: 'Lắp sang khe Trái (đối xứng): U\' L\' U L U F U\' F\'',
    tipEn: 'Left-slot mirror formula: U\' L\' U L U F U\' F\'',
    formulaDisplay: "U  R  U'  R'  U'  F'  U  F",
    extraFormulaVi: "Trường hợp lắp sang Trái: U' L' U L U F U' F'",
    extraFormulaEn: "Insert Left mirror: U' L' U L U F U' F'",
    solutionNotation: "U R U' R' U' F' U F",
  },
  {
    id: 4,
    titleVi: 'Bước 4: Dấu cộng vàng mặt trên (Yellow Cross)',
    titleEn: 'Step 4: Top Layer Cross (OLL Edges)',
    goalVi: 'Tạo hình dấu cộng (+) trên mặt trên mà không làm xáo trộn 2 tầng dưới.',
    goalEn: 'Create a plus (+) shape on the top layer without disturbing the bottom two layers.',
    explanationVi:
      'Quan sát các viên cạnh mặt trên (chưa cần quan tâm các góc). Chỉ có 3 hình dạng: Chấm đơn → Chữ L ngược (đặt 2 cạnh hướng về 9h và 12h) → Đường thẳng ngang (đặt nằm ngang 9h–3h). Công thức F (R U R\' U\') F\' sẽ biến Chấm → Chữ L → Đường thẳng → Dấu cộng!',
    explanationEn:
      'Look only at the top edges. You will see one of 3 patterns: Dot → L-shape (hold at 9 & 12 o\'clock) → Horizontal Line (hold left-to-right). Applying F (R U R\' U\') F\' progresses Dot → L → Line → Cross!',
    tipVi: 'Mẹo dễ nhớ: Chỉ là mở F, làm 1 lần Sexy Move (R U R\' U\'), rồi đóng F\' lại!',
    tipEn: 'Easy mnemonic: Just F, then Sexy Move (R U R\' U\'), then F\'!',
    formulaDisplay: "F  R  U  R'  U'  F'",
    solutionNotation: "F R U R' U' F'",
  },
  {
    id: 5,
    titleVi: 'Bước 5: Phủ kín mặt trên (Công thức Sune)',
    titleEn: 'Step 5: Orient Top Corners (Sune)',
    goalVi: 'Lật toàn bộ 4 góc mặt trên hướng lên trên để hoàn thành trọn vẹn mặt trên.',
    goalEn: 'Orient all 4 top corners so the entire top face becomes a single solid color.',
    explanationVi:
      'Khi đã có dấu cộng, công thức Sune (R U R\' U R U2 R\') dùng để xoay 3 góc mặt trên cùng lúc. Nếu thấy hình "con cá" (đúng 1 góc hướng lên trên), đặt góc đó ở góc trước-trái (UFL) rồi làm Sune 1–2 lần. Nếu có 0 hoặc 2 góc hướng lên, cứ làm Sune sẽ chuyển về hình con cá!',
    explanationEn:
      'With the cross done, the Sune algorithm (R U R\' U R U2 R\') twists 3 corners at once. If you see the "fish" shape (exactly 1 oriented corner), place it at front-left (UFL) and run Sune 1–2 times. With 0 or 2 oriented corners, run Sune to reach the fish!',
    tipVi: 'Mẹo nhớ nhịp Sune: Lên - Qua - Xuống - Qua - Lên - Qua Qua - Xuống.',
    tipEn: 'Rhythm tip: Up, push, down, push, up, push-push, down!',
    formulaDisplay: "R  U  R'  U  R  U2  R'",
    solutionNotation: "R U R' U R U2 R'",
  },
  {
    id: 6,
    titleVi: 'Bước 6: Đưa 4 góc tầng 3 về đúng vị trí',
    titleEn: 'Step 6: Position Last Layer Corners',
    goalVi: 'Sắp xếp cả 4 góc tầng 3 nằm đúng giữa 3 mặt màu của chúng (Niklas).',
    goalEn: 'Move all 4 top corners into their correct positions between their matching side centers.',
    explanationVi:
      'Tìm một viên góc tầng trên đã nằm đúng vị trí (3 màu trên viên góc trùng với 3 tâm xung quanh nó), đặt góc đó ở vị trí trước-phải (UFR). Dùng công thức Niklas (U R U\' L\' U R\' U\' L) để xoay vòng 3 góc còn lại mà giữ nguyên góc UFR. Lặp 1–2 lần cả 4 góc sẽ khớp vị trí!',
    explanationEn:
      'Find one top corner that sits between its 3 matching centers and hold it at front-right (UFR). Run the Niklas cycle (U R U\' L\' U R\' U\' L) to cycle the other 3 corners while keeping UFR fixed. Repeat 1–2 times until all 4 corners match!',
    tipVi: 'Nếu chưa có góc nào đúng vị trí, chạy công thức 1 lần từ bất kỳ hướng nào sẽ tạo ra 1 góc đúng.',
    tipEn: 'If no corner is in the right spot yet, run the algorithm once from any angle to create one.',
    formulaDisplay: "U  R  U'  L'  U  R'  U'  L",
    solutionNotation: "U R U' L' U R' U' L",
  },
  {
    id: 7,
    titleVi: 'Bước 7: Hoàn thiện 3 cạnh cuối (Về đích!)',
    titleEn: 'Step 7: Cycle Final 3 Edges (Finish!)',
    goalVi: 'Hoán vị 3 viên cạnh cuối cùng của tầng 3 để giải hoàn chỉnh khối Rubik 3×3!',
    goalEn: 'Cycle the final 3 top-layer edges into their home faces to solve the entire 3×3 cube!',
    explanationVi:
      'Kiểm tra 4 mặt bên ở tầng trên: nếu có 1 mặt đã hoàn chỉnh trọn vẹn cả 3 ô, hãy xoay mặt đó ra phía sau (B). Sau đó áp dụng công thức Ub-Perm để xoay vòng 3 viên cạnh còn lại (chạy tối đa 2 lần là toàn bộ khối Rubik hoàn thành!). Nếu chưa có mặt nào hoàn chỉnh, chạy 1 lần bất kỳ sẽ ra ngay 1 mặt hoàn chỉnh.',
    explanationEn:
      'Look at the 4 top-layer sides: if one side is already completely solved, place it in the Back (B). Then apply the Ub-Perm edge cycle (at most twice) to solve the last 3 edges and finish the cube! If none is solved yet, apply once from any angle.',
    tipVi: 'Chúc mừng! Thành thạo 7 bước này bạn đã có thể giải mọi trạng thái Rubik 3×3 dưới 1 phút!',
    tipEn: 'Congrats! Mastering these 7 steps lets you solve any 3×3 scramble under a minute!',
    formulaDisplay: "R2  U  R  U  R'  U'  R'  U'  R'  U  R'",
    solutionNotation: "R2 U R U R' U' R' U' R' U R'",
  },
];

export function getStepSolutionMoves(step: TutorialStep): MoveId[] {
  return parseNotation(step.solutionNotation);
}

/** Exact inverse of solution moves -> sets up a clean 3D practice case on the cube! */
export function getStepSetupMoves(step: TutorialStep): MoveId[] {
  return getStepSolutionMoves(step)
    .reverse()
    .map(getInverseMove);
}
