import type { Locale, MoveId } from '../core/types';
import { formatComboLabel, type KeymapStore } from '../input/keymaps';
import { ICONS } from './icons';

interface NotationEntry {
  move: MoveId;
  alias?: string;
  accent: string;
  arrow: string;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
}

const BASIC_FACE_ENTRIES: readonly NotationEntry[] = [
  {
    move: 'R',
    accent: '#e11d38',
    arrow: '↑',
    nameVi: 'Mặt Phải (Right)',
    nameEn: 'Right Face (CW)',
    descVi: 'Đẩy cột bên phải hướng LÊN phía trên (90° cùng chiều kim đồng hồ).',
    descEn: 'Turn the Right layer UP (90° clockwise looking at Right).',
  },
  {
    move: "R'",
    accent: '#e11d38',
    arrow: '↓',
    nameVi: 'Phải ngược (R Prime)',
    nameEn: 'Right Face (CCW)',
    descVi: 'Kéo cột bên phải hướng XUỐNG dưới (90° ngược chiều kim đồng hồ).',
    descEn: 'Turn the Right layer DOWN (90° counter-clockwise).',
  },
  {
    move: 'L',
    accent: '#ff6a00',
    arrow: '↓',
    nameVi: 'Mặt Trái (Left)',
    nameEn: 'Left Face (CW)',
    descVi: 'Kéo cột bên trái hướng XUỐNG dưới (90° cùng chiều khi nhìn từ trái).',
    descEn: 'Turn the Left layer DOWN (90° clockwise looking at Left).',
  },
  {
    move: "L'",
    accent: '#ff6a00',
    arrow: '↑',
    nameVi: 'Trái ngược (L Prime)',
    nameEn: 'Left Face (CCW)',
    descVi: 'Đẩy cột bên trái hướng LÊN trên (90° ngược chiều).',
    descEn: 'Turn the Left layer UP (90° counter-clockwise).',
  },
  {
    move: 'U',
    accent: '#e2e8f0',
    arrow: '←',
    nameVi: 'Mặt Trên (Up)',
    nameEn: 'Up Face (CW)',
    descVi: 'Xoay tầng trên sang TRÁI (từ phải qua trước).',
    descEn: 'Turn the Top layer LEFT (clockwise looking from above).',
  },
  {
    move: "U'",
    accent: '#e2e8f0',
    arrow: '→',
    nameVi: 'Trên ngược (U Prime)',
    nameEn: 'Up Face (CCW)',
    descVi: 'Xoay tầng trên sang PHẢI (ngược chiều kim đồng hồ).',
    descEn: 'Turn the Top layer RIGHT (counter-clockwise).',
  },
  {
    move: 'D',
    accent: '#ffd500',
    arrow: '→',
    nameVi: 'Mặt Dưới (Down)',
    nameEn: 'Down Face (CW)',
    descVi: 'Xoay tầng đáy sang PHẢI (cùng chiều khi nhìn từ dưới lên).',
    descEn: 'Turn the Bottom layer RIGHT (clockwise looking from below).',
  },
  {
    move: "D'",
    accent: '#ffd500',
    arrow: '←',
    nameVi: 'Dưới ngược (D Prime)',
    nameEn: 'Down Face (CCW)',
    descVi: 'Xoay tầng đáy sang TRÁI (ngược chiều).',
    descEn: 'Turn the Bottom layer LEFT (counter-clockwise).',
  },
  {
    move: 'F',
    accent: '#00a850',
    arrow: '↻',
    nameVi: 'Mặt Trước (Front)',
    nameEn: 'Front Face (CW)',
    descVi: 'Xoay mặt chính diện 90° theo chiều kim đồng hồ (trên → phải).',
    descEn: 'Turn the Front face 90° clockwise (top → right).',
  },
  {
    move: "F'",
    accent: '#00a850',
    arrow: '↺',
    nameVi: 'Trước ngược (F Prime)',
    nameEn: 'Front Face (CCW)',
    descVi: 'Xoay mặt chính diện 90° ngược chiều kim đồng hồ (trên → trái).',
    descEn: 'Turn the Front face 90° counter-clockwise (top → left).',
  },
  {
    move: 'B',
    accent: '#2563eb',
    arrow: '↺',
    nameVi: 'Mặt Sau (Back)',
    nameEn: 'Back Face (CW)',
    descVi: 'Xoay mặt phía sau cùng chiều khi nhìn từ sau (từ trước nhìn sẽ thấy xoay sang trái).',
    descEn: 'Turn the Back face clockwise looking from behind (top → left from front view).',
  },
  {
    move: "B'",
    accent: '#2563eb',
    arrow: '↻',
    nameVi: 'Sau ngược (B Prime)',
    nameEn: 'Back Face (CCW)',
    descVi: 'Xoay mặt phía sau ngược chiều (từ trước nhìn thấy trên → phải).',
    descEn: 'Turn the Back face counter-clockwise (top → right from front view).',
  },
];

