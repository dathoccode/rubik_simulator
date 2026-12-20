import { CubeState } from '../core/cubeState';
import { parseNotation } from '../core/moves';
import type { FaceColor, Locale } from '../core/types';
import { DEFAULT_WCA_COLORS } from '../render/cubeScene';
import {
  CFOP_ALGORITHMS,
  getCfopSetupMoves,
  type CfopAlgorithm,
  type CfopCategory,
} from '../tutorial/cfopAlgorithms';
import { ICONS } from './icons';

export interface CfopModalOptions {
  card: HTMLElement;
  locale: Locale;
  activeCategory: CfopCategory;
  searchQuery: string;
  pinnedAlgId: string | null;
  onCategoryChange: (cat: CfopCategory) => void;
  onSearchChange: (q: string) => void;
  onTogglePinAlgorithm: (alg: CfopAlgorithm) => void;
  onPracticeAlgorithm: (alg: CfopAlgorithm) => void;
  onRunAlgorithm: (alg: CfopAlgorithm) => void;
  onOpenNotation: () => void;
  onClose: () => void;
}

const diagramCache = new Map<string, string>();

/**
 * Auto-generates an exact 2D SpeedCubeDB-style top-layer SVG recognition diagram
 * directly from the mathematical inverse setup state of an OLL or PLL algorithm!
 */
export function buildTopLayerSvg(alg: CfopAlgorithm): string {
  if (alg.diagramMode === 'none') return '';
  const cached = diagramCache.get(alg.id);
  if (cached) return cached;

  const cube = new CubeState();
  cube.applyMoves(parseNotation('x2')); // Yellow on Top (U)
  cube.applyMoves(getCfopSetupMoves(alg));

  const at = (x: number, y: number, z: number) =>
    cube.cubies.find((c) => c.x === x && c.y === y && c.z === z)!;

  const isOll = alg.diagramMode === 'oll';
  const fillFor = (col: FaceColor | null): string => {
    if (!col) return '#1e293b';
    if (isOll) return col === 'Y' ? '#ffd500' : '#334155';
    return DEFAULT_WCA_COLORS[col];
  };

  const rects: string[] = [];

  // 3x3 U face grid: cell size 16, gap 2, offset (11, 11)
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const c = at(col - 1, 1, row - 1);
      const x = 11 + col * 18;
      const y = 11 + row * 18;
      rects.push(
        `<rect x="${x}" y="${y}" width="16" height="16" rx="2.5" fill="${fillFor(c.stickers.U)}" stroke="#0f172a" stroke-width="1"/>`,
      );
    }
  }

  // Surrounding 12 side bars (B top, F bottom, L left, R right)
  for (let i = 0; i < 3; i++) {
    const pos = 11 + i * 18;
    // Back (z = -1, x = i - 1)
    const bCol = at(i - 1, 1, -1).stickers.B;
    if (!isOll || bCol === 'Y') {
      rects.push(`<rect x="${pos}" y="3" width="16" height="5.5" rx="1.5" fill="${fillFor(bCol)}"/>`);
    }
    // Front (z = +1, x = i - 1)
    const fCol = at(i - 1, 1, 1).stickers.F;
    if (!isOll || fCol === 'Y') {
      rects.push(`<rect x="${pos}" y="65.5" width="16" height="5.5" rx="1.5" fill="${fillFor(fCol)}"/>`);
    }
    // Left (x = -1, z = i - 1)
    const lCol = at(-1, 1, i - 1).stickers.L;
    if (!isOll || lCol === 'Y') {
      rects.push(`<rect x="3" y="${pos}" width="5.5" height="16" rx="1.5" fill="${fillFor(lCol)}"/>`);
    }
    // Right (x = +1, z = i - 1)
    const rCol = at(1, 1, i - 1).stickers.R;
    if (!isOll || rCol === 'Y') {
      rects.push(`<rect x="65.5" y="${pos}" width="5.5" height="16" rx="1.5" fill="${fillFor(rCol)}"/>`);
    }
  }

  const svg = `<svg class="cfop-diagram" viewBox="0 0 74 74" width="64" height="64" aria-hidden="true">${rects.join('')}</svg>`;
  diagramCache.set(alg.id, svg);
  return svg;
}

