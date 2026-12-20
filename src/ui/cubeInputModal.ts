import {
  calibrateAndClassifyScannedFaces,
  classifyStickerRgb,
  sample3x3RgbFromCanvas,
  type RgbColor,
} from '../core/colorClassifier';
import {
  ALL_FACE_COLORS,
  countFaceColors,
  createSolvedFaceGrids,
  cubeStateToFaceGrids,
  STANDARD_CENTER_COLOR,
  validateAndBuildCubeState,
  type FaceGridMap,
} from '../core/cubeImporter';
import type { CubeState } from '../core/cubeState';
import type { FaceColor, FaceKey, Locale } from '../core/types';
import { ICONS } from './icons';

export interface CubeInputModalOptions {
  card: HTMLElement;
  locale: Locale;
  faceColors: Record<FaceColor, string>;
  currentCubeState: CubeState;
  onApplyState: (state: CubeState, openLiveHint: boolean) => void;
  onClose: () => void;
}

const SCAN_ORDER: readonly {
  face: FaceKey;
  labelVi: string;
  labelEn: string;
  guideVi: string;
  guideEn: string;
}[] = [
  {
    face: 'U',
    labelVi: 'U (Trắng)',
    labelEn: 'U (White)',
    guideVi: 'Hướng mặt tâm TRẮNG vào khung 3×3, để mặt tâm XANH LÁ quay xuống dưới.',
    guideEn: 'Point the WHITE center at the 3×3 grid with GREEN center facing down.',
  },
  {
    face: 'F',
    labelVi: 'F (Xanh lá)',
    labelEn: 'F (Green)',
    guideVi: 'Hướng mặt tâm XANH LÁ vào khung 3×3, để mặt tâm TRẮNG ở phía trên.',
    guideEn: 'Point the GREEN center at the 3×3 grid with WHITE center on top.',
  },
  {
    face: 'R',
    labelVi: 'R (Đỏ)',
    labelEn: 'R (Red)',
    guideVi: 'Hướng mặt tâm ĐỎ vào khung 3×3, giữ mặt tâm TRẮNG ở phía trên.',
    guideEn: 'Point the RED center at the 3×3 grid with WHITE center on top.',
  },
  {
    face: 'D',
    labelVi: 'D (Vàng)',
    labelEn: 'D (Yellow)',
    guideVi: 'Hướng mặt tâm VÀNG vào khung 3×3, để mặt tâm XANH LÁ ở phía trên.',
    guideEn: 'Point the YELLOW center at the 3×3 grid with GREEN center on top.',
  },
  {
    face: 'B',
    labelVi: 'B (Xanh dương)',
    labelEn: 'B (Blue)',
    guideVi: 'Hướng mặt tâm XANH DƯƠNG vào khung 3×3, giữ mặt tâm TRẮNG ở phía trên.',
    guideEn: 'Point the BLUE center at the 3×3 grid with WHITE center on top.',
  },
  {
    face: 'L',
    labelVi: 'L (Cam)',
    labelEn: 'L (Orange)',
    guideVi: 'Hướng mặt tâm CAM vào khung 3×3, giữ mặt tâm TRẮNG ở phía trên.',
    guideEn: 'Point the ORANGE center at the 3×3 grid with WHITE center on top.',
  },
];

const COLOR_NAME_VI: Record<FaceColor, string> = {
  W: 'Trắng',
  Y: 'Vàng',
  G: 'Xanh lá',
  B: 'Xanh dương',
  R: 'Đỏ',
  O: 'Cam',
};

const COLOR_NAME_EN: Record<FaceColor, string> = {
  W: 'White',
  Y: 'Yellow',
  G: 'Green',
  B: 'Blue',
  R: 'Red',
  O: 'Orange',
};

/**
 * Renders the Cube State Importer modal (Tab 1: Interactive Color Picker Net,
 * Tab 2: 6-Face Camera / Photo Scanner with auto lighting calibration).
 * Returns a cleanup callback that stops any active camera stream on modal close.
 */
