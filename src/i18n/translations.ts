import type { Locale } from '../core/types';

export interface Dictionary {
  appName: string;
  scramble: string;
  reset: string;
  undo: string;
  redo: string;
  keypadToggle: string;
  guide: string;
  history: string;
  settings: string;
  themeToggle: string;
  movesLabel: string;
  tpsLabel: string;
  pbLabel: string;
  ao5Label: string;
  readyHint: string;
  idleHint: string;
  runningHint: string;
  solvedTitle: string;
  newPbBadge: string;
  nextScramble: string;
  peekHint: string;
  orbitHint: string;
  resetCamera: string;
  tabFaces: string;
  tabWide: string;
  tabSliceRot: string;
  settingsTitle: string;
  speedLabel: string;
  speedInstant: string;
  speedFast: string;
  speedSmooth: string;
  cubeStyleLabel: string;
  styleStickered: string;
  styleStickerless: string;
  cameraModeLabel: string;
  cameraPeek: string;
  cameraOrbit: string;
  keyPresetLabel: string;
  presetNotation: string;
  presetNotationDesc: string;
  presetCstimer: string;
  presetCstimerDesc: string;
  audioLabel: string;
  hapticsLabel: string;
  rebindTitle: string;
  rebindHint: string;
  rebindListening: string;
  resetBindings: string;
  guideTitle: string;
  guideNotationTitle: string;
  guideNotationFaces: string;
  guideNotationPrime: string;
  guideNotationSlice: string;
  guideNotationWide: string;
  guideNotationCube: string;
  guideShortcutsTitle: string;
  guideShortcutSpace: string;
  guideShortcutUndo: string;
  guideShortcutDrag: string;
  guideCurrentMap: string;
  historyTitle: string;
  historyEmpty: string;
  historyClear: string;
  historySolves: string;
  close: string;
}

const VI: Dictionary = {
  appName: 'CubeZero 3D',
  scramble: 'Scramble',
  reset: 'Reset',
  undo: 'Hoàn tác',
  redo: 'Làm lại',
  keypadToggle: 'Nút ảo',
  guide: 'Hướng dẫn',
  history: 'Kỷ lục',
  settings: 'Cài đặt',
  themeToggle: 'Đổi giao diện Sáng/Tối',
  movesLabel: 'Bước',
  tpsLabel: 'TPS',
  pbLabel: 'PB',
  ao5Label: 'Ao5',
  readyHint: 'Sẵn sàng — nhấn bước xoay đầu tiên để bắt đầu tính giờ',
  idleHint: 'Bấm Scramble (Space) để trộn khối hoặc xoay tự do',
  runningHint: 'Đang giải...',
  solvedTitle: 'Đã giải xong!',
  newPbBadge: 'KỶ LỤC MỚI!',
  nextScramble: 'Scramble tiếp',
  peekHint: 'Kéo để nhìn quanh • Tự hồi góc chuẩn',
  orbitHint: 'Orbit tự do • Nhấn đúp để về góc chuẩn',
  resetCamera: 'Về góc chuẩn',
  tabFaces: '6 Mặt chính',
  tabWide: 'Wide (2 tầng)',
  tabSliceRot: 'Slice & Xoay khối',
  settingsTitle: 'Cài đặt mô phỏng',
  speedLabel: 'Tốc độ xoay',
  speedInstant: '0ms (Tức thì)',
  speedFast: 'Siêu nhanh',
  speedSmooth: 'Mượt mà',
  cubeStyleLabel: 'Kiểu khối 3D',
  styleStickered: 'Stickered (Viền đen)',
  styleStickerless: 'Stickerless (Tràn viền)',
  cameraModeLabel: 'Chế độ Camera',
  cameraPeek: 'Góc chuẩn + Nhìn trộm',
  cameraOrbit: 'Xoay tự do 360°',
  keyPresetLabel: 'Sơ đồ bàn phím',
  presetNotation: 'Trực quan (R L U D F B)',
  presetNotationDesc: 'R/L/U/D/F/B, M/E/S, X/Y/Z • Giữ Shift = ngược (\') • Alt = Wide • Mũi tên = xoay khối',
  presetCstimer: 'Speedcube 2 tay (csTimer)',
  presetCstimerDesc: 'I/K=R/R\', D/E=L/L\', J/F=U/U\', S/L=D/D\', H/G=F/F\', W/O=B/B\' — 1 phím mỗi chiều',
  audioLabel: 'Âm thanh click cơ học',
  hapticsLabel: 'Rung nhẹ trên điện thoại',
  rebindTitle: 'Tùy chỉnh phím tắt',
  rebindHint: 'Nhấn vào ô phím để gán lại (hỗ trợ tổ hợp Shift / Alt, bấm Esc để hủy)',
  rebindListening: 'Nhấn phím mới...',
  resetBindings: 'Đặt lại mặc định',
  guideTitle: 'Hướng dẫn ký hiệu & phím tắt',
  guideNotationTitle: 'Ký hiệu xoay chuẩn 3×3 (WCA)',
  guideNotationFaces: 'R (Phải), L (Trái), U (Trên), D (Dưới), F (Trước), B (Sau) — xoay 90° cùng chiều kim đồng hồ khi nhìn thẳng vào mặt đó.',
  guideNotationPrime: 'Dấu phẩy (\') nghĩa là xoay ngược chiều kim đồng hồ 90° (ví dụ R\', U\').',
  guideNotationSlice: 'M (tầng giữa theo L), E (tầng ngang theo D), S (tầng đứng theo F).',
  guideNotationWide: 'r, l, u, d, f, b (hay Rw..Bw) — xoay cùng lúc 2 tầng.',
  guideNotationCube: 'x (theo R), y (theo U), z (theo F) — xoay toàn bộ khối để đổi góc nhìn.',
  guideShortcutsTitle: 'Phím tắt nhanh',
  guideShortcutSpace: 'Space — Trộn khối mới (Scramble 20 bước chuẩn WCA)',
  guideShortcutUndo: 'Ctrl+Z / Backspace — Hoàn tác (Undo) • Ctrl+Y — Làm lại (Redo)',
  guideShortcutDrag: 'Kéo chuột / vuốt trên khối 3D — Nhìn mặt sau & mặt dưới',
  guideCurrentMap: 'Bảng phím hiện tại',
  historyTitle: 'Lịch sử & Kỷ lục giải',
  historyEmpty: 'Chưa có lượt giải hoàn thành nào. Bấm Scramble để thử sức!',
  historyClear: 'Xóa lịch sử',
  historySolves: 'Lượt giải',
  close: 'Đóng',
};