export function renderCfopModal(opts: CfopModalOptions): void {
  const isVi = opts.locale === 'vi';
  const counts: Record<CfopCategory, number> = {
    f2l: CFOP_ALGORITHMS.filter((a) => a.category === 'f2l').length,
    oll: CFOP_ALGORITHMS.filter((a) => a.category === 'oll').length,
    pll: CFOP_ALGORITHMS.filter((a) => a.category === 'pll').length,
    extra: CFOP_ALGORITHMS.filter((a) => a.category === 'extra').length,
  };

  const q = opts.searchQuery.trim().toLowerCase();
  const filtered = CFOP_ALGORITHMS.filter((a) => {
    if (!q && a.category !== opts.activeCategory) return false;
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.nicknameVi.toLowerCase().includes(q) ||
      a.nicknameEn.toLowerCase().includes(q) ||
      a.subgroupVi.toLowerCase().includes(q) ||
      a.subgroupEn.toLowerCase().includes(q) ||
      a.algorithm.toLowerCase().includes(q)
    );
  });

  // Group filtered algorithms by subgroup label
  const grouped = new Map<string, CfopAlgorithm[]>();
  for (const alg of filtered) {
    const key = isVi ? alg.subgroupVi : alg.subgroupEn;
    const list = grouped.get(key) ?? [];
    list.push(alg);
    grouped.set(key, list);
  }

  const sectionsHtml =
    filtered.length === 0
      ? `<div class="setting-desc" style="text-align:center;padding:24px 8px">${
          isVi ? 'Không tìm thấy công thức nào phù hợp.' : 'No matching algorithms found.'
        }</div>`
      : Array.from(grouped.entries())
          .map(
            ([groupTitle, items]) => `
        <div class="setting-group">
          <span class="setting-label" style="color:var(--accent)">${groupTitle}</span>
          <div class="cfop-list">
            ${items
              .map((alg) => {
                const svg = buildTopLayerSvg(alg);
                const isPinned = opts.pinnedAlgId === alg.id;
                return `
              <div class="cfop-card ${isPinned ? 'is-pinned' : ''}">
                ${svg ? `<div class="cfop-diagram-wrap">${svg}</div>` : ''}
                <div class="cfop-card-main">
                  <div class="cfop-card-head">
                    <div>
                      <strong class="cfop-name">${alg.name}</strong>
                      <span class="cfop-nick">• ${isVi ? alg.nicknameVi : alg.nicknameEn}</span>
                    </div>
                  </div>
                  <div class="step-formula-box" style="font-size:12.5px;padding:6px 9px">${alg.algorithm}</div>
                  <div class="setting-desc" style="font-size:11.5px">${isVi ? alg.tipVi : alg.tipEn}</div>
                  <div class="cfop-card-actions">
                    <button type="button" class="btn btn-primary" style="height:28px;font-size:11.5px" data-cfop-practice="${alg.id}">
                      ▶ ${isVi ? 'Thực hành 3D' : 'Practice 3D'}
                    </button>
                    <button type="button" class="btn ${isPinned ? 'is-active' : ''}" style="height:28px;font-size:11.5px" data-cfop-pin="${alg.id}">
                      📌 ${isPinned ? (isVi ? 'Đang ghim' : 'Pinned') : isVi ? 'Ghim' : 'Pin'}
                    </button>
                    <button type="button" class="btn" style="height:28px;font-size:11.5px" data-cfop-run="${alg.id}">
                      ⚡ ${isVi ? 'Chạy thử' : 'Run'}
                    </button>
                    <button type="button" class="btn" style="height:28px;font-size:11.5px" data-cfop-copy="${alg.id}">
                      📋 ${isVi ? 'Copy' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
            `;
              })
              .join('')}
          </div>
        </div>
      `,
          )
          .join('');

  opts.card.innerHTML = `
    <div class="modal-header">
      <h2>📐 ${isVi ? 'Bảng công thức CFOP (F2L • OLL • PLL)' : 'CFOP Algorithm Sheet (F2L • OLL • PLL)'}</h2>
      <div style="display:flex;gap:6px;align-items:center">
        <button type="button" class="btn" style="height:30px;font-size:11.5px" data-action="cfop-notation">📖 ${isVi ? 'Ký hiệu' : 'Notation'}</button>
        <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
      </div>
    </div>
    <div class="modal-body">
      <div class="seg-control" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <button type="button" class="seg-btn ${opts.activeCategory === 'f2l' && !q ? 'is-active' : ''}" data-cfop-cat="f2l">F2L (${counts.f2l})</button>
        <button type="button" class="seg-btn ${opts.activeCategory === 'oll' && !q ? 'is-active' : ''}" data-cfop-cat="oll">OLL (${counts.oll})</button>
        <button type="button" class="seg-btn ${opts.activeCategory === 'pll' && !q ? 'is-active' : ''}" data-cfop-cat="pll">PLL (${counts.pll}/21)</button>
        <button type="button" class="seg-btn ${opts.activeCategory === 'extra' && !q ? 'is-active' : ''}" data-cfop-cat="extra">${isVi ? 'Mẹo' : 'Triggers'} (${counts.extra})</button>
      </div>

      <input
        type="search"
        class="text-input"
        placeholder="${isVi ? 'Tìm công thức nhanh: Sune, T-Perm, H-Perm, G-Perm, OLL 24, F2L...' : 'Search: Sune, T-Perm, H-Perm, G-Perm, OLL 24, F2L...'}"
        value="${opts.searchQuery.replace(/"/g, '&quot;')}"
        data-ref="cfop-search"
      />

      ${sectionsHtml}
    </div>
  `;

  opts.card
    .querySelector('[data-action="close-modal"]')
    ?.addEventListener('click', () => opts.onClose());
  opts.card
    .querySelector('[data-action="cfop-notation"]')
    ?.addEventListener('click', () => opts.onOpenNotation());

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cfop-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      opts.onSearchChange('');
      opts.onCategoryChange(btn.dataset.cfopCat as CfopCategory);
    });
  });

  const searchInput = opts.card.querySelector<HTMLInputElement>('[data-ref="cfop-search"]');
  if (searchInput) {
    if (opts.searchQuery) {
      searchInput.focus();
      searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
    }
    searchInput.addEventListener('input', () => {
      opts.onSearchChange(searchInput.value);
    });
  }

  const byId = new Map(CFOP_ALGORITHMS.map((a) => [a.id, a]));

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cfop-pin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const alg = byId.get(btn.dataset.cfopPin!);
      if (!alg) return;
      opts.onTogglePinAlgorithm(alg);
    });
  });

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cfop-practice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const alg = byId.get(btn.dataset.cfopPractice!);
      if (!alg) return;
      opts.onClose();
      opts.onPracticeAlgorithm(alg);
    });
  });

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cfop-run]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const alg = byId.get(btn.dataset.cfopRun!);
      if (!alg) return;
      opts.onClose();
      opts.onRunAlgorithm(alg);
    });
  });

  opts.card.querySelectorAll<HTMLButtonElement>('[data-cfop-copy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const alg = byId.get(btn.dataset.cfopCopy!);
      if (!alg) return;
      void navigator.clipboard?.writeText(alg.algorithm);
      btn.textContent = isVi ? '✅ Đã copy!' : '✅ Copied!';
    });
  });
}