export function renderCubeInputModal(opts: CubeInputModalOptions): () => void {
  const isVi = opts.locale === 'vi';
  let activeTab: 'picker' | 'camera' = 'picker';
  let selectedBrush: FaceColor = 'W';
  let grids: FaceGridMap = cubeStateToFaceGrids(opts.currentCubeState);
  let scanStepIdx = 0;
  let scannedRawSamples: Partial<Record<FaceKey, RgbColor[]>> = {};

  let mediaStream: MediaStream | null = null;
  let previewInterval: number | null = null;
  let cameraError = '';
  let isPainting = false;

  const stopCamera = () => {
    if (previewInterval !== null) {
      window.clearInterval(previewInterval);
      previewInterval = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
  };

  const sampleCanvas = document.createElement('canvas');
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })!;

  const applyScannedFaceSamples = (face: FaceKey, rgbSamples: RgbColor[]) => {
    scannedRawSamples[face] = rgbSamples;
    // Calibrate using all captured centers so far
    const calibrated = calibrateAndClassifyScannedFaces(scannedRawSamples);
    for (const f of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
      if (calibrated[f]) {
        grids[f] = calibrated[f]!;
      }
    }

    // Advance to next unscanned face, or jump to Color Picker review once all 6 faces are scanned!
    const nextIdx = SCAN_ORDER.findIndex((item) => !scannedRawSamples[item.face]);
    if (nextIdx === -1) {
      stopCamera();
      activeTab = 'picker';
      render();
    } else {
      scanStepIdx = nextIdx;
      render();
    }
  };

  const startLiveCamera = async () => {
    cameraError = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      cameraError = isVi
        ? 'Trình duyệt không hỗ trợ Camera trực tiếp — bạn hãy dùng nút "Chọn / Chụp ảnh mặt này" bên dưới!'
        : 'Live camera API unavailable — please use the "Upload / Take Photo" button below!';
      render();
      return;
    }

    try {
      stopCamera();
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
        audio: false,
      });
      render();
    } catch {
      cameraError = isVi
        ? 'Không thể mở Camera (chưa cấp quyền hoặc không có webcam). Bạn vẫn có thể tải ảnh 6 mặt hoặc tô màu thủ công!'
        : 'Cannot access camera (permission denied or no webcam). You can still upload 6 face photos or paint colors manually!';
      render();
    }
  };

  const renderFaceGridHtml = (face: FaceKey, title: string): string => {
    const cells = grids[face]
      .map((col, idx) => {
        const isCenter = idx === 4;
        const hex = opts.faceColors[col];
        return `
          <button
            type="button"
            class="net-cell ${isCenter ? 'is-center' : ''}"
            style="background:${hex}"
            data-face="${face}"
            data-idx="${idx}"
            title="${face}[${idx + 1}]"
            ${isCenter ? 'disabled' : ''}
          >${isCenter ? face : ''}</button>
        `;
      })
      .join('');

    return `
      <div class="net-face-box">
        <div class="net-face-label">${title}</div>
        <div class="net-face-grid">${cells}</div>
      </div>
    `;
  };

  const renderPickerTab = (): string => {
    const counts = countFaceColors(grids);
    const validation = validateAndBuildCubeState(grids);

    const paletteHtml = ALL_FACE_COLORS.map((col) => {
      const hex = opts.faceColors[col];
      const count = counts[col];
      const countCls = count === 9 ? 'is-ok' : 'is-bad';
      const activeCls = selectedBrush === col ? 'is-selected' : '';
      return `
        <button type="button" class="brush-btn ${activeCls}" data-brush="${col}">
          <span class="brush-swatch" style="background:${hex}"></span>
          <span class="brush-name">${isVi ? COLOR_NAME_VI[col] : COLOR_NAME_EN[col]}</span>
          <span class="brush-count ${countCls}">${count}/9</span>
        </button>
      `;
    }).join('');

    return `
      <div class="card-box">
        <div class="setting-row">
          <span class="setting-label">${isVi ? '1. Chọn màu cọ (mỗi màu cần đủ 9 ô)' : '1. Pick Paint Color (9 stickers each)'}</span>
          <div style="display:flex;gap:5px">
            <button type="button" class="btn" style="height:26px;font-size:11px" data-net-act="solved">${isVi ? 'Mặc định Solved' : 'Solved'}</button>
            <button type="button" class="btn" style="height:26px;font-size:11px" data-net-act="from-cube">${isVi ? 'Từ khối 3D' : 'From 3D'}</button>
          </div>
        </div>
        <div class="brush-palette">${paletteHtml}</div>
      </div>

      <div class="card-box">
        <span class="setting-label">${isVi ? '2. Chạm hoặc kéo tô màu trên sơ đồ 6 mặt (tâm giữa cố định theo chuẩn WCA)' : '2. Click or drag to paint stickers (centers locked to WCA standard)'}</span>
        <div class="cube-net-layout">
          <div class="net-slot-u">${renderFaceGridHtml('U', isVi ? 'U • Trên' : 'U • Up')}</div>
          <div class="net-slot-l">${renderFaceGridHtml('L', isVi ? 'L • Trái' : 'L • Left')}</div>
          <div class="net-slot-f">${renderFaceGridHtml('F', isVi ? 'F • Trước' : 'F • Front')}</div>
          <div class="net-slot-r">${renderFaceGridHtml('R', isVi ? 'R • Phải' : 'R • Right')}</div>
          <div class="net-slot-b">${renderFaceGridHtml('B', isVi ? 'B • Sau' : 'B • Back')}</div>
          <div class="net-slot-d">${renderFaceGridHtml('D', isVi ? 'D • Dưới' : 'D • Down')}</div>
        </div>
      </div>

      <div class="status-banner ${validation.ok ? 'is-success' : 'is-error'}">
        ${
          validation.ok
            ? isVi
              ? '✅ Trạng thái Rubik hợp lệ 100% — sẵn sàng áp dụng và hướng dẫn giải!'
              : '✅ Valid & solvable 3×3 state — ready to apply and solve!'
            : `⚠️ ${isVi ? validation.errorVi : validation.errorEn}`
        }
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
        <button type="button" class="btn" data-net-act="apply-only" ${validation.ok ? '' : 'disabled'}>
          ${isVi ? 'Áp dụng lên khối 3D' : 'Apply to 3D Cube'}
        </button>
        <button type="button" class="btn btn-primary" data-net-act="apply-solve" ${validation.ok ? '' : 'disabled'}>
          💡 ${isVi ? 'Áp dụng & Hướng dẫn giải ngay' : 'Apply & Solve Step-by-Step'}
        </button>
      </div>
    `;
  };

  const renderCameraTab = (): string => {
    const current = SCAN_ORDER[scanStepIdx];
    const scannedCount = Object.keys(scannedRawSamples).length;

    const pillsHtml = SCAN_ORDER.map((item, idx) => {
      const done = Boolean(scannedRawSamples[item.face]);
      const active = idx === scanStepIdx;
      return `
        <button type="button" class="seg-btn ${active ? 'is-active' : ''}" data-scan-idx="${idx}">
          ${done ? '✓ ' : ''}${item.face}
        </button>
      `;
    }).join('');

    const previewCellsHtml = grids[current.face]
      .map(
        (col, idx) =>
          `<div class="scan-mini-cell" style="background:${opts.faceColors[col]}">${idx === 4 ? current.face : ''}</div>`,
      )
      .join('');

    return `
      <div class="card-box">
        <div class="setting-row">
          <span class="setting-label">${isVi ? `Bước ${scanStepIdx + 1}/6: Chụp mặt ${current.labelVi}` : `Face ${scanStepIdx + 1}/6: Scan ${current.labelEn}`}</span>
          <span class="setting-desc">${scannedCount}/6 ${isVi ? 'mặt đã chụp' : 'scanned'}</span>
        </div>
        <div class="seg-control" style="grid-template-columns:repeat(6,minmax(0,1fr))">${pillsHtml}</div>
        <div class="status-banner">📐 ${isVi ? current.guideVi : current.guideEn}</div>
      </div>

      ${cameraError ? `<div class="status-banner is-error">${cameraError}</div>` : ''}

      <div class="scanner-stage">
        <div class="scanner-viewfinder">
          ${
            mediaStream
              ? `<video class="scanner-video" autoplay playsinline muted data-ref="scan-video"></video>`
              : `<div class="scanner-placeholder">
                   <div style="font-size:28px">📷</div>
                   <div class="setting-desc">${isVi ? 'Bấm "Bật Camera" hoặc tải ảnh mặt Rubik để nhận diện 9 ô màu tự động' : 'Click "Start Camera" or upload a photo to detect all 9 sticker colors'}</div>
                   <button type="button" class="btn btn-primary" data-scan-act="start-cam">${isVi ? '🎥 Bật Camera' : '🎥 Start Camera'}</button>
                 </div>`
          }
          <div class="scanner-reticle" data-ref="scan-reticle">
            ${Array.from({ length: 9 })
              .map((_, i) => `<div class="reticle-cell" data-reticle="${i}"><span class="reticle-dot"></span></div>`)
              .join('')}
          </div>
        </div>

        <div class="scanner-side">
          <div class="setting-label" style="font-size:12px">${isVi ? `Kết quả mặt ${current.face}` : `Face ${current.face} Preview`}</div>
          <div class="scan-mini-grid">${previewCellsHtml}</div>
          <div class="setting-desc" style="font-size:11px">
            ${
              isVi
                ? 'Sau khi chụp đủ 6 mặt, hệ thống tự căn chỉnh ánh sáng theo 6 tâm và mở bảng tô màu để bạn tinh chỉnh nếu cần.'
                : 'Once all 6 faces are scanned, lighting auto-calibrates from the 6 centers and opens the color net for quick touch-ups.'
            }
          </div>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:center">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${
            mediaStream
              ? `<button type="button" class="btn btn-primary" data-scan-act="capture">📸 ${isVi ? `Chụp mặt ${current.face}` : `Capture ${current.face}`}</button>
                 <button type="button" class="btn" data-scan-act="stop-cam">${isVi ? 'Tắt Camera' : 'Stop Camera'}</button>`
              : `<button type="button" class="btn btn-primary" data-scan-act="start-cam">🎥 ${isVi ? 'Bật Camera' : 'Start Camera'}</button>`
          }
          <label class="btn" style="cursor:pointer">
            🖼️ ${isVi ? `Tải / chụp ảnh mặt ${current.face}` : `Upload Photo (${current.face})`}
            <input type="file" accept="image/*" capture="environment" hidden data-ref="scan-photo-upload" />
          </label>
        </div>
        <button type="button" class="btn btn-success" data-scan-act="to-picker">
          ${isVi ? 'Xem & Sửa bảng màu →' : 'Review Color Net →'}
        </button>
      </div>
    `;
  };

  const render = () => {
    opts.card.innerHTML = `
      <div class="modal-header">
        <h2>🎨 ${isVi ? 'Nhập trạng thái Rubik thực tế của bạn' : 'Input Your Physical Cube State'}</h2>
        <button type="button" class="btn btn-icon" data-action="close-modal">${ICONS.close}</button>
      </div>
      <div class="modal-body">
        <div class="seg-control">
          <button type="button" class="seg-btn ${activeTab === 'picker' ? 'is-active' : ''}" data-imtab="picker">
            🎨 ${isVi ? 'Chọn màu từng ô' : 'Color Picker Net'}
          </button>
          <button type="button" class="seg-btn ${activeTab === 'camera' ? 'is-active' : ''}" data-imtab="camera">
            📷 ${isVi ? 'Chụp 6 mặt (Camera / Ảnh)' : 'Scan 6 Faces (Camera / Photo)'}
          </button>
        </div>
        ${activeTab === 'picker' ? renderPickerTab() : renderCameraTab()}
      </div>
    `;

    opts.card.querySelector('[data-action="close-modal"]')?.addEventListener('click', () => {
      stopCamera();
      opts.onClose();
    });

    opts.card.querySelectorAll<HTMLButtonElement>('[data-imtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.imtab as 'picker' | 'camera';
        if (next === activeTab) return;
        if (next === 'picker') stopCamera();
        activeTab = next;
        render();
      });
    });

    if (activeTab === 'picker') {
      bindPickerEvents();
    } else {
      bindCameraEvents();
    }
  };

  const paintCell = (face: FaceKey, idx: number) => {
    if (idx === 4) return;
    if (grids[face][idx] === selectedBrush) return;
    grids[face][idx] = selectedBrush;
    render();
  };

  const bindPickerEvents = () => {
    opts.card.querySelectorAll<HTMLButtonElement>('[data-brush]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedBrush = btn.dataset.brush as FaceColor;
        render();
      });
    });

    const netCells = opts.card.querySelectorAll<HTMLButtonElement>('.net-cell:not(.is-center)');
    netCells.forEach((cell) => {
      cell.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        isPainting = true;
        paintCell(cell.dataset.face as FaceKey, Number(cell.dataset.idx));
      });
      cell.addEventListener('pointerenter', () => {
        if (!isPainting) return;
        paintCell(cell.dataset.face as FaceKey, Number(cell.dataset.idx));
      });
    });

    const stopPaint = () => {
      isPainting = false;
    };
    window.addEventListener('pointerup', stopPaint, { once: true });

    opts.card.querySelector('[data-net-act="solved"]')?.addEventListener('click', () => {
      grids = createSolvedFaceGrids();
      render();
    });
    opts.card.querySelector('[data-net-act="from-cube"]')?.addEventListener('click', () => {
      grids = cubeStateToFaceGrids(opts.currentCubeState);
      render();
    });
    opts.card.querySelector('[data-net-act="apply-only"]')?.addEventListener('click', () => {
      const res = validateAndBuildCubeState(grids);
      if (!res.ok || !res.state) return;
      stopCamera();
      opts.onClose();
      opts.onApplyState(res.state, false);
    });
    opts.card.querySelector('[data-net-act="apply-solve"]')?.addEventListener('click', () => {
      const res = validateAndBuildCubeState(grids);
      if (!res.ok || !res.state) return;
      stopCamera();
      opts.onClose();
      opts.onApplyState(res.state, true);
    });
  };

  const bindCameraEvents = () => {
    opts.card.querySelectorAll<HTMLButtonElement>('[data-scan-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        scanStepIdx = Number(btn.dataset.scanIdx);
        render();
      });
    });

    opts.card.querySelector('[data-scan-act="start-cam"]')?.addEventListener('click', () => {
      void startLiveCamera();
    });
    opts.card.querySelector('[data-scan-act="stop-cam"]')?.addEventListener('click', () => {
      stopCamera();
      render();
    });
    opts.card.querySelector('[data-scan-act="to-picker"]')?.addEventListener('click', () => {
      stopCamera();
      activeTab = 'picker';
      render();
    });

    // Attach active MediaStream to <video> element and start live 3x3 preview dot sampler
    const video = opts.card.querySelector<HTMLVideoElement>('[data-ref="scan-video"]');
    if (video && mediaStream) {
      video.srcObject = mediaStream;
      void video.play().catch(() => {});

      if (previewInterval !== null) window.clearInterval(previewInterval);
      previewInterval = window.setInterval(() => {
        if (!video.videoWidth || !video.videoHeight) return;
        sampleCanvas.width = 240;
        sampleCanvas.height = Math.round((video.videoHeight / video.videoWidth) * 240);
        sampleCtx.drawImage(video, 0, 0, sampleCanvas.width, sampleCanvas.height);
        const rgbSamples = sample3x3RgbFromCanvas(sampleCtx, sampleCanvas.width, sampleCanvas.height, 0.72);

        // Live color dot feedback inside reticle cells
        const currentFace = SCAN_ORDER[scanStepIdx].face;
        const partialRefs: Partial<Record<FaceColor, RgbColor>> = {};
        for (const f of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
          if (scannedRawSamples[f]?.length === 9) {
            partialRefs[STANDARD_CENTER_COLOR[f]] = scannedRawSamples[f]![4];
          }
        }
        partialRefs[STANDARD_CENTER_COLOR[currentFace]] = rgbSamples[4];

        rgbSamples.forEach((rgb, i) => {
          const dot = opts.card.querySelector<HTMLElement>(`[data-reticle="${i}"] .reticle-dot`);
          if (!dot) return;
          const col = i === 4 ? STANDARD_CENTER_COLOR[currentFace] : classifyStickerRgb(rgb, partialRefs);
          dot.style.background = opts.faceColors[col];
        });
      }, 180);

      opts.card.querySelector('[data-scan-act="capture"]')?.addEventListener('click', () => {
        if (!video.videoWidth || !video.videoHeight) return;
        sampleCanvas.width = 300;
        sampleCanvas.height = Math.round((video.videoHeight / video.videoWidth) * 300);
        sampleCtx.drawImage(video, 0, 0, sampleCanvas.width, sampleCanvas.height);
        const rgbSamples = sample3x3RgbFromCanvas(sampleCtx, sampleCanvas.width, sampleCanvas.height, 0.72);
        applyScannedFaceSamples(SCAN_ORDER[scanStepIdx].face, rgbSamples);
      });
    }

    // Photo file upload fallback (works on all desktops & mobile browsers!)
    opts.card.querySelector<HTMLInputElement>('[data-ref="scan-photo-upload"]')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          sampleCanvas.width = 360;
          sampleCanvas.height = Math.max(120, Math.round((img.height / Math.max(1, img.width)) * 360));
          sampleCtx.drawImage(img, 0, 0, sampleCanvas.width, sampleCanvas.height);
          const rgbSamples = sample3x3RgbFromCanvas(sampleCtx, sampleCanvas.width, sampleCanvas.height, 0.7);
          applyScannedFaceSamples(SCAN_ORDER[scanStepIdx].face, rgbSamples);
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  };

  render();
  return stopCamera;
}