const ADVANCED_ENTRIES: readonly NotationEntry[] = [
  {
    move: 'M',
    accent: '#a855f7',
    arrow: '↓',
    nameVi: 'Tầng giữa dọc (Middle)',
    nameEn: 'Middle Slice (follows L)',
    descVi: 'Xoay lát giữa kẹp giữa L và R cùng chiều với mặt L (kéo xuống).',
    descEn: 'Middle vertical slice between L & R, turning in the same direction as L.',
  },
  {
    move: 'E',
    accent: '#a855f7',
    arrow: '→',
    nameVi: 'Tầng giữa ngang (Equator)',
    nameEn: 'Equatorial Slice (follows D)',
    descVi: 'Xoay đai ngang kẹp giữa U và D cùng chiều với mặt D (sang phải).',
    descEn: 'Middle horizontal belt between U & D, turning in the same direction as D.',
  },
  {
    move: 'S',
    accent: '#a855f7',
    arrow: '↻',
    nameVi: 'Tầng giữa đứng (Standing)',
    nameEn: 'Standing Slice (follows F)',
    descVi: 'Xoay lát giữa kẹp giữa F và B cùng chiều với mặt F.',
    descEn: 'Middle standing slice between F & B, turning in the same direction as F.',
  },
  {
    move: 'r',
    alias: 'Rw',
    accent: '#e11d38',
    arrow: '⇈',
    nameVi: 'Xoay 2 tầng Phải (Wide R)',
    nameEn: 'Wide Right (2 layers)',
    descVi: 'Chữ viết thường (r, l, u, d, f, b) hoặc kèm w (Rw...) là xoay cùng lúc 2 tầng.',
    descEn: 'Lowercase letters (r..b) or "w" suffix (Rw..Bw) turn 2 layers together.',
  },
  {
    move: 'x',
    accent: '#38bdf8',
    arrow: '⤴',
    nameVi: 'Xoay cả khối trục X (theo R)',
    nameEn: 'Cube Rotation X (follows R)',
    descVi: 'Xoay toàn bộ khối Rubik hướng mặt Trước lên Trên để đổi góc cầm.',
    descEn: 'Rotate the whole cube in the R direction (Front goes to Up).',
  },
  {
    move: 'y',
    accent: '#38bdf8',
    arrow: '↶',
    nameVi: 'Xoay cả khối trục Y (theo U)',
    nameEn: 'Cube Rotation Y (follows U)',
    descVi: 'Xoay toàn bộ khối Rubik theo chiều mặt U (mặt Phải quay ra Trước).',
    descEn: 'Rotate the whole cube in the U direction (Right moves to Front).',
  },
  {
    move: 'z',
    accent: '#38bdf8',
    arrow: '⟳',
    nameVi: 'Xoay cả khối trục Z (theo F)',
    nameEn: 'Cube Rotation Z (follows F)',
    descVi: 'Nghiêng toàn bộ khối Rubik cùng chiều mặt F (Trên quay sang Phải).',
    descEn: 'Tilt the whole cube in the F direction (Up moves to Right).',
  },
];

