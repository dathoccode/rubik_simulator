import type { CheckpointStore, CubeCheckpoint } from '../core/checkpoints';
import { formatTimeMs } from '../core/timer';
import type { FaceColor, Locale } from '../core/types';
import { renderMiniCube2D } from '../render/miniCube2D';
import { ICONS } from './icons';

export interface CheckpointModalOptions {
  card: HTMLElement;
  locale: Locale;
  store: CheckpointStore;
  faceColors: Record<FaceColor, string>;
  activeCheckpointId: string | null;
  onCreateCheckpoint: (name: string) => CubeCheckpoint | null;
  onRestoreCheckpoint: (cp: CubeCheckpoint, closeModal: boolean) => void;
  onRenameCheckpoint: (id: string, name: string) => void;
  onDeleteCheckpoint: (id: string) => void;
  onClearAllCheckpoints: () => void;
  onRerender: () => void;
  onClose: () => void;
}

export function renderCheckpointModal(opts: CheckpointModalOptions): void {
  const isVi = opts.locale === 'vi';
  const items = opts.store.list();

  const listHtml =
    items.length === 0
      ? `<div class="setting-desc" style="text-align:center;padding:20px 8px">${
          isVi
            ? 'Chưa có checkpoint nào. Hãy đặt tên (tùy chọn) và bấm "Lưu Checkpoint hiện tại" để lưu lại trạng thái khối Rubik!'
            : 'No checkpoints yet. Enter an optional name and click "Save Current State" to create one!'
        }</div>`
      : items
          .map((cp) => {
            const isActive = opts.activeCheckpointId === cp.id;
            const timeLabel = new Date(cp.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            const statusTag = cp.isSolved
              ? `<span class="cp-tag is-solved">${isVi ? 'Đã giải' : 'Solved'}</span>`
              : `<span class="cp-tag">${cp.movesCount} ${isVi ? 'bước' : 'moves'} • ${formatTimeMs(cp.elapsedMs)}</span>`;

            return `
          <div class="checkpoint-row ${isActive ? 'is-active' : ''}" data-cp-row="${cp.id}">
            <canvas class="checkpoint-preview" width="76" height="76" data-cp-canvas="${cp.id}"></canvas>
            <div class="checkpoint-main">
              <div class="checkpoint-head">
                <strong class="checkpoint-name">${cp.name}</strong>
                ${statusTag}
              </div>
              <div class="setting-desc" style="font-size:11px">
                🕒 ${timeLabel}${cp.scrambleNotation ? ` • ${cp.scrambleNotation}` : ''}
              </div>
              <div class="checkpoint-actions">
                <button type="button" class="btn btn-primary" style="height:28px;font-size:11.5px" data-cp-restore="${cp.id}">
                  ↩ ${isVi ? 'Reset về trạng thái này' : 'Restore Cube'}
                </button>
                <button type="button" class="btn" style="height:28px;font-size:11.5px" data-cp-rename="${cp.id}" title="${isVi ? 'Đổi tên' : 'Rename'}">
                  ✏️
                </button>
                <button type="button" class="btn btn-danger" style="height:28px;font-size:11.5px" data-cp-del="${cp.id}" title="${isVi ? 'Xóa' : 'Delete'}">
                  ✕
                </button>
              </div>
            </div>
          </div>
        `;
          })
          .join('');

  opts.card.innerHTML = `
    <div class="modal-header">
      <h2>🚩 ${isVi ? 'Quản lý Checkpoint trạng thái Rubik' : 'Cube State Checkpoints'}</h2>
      <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
    </div>
    <div class="modal-body">
      <div class="card-box">
        <span class="setting-label">${isVi ? 'Tạo Checkpoint từ trạng thái hiện tại' : 'Create Checkpoint from Current Cube'}</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input
            type="text"
            class="text-input"
            style="flex:1 1 200px"
            placeholder="${isVi ? 'Tên checkpoint (VD: Xong tầng 2, Trước OLL...)' : 'Checkpoint name (e.g. F2L done, Before OLL...)'}"
            maxlength="60"
            data-ref="cp-name-input"
          />
          <button type="button" class="btn btn-success" data-action="cp-create">
            🚩 ${isVi ? 'Lưu Checkpoint' : 'Save Checkpoint'}
          </button>
        </div>
        <div class="setting-desc">
          ${
            isVi
              ? 'Lưu chính xác vị trí & màu sắc cả 27 viên hiện tại. Khi khôi phục, nút Reset nhanh về checkpoint đó sẽ hiện ngay trên màn hình để bạn luyện lặp lại trong 1 chạm!'
              : 'Snapshots all 27 cubies with zero drift. Restoring a checkpoint also pins a 1-click quick reset pill on the main screen for rapid drilling!'
          }
        </div>
      </div>

      <div class="setting-group">
        <div class="setting-row">
          <span class="setting-label">${isVi ? `Danh sách Checkpoint (${items.length})` : `Saved Checkpoints (${items.length})`}</span>
          ${
            items.length > 0
              ? `<button type="button" class="btn btn-danger" style="height:28px;font-size:11.5px" data-action="cp-clear-all">${isVi ? 'Xóa tất cả' : 'Clear All'}</button>`
              : ''
          }
        </div>
        <div class="checkpoint-list">${listHtml}</div>
      </div>
    </div>
  `;

  // Render crisp 2D isometric cube preview on each checkpoint's canvas
  for (const cp of items) {
    const canvas = opts.card.querySelector<HTMLCanvasElement>(`[data-cp-canvas="${CSS.escape(cp.id)}"]`);
    if (canvas) {
      renderMiniCube2D(canvas, opts.store.toCubeState(cp), opts.faceColors);
    }
  }

  opts.card
    .querySelector('[data-action="close-modal"]')
    ?.addEventListener('click', () => opts.onClose());

  const nameInput = opts.card.querySelector<HTMLInputElement>('[data-ref="cp-name-input"]');
  const submitCreate = () => {
    const name = nameInput?.value ?? '';
    const created = opts.onCreateCheckpoint(name);
    if (created) {
      opts.onRerender();
    }
  };

  opts.card.querySelector('[data-action="cp-create"]')?.addEventListener('click', submitCreate);
  nameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitCreate();
    }
  });

  opts.card.querySelector('[data-action="cp-clear-all"]')?.addEventListener('click', () => {
    opts.onClearAllCheckpoints();
    opts.onRerender();
  });

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cp-restore]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cp = opts.store.getById(btn.dataset.cpRestore!);
      if (!cp) return;
      opts.onRestoreCheckpoint(cp, true);
    });
  });

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cp-rename]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.cpRename!;
      const cp = opts.store.getById(id);
      if (!cp) return;
      const next = window.prompt(isVi ? 'Nhập tên mới cho checkpoint:' : 'Enter new checkpoint name:', cp.name);
      if (next && next.trim()) {
        opts.onRenameCheckpoint(id, next);
        opts.onRerender();
      }
    });
  });

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cp-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      opts.onDeleteCheckpoint(btn.dataset.cpDel!);
      opts.onRerender();
    });
  });
}
