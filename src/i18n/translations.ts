import type { Locale } from '../core/types';

export interface Dictionary {
  appName: string;
  scramble: string;
  reset: string;
  undo: string;
  redo: string;
  smash: string;
  reassemble: string;
  online: string;
  tutorial: string;
  scrambleIo: string;
  customize: string;
  account: string;
  keypadToggle: string;
  guide: string;
  history: string;
  settings: string;
  themeToggle: string;
  menu: string;
  more: string;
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
  dynamicAxisLabel: string;
  dynamicAxisDesc: string;
  mouseCubeLabel: string;
  mouseCubeDesc: string;
  keyPresetLabel: string;
  presetNotation: string;
  presetNotationDesc: string;
  presetCstimer: string;
  presetCstimerDesc: string;
  presetCustom: string;
  presetCustomDesc: string;
  audioLabel: string;
  hapticsLabel: string;
  rebindTitle: string;
  rebindHint: string;
  rebindListening: string;
  resetBindings: string;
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
  smash: 'Đập khối',
  reassemble: 'Lắp lại Rubik',
  online: 'Online 1v1',
  tutorial: 'Học giải 7 bước',
  scrambleIo: 'Scramble & Lưu',
  customize: 'Tùy biến',
  account: 'Tài khoản',
  keypadToggle: 'Nút ảo',
  guide: 'Ký hiệu',
  history: 'Kỷ lục',
  settings: 'Cài đặt',
  themeToggle: 'Giao diện Sáng/Tối',
  menu: 'Khác',
  more: 'Khác',
  movesLabel: 'Bước',
  tpsLabel: 'TPS',
  pbLabel: 'PB',
  ao5Label: 'Ao5',
  readyHint: 'Sẵn sàng — nhấn bước xoay đầu tiên để bắt đầu tính giờ',
  idleHint: 'Kéo trên khối / cuộn chuột để xoay tầng • Kéo nền để xoay góc nhìn • Space = Scramble',
  runningHint: 'Đang giải...',
  solvedTitle: 'Đã giải xong!',
  newPbBadge: 'KỶ LỤC MỚI!',
  nextScramble: 'Scramble tiếp',
  peekHint: 'Kéo nền để nhìn quanh • Tự hồi góc',
  orbitHint: 'Trục động theo góc nhìn',
  resetCamera: 'Về góc chuẩn',
  tabFaces: '6 Mặt chính',
  tabWide: 'Wide (2 tầng)',
  tabSliceRot: 'Slice & Xoay khối',
  settingsTitle: 'Cài đặt & Bind phím',
  speedLabel: 'Tốc độ xoay',
  speedInstant: '0ms (Tức thì)',
  speedFast: 'Siêu nhanh',
  speedSmooth: 'Mượt mà',
  cubeStyleLabel: 'Kiểu khối 3D',
  styleStickered: 'Stickered (Viền đen)',
  styleStickerless: 'Stickerless (Tràn viền)',
  cameraModeLabel: 'Chế độ Camera kéo nền',
  cameraPeek: 'Nhìn trộm (tự hồi góc)',
  cameraOrbit: 'Xoay tự do 360° (Orbit)',
  dynamicAxisLabel: 'Đặt trục động theo hướng kéo',
  dynamicAxisDesc: 'Khi kéo nền xoay camera sang mặt nào, phím & nút ảo tự xoay theo đúng mặt bạn đang nhìn.',
  mouseCubeLabel: 'Kéo thả & con lăn trên mặt khối',
  mouseCubeDesc: 'Kéo trực tiếp lên mặt Rubik để xoay tầng; cuộn con lăn chuột trên từng ô (1-9) để xoay đúng hàng/cột B/S/F, L/M/R, U/E/D.',
  keyPresetLabel: 'Profile bàn phím',
  presetNotation: 'Trực quan (R L U D F B)',
  presetNotationDesc: 'R/L/U/D/F/B, M/E/S, X/Y/Z • Shift = ngược (\') • Alt = Wide • Mũi tên = xoay khối',
  presetCstimer: 'Speedcube 2 tay (csTimer)',
  presetCstimerDesc: 'I/K=R/R\', D/E=L/L\', J/F=U/U\', S/L=D/D\', H/G=F/F\', W/O=B/B\' — 1 phím mỗi chiều',
  presetCustom: 'Tùy chỉnh riêng (Custom)',
  presetCustomDesc: 'Profile độc lập để bạn tự thiết kế toàn bộ tổ hợp phím và đồng bộ Cloud.',
  audioLabel: 'Âm thanh click & đập Rubik',
  hapticsLabel: 'Rung nhẹ trên điện thoại',
  rebindTitle: 'Bind phím tùy chỉnh',
  rebindHint: 'Nhấn ô phím để gán lại (hỗ trợ Shift / Alt / Ctrl, bấm Esc để hủy)',
  rebindListening: 'Nhấn phím mới...',
  resetBindings: 'Đặt lại mặc định',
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
  smash: 'Smash',
  reassemble: 'Reassemble Cube',
  online: 'Online 1v1',
  tutorial: '7-Step Tutorial',
  scrambleIo: 'Scramble & Save',
  customize: 'Customize',
  account: 'Account',
  keypadToggle: 'Keypad',
  guide: 'Notation',
  history: 'Stats',
  settings: 'Settings',
  themeToggle: 'Light/Dark Theme',
  menu: 'More',
  more: 'More',
  movesLabel: 'Moves',
  tpsLabel: 'TPS',
  pbLabel: 'PB',
  ao5Label: 'Ao5',
  readyHint: 'Ready — make your first turn to start the timer',
  idleHint: 'Drag/Scroll on cube to turn • Drag background to orbit • Space = Scramble',
  runningHint: 'Solving...',
  solvedTitle: 'Cube Solved!',
  newPbBadge: 'NEW PB!',
  nextScramble: 'Next Scramble',
  peekHint: 'Drag bg to peek • Spring-back',
  orbitHint: 'Dynamic View Axis',
  resetCamera: 'Reset View',
  tabFaces: 'Main Faces',
  tabWide: 'Wide (2-layer)',
  tabSliceRot: 'Slice & Rotations',
  settingsTitle: 'Settings & Keybinds',
  speedLabel: 'Turn Speed',
  speedInstant: '0ms (Instant)',
  speedFast: 'Snappy',
  speedSmooth: 'Smooth',
  cubeStyleLabel: '3D Cube Style',
  styleStickered: 'Stickered (Black)',
  styleStickerless: 'Stickerless',
  cameraModeLabel: 'Background Drag Camera',
  cameraPeek: 'Spring Peek',
  cameraOrbit: 'Free 360° Orbit',
  dynamicAxisLabel: 'Dynamic View-Aligned Axis',
  dynamicAxisDesc: 'Automatically aligns R/L/U/D/F/B keys & buttons to whichever face is facing your camera.',
  mouseCubeLabel: 'Mouse Drag & Wheel on Cube',
  mouseCubeDesc: 'Drag directly on cube faces to turn layers; scroll mouse wheel on any cell (1-9) to turn its mapped row/column (B/S/F, L/M/R, U/E/D).',
  keyPresetLabel: 'Keyboard Profile',
  presetNotation: 'Notation (R L U D F B)',
  presetNotationDesc: 'R/L/U/D/F/B, M/E/S, X/Y/Z • Shift = prime (\') • Alt = Wide • Arrows = cube rotation',
  presetCstimer: '2-Hand Speedcube (csTimer)',
  presetCstimerDesc: 'I/K=R/R\', D/E=L/L\', J/F=U/U\', S/L=D/D\', H/G=F/F\', W/O=B/B\' — 1 key per direction',
  presetCustom: 'Custom Profile',
  presetCustomDesc: 'Independent custom keybind profile with Cloud sync.',
  audioLabel: 'Tactile Click & Smash Audio',
  hapticsLabel: 'Mobile Haptic Vibration',
  rebindTitle: 'Custom Keybindings',
  rebindHint: 'Click a slot to rebind (supports Shift / Alt / Ctrl, Esc to cancel)',
  rebindListening: 'Press any key...',
  resetBindings: 'Reset Defaults',
  historyTitle: 'Solve History & Stats',
  historyEmpty: 'No completed solves yet. Hit Scramble to start timing!',
  historyClear: 'Clear History',
  historySolves: 'Solves',
  close: 'Close',
};

export function getDict(locale: Locale): Dictionary {
  return locale === 'en' ? EN : VI;
}