export interface NotationModalOptions {
  card: HTMLElement;
  locale: Locale;
  keymap: KeymapStore;
  onTryMove: (moveId: MoveId) => void;
  onClose: () => void;
}

export function renderNotationModal(opts: NotationModalOptions): void {
  const isVi = opts.locale === 'vi';

  const renderCard = (entry: NotationEntry) => {
    const keyLabel = formatComboLabel(opts.keymap.getPrimaryCombo(entry.move));
    return `
      <div class="notation-card" style="--n-accent:${entry.accent}">
        <div class="notation-card-top">
          <div style="display:flex;align-items:center;gap:7px">
            <span class="notation-badge">${entry.move}${entry.alias ? ` / ${entry.alias}` : ''}</span>
            <span class="notation-arrow">${entry.arrow}</span>
          </div>
          <div style="display:flex;align-items:center;gap:5px">
            <kbd class="notation-kbd">${keyLabel}</kbd>
            <button type="button" class="btn btn-primary" style="height:26px;padding:0 8px;font-size:11px" data-try="${entry.move}">
              ${isVi ? 'Thử' : 'Try'}
            </button>
          </div>
        </div>
        <div class="notation-title">${isVi ? entry.nameVi : entry.nameEn}</div>
        <div class="setting-desc">${isVi ? entry.descVi : entry.descEn}</div>
      </div>
    `;
  };

  opts.card.innerHTML = `
    <div class="modal-header">
      <h2>📖 ${isVi ? 'Giải thích ký hiệu Rubik 3×3 khi giải' : '3×3 Rubik\'s Cube Notation Guide'}</h2>
      <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
    </div>
    <div class="modal-body">
      <div class="card-box">
        <span class="setting-label">${isVi ? '3 quy tắc đọc công thức cực nhanh' : '3 Rules to Read Any Algorithm'}</span>
        <div class="notation-rules-grid">
          <div class="notation-rule-pill">
            <strong>R / U / F</strong>
            <span>${isVi ? 'Xoay 90° cùng chiều kim đồng hồ' : '90° clockwise turn'}</span>
          </div>
          <div class="notation-rule-pill">
            <strong>R' / U' / F'</strong>
            <span>${isVi ? 'Dấu phẩy (\') = xoay 90° ngược chiều' : 'Prime (\') = 90° counter-clockwise'}</span>
          </div>
          <div class="notation-rule-pill">
            <strong>R2 / U2 / F2</strong>
            <span>${isVi ? 'Số 2 = xoay 180° (nửa vòng)' : 'Number 2 = 180° half-turn'}</span>
          </div>
        </div>
        <div class="setting-desc">
          💡 ${
            isVi
              ? 'Ví dụ: công thức <code>R U R\' U\'</code> đọc là: Phải lên → Trên sang trái → Phải xuống → Trên sang phải. Bấm nút <strong>Thử</strong> ở từng thẻ bên dưới để xem khối 3D xoay thực tế!'
              : 'Example: <code>R U R\' U\'</code> means Right Up → Top Left → Right Down → Top Right. Click <strong>Try</strong> on any card to watch it turn on the 3D cube!'
          }
        </div>
      </div>

      <div class="setting-group">
        <span class="setting-label">${isVi ? '6 Mặt cơ bản (Basic Faces)' : '6 Basic Faces'}</span>
        <div class="notation-grid">
          ${BASIC_FACE_ENTRIES.map(renderCard).join('')}
        </div>
      </div>

      <div class="setting-group">
        <span class="setting-label">${isVi ? 'Tầng giữa (Slice), Xoay 2 tầng (Wide) & Xoay cả khối' : 'Slice, Wide & Whole-Cube Rotations'}</span>
        <div class="notation-grid">
          ${ADVANCED_ENTRIES.map(renderCard).join('')}
        </div>
      </div>
    </div>
  `;

  opts.card
    .querySelector('[data-action="close-modal"]')
    ?.addEventListener('click', () => opts.onClose());

  opts.card.querySelectorAll<HTMLButtonElement>('[data-try]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const move = btn.dataset.try as MoveId;
      opts.onTryMove(move);
    });
  });
}