const EN: Dictionary = {
  appName: 'CubeZero 3D',
  scramble: 'Scramble',
  reset: 'Reset',
  undo: 'Undo',
  redo: 'Redo',
  keypadToggle: 'Keypad',
  guide: 'Guide',
  history: 'Stats',
  settings: 'Settings',
  themeToggle: 'Toggle Light/Dark theme',
  movesLabel: 'Moves',
  tpsLabel: 'TPS',
  pbLabel: 'PB',
  ao5Label: 'Ao5',
  readyHint: 'Ready — make your first turn to start the timer',
  idleHint: 'Press Scramble (Space) to start a timed solve, or turn freely',
  runningHint: 'Solving...',
  solvedTitle: 'Cube Solved!',
  newPbBadge: 'NEW PB!',
  nextScramble: 'Next Scramble',
  peekHint: 'Drag to peek • Auto spring-back',
  orbitHint: 'Free Orbit • Double-tap to reset view',
  resetCamera: 'Reset View',
  tabFaces: 'Main Faces',
  tabWide: 'Wide (2-layer)',
  tabSliceRot: 'Slice & Rotations',
  settingsTitle: 'Simulator Settings',
  speedLabel: 'Turn Speed',
  speedInstant: '0ms (Instant)',
  speedFast: 'Snappy',
  speedSmooth: 'Smooth',
  cubeStyleLabel: '3D Cube Style',
  styleStickered: 'Stickered (Black)',
  styleStickerless: 'Stickerless',
  cameraModeLabel: 'Camera Mode',
  cameraPeek: 'Canonical + Spring Peek',
  cameraOrbit: 'Free 360° Orbit',
  keyPresetLabel: 'Keyboard Preset',
  presetNotation: 'Notation (R L U D F B)',
  presetNotationDesc: 'R/L/U/D/F/B, M/E/S, X/Y/Z • Shift = prime (\') • Alt = Wide • Arrows = cube rotation',
  presetCstimer: '2-Hand Speedcube (csTimer)',
  presetCstimerDesc: 'I/K=R/R\', D/E=L/L\', J/F=U/U\', S/L=D/D\', H/G=F/F\', W/O=B/B\' — 1 key per direction',
  audioLabel: 'Tactile Click Audio',
  hapticsLabel: 'Mobile Haptic Vibration',
  rebindTitle: 'Custom Keybindings',
  rebindHint: 'Click a binding to reassign (supports Shift / Alt combos, Esc to cancel)',
  rebindListening: 'Press a key...',
  resetBindings: 'Reset Defaults',
  guideTitle: 'Notation & Controls Guide',
  guideNotationTitle: 'Standard 3×3 Notation (WCA)',
  guideNotationFaces: 'R (Right), L (Left), U (Up), D (Down), F (Front), B (Back) — 90° clockwise looking at that face.',
  guideNotationPrime: 'Prime (\') means 90° counter-clockwise (e.g. R\', U\').',
  guideNotationSlice: 'M (middle, follows L), E (equator, follows D), S (standing, follows F).',
  guideNotationWide: 'r, l, u, d, f, b (aka Rw..Bw) — wide 2-layer turns.',
  guideNotationCube: 'x (follows R), y (follows U), z (follows F) — rotate the entire cube.',
  guideShortcutsTitle: 'Quick Shortcuts',
  guideShortcutSpace: 'Space — Generate new 20-move WCA Scramble',
  guideShortcutUndo: 'Ctrl+Z / Backspace — Undo • Ctrl+Y — Redo',
  guideShortcutDrag: 'Drag on 3D canvas — Peek around back & bottom faces',
  guideCurrentMap: 'Active Keymap',
  historyTitle: 'Solve History & Stats',
  historyEmpty: 'No completed solves yet. Hit Scramble to start timing!',
  historyClear: 'Clear History',
  historySolves: 'Solves',
  close: 'Close',
};

export function getDict(locale: Locale): Dictionary {
  return locale === 'en' ? EN : VI;
}
