import { GENTLE_GLOW_MAX_HZ, MAX_PEAK_HZ } from "./catalog.ts";

/**
 * Spatial blitz lightshow pattern engine (ITU-R BT.1702-3 PSE-safe).
 *
 * Models crowd phones as a binary ON/OFF matrix mapped to relative GPS
 * coordinates south of the Costinești Main Stage. Pure TypeScript only:
 * zero React, zero raw hex strings, zero formatted percentage displays.
 */

export const LIGHTSHOW_STORAGE_KEY = "stagebuddy_lightshow_patterns_v1";
export const LIGHTSHOW_BROADCAST_CHANNEL = "stagebuddy_lightshow_sync_v1";

export const LIGHTSHOW_MIN_HZ = 0.2;
export const LIGHTSHOW_MAX_HZ = MAX_PEAK_HZ;
export const LIGHTSHOW_GENTLE_MAX_HZ = GENTLE_GLOW_MAX_HZ;
export const LIGHTSHOW_MAX_FRAMES = 16;

export type GridPresetId = "small" | "main" | "arena";

export interface GridPresetSpec {
  readonly id: GridPresetId;
  readonly cols: number;
  readonly rows: number;
  readonly widthMeters: number;
  readonly depthMeters: number;
  readonly labelRo: string;
  readonly labelEn: string;
}

export const LIGHTSHOW_GRID_PRESETS: Readonly<Record<GridPresetId, GridPresetSpec>> = Object.freeze({
  small: Object.freeze({
    id: "small",
    cols: 16,
    rows: 9,
    widthMeters: 48,
    depthMeters: 27,
    labelRo: "16×9 · Scenă Mică (48m × 27m)",
    labelEn: "16×9 · Small Stage (48m × 27m)",
  }),
  main: Object.freeze({
    id: "main",
    cols: 24,
    rows: 10,
    widthMeters: 72,
    depthMeters: 30,
    labelRo: "24×10 · Main Stage (72m × 30m)",
    labelEn: "24×10 · Main Stage (72m × 30m)",
  }),
  arena: Object.freeze({
    id: "arena",
    cols: 32,
    rows: 12,
    widthMeters: 96,
    depthMeters: 36,
    labelRo: "32×12 · Arenă Completă (96m × 36m)",
    labelEn: "32×12 · Full Arena (96m × 36m)",
  }),
});

export type LightshowArtistId =
  | "art-albert-nbn"
  | "art-alex-velea"
  | "art-mgk"
  | "art-carlas-dreams";

export interface LightshowArtistMeta {
  readonly id: LightshowArtistId;
  readonly name: string;
  readonly stageNameRo: string;
  readonly stageNameEn: string;
  readonly timeSlot: string;
  readonly isLive: boolean;
  readonly stageAnchorLat: number;
  readonly stageAnchorLng: number;
}

export const LIGHTSHOW_ARTISTS: readonly LightshowArtistMeta[] = Object.freeze([
  Object.freeze({
    id: "art-albert-nbn",
    name: "ALBERT NBN",
    stageNameRo: "Main Stage · Costinești",
    stageNameEn: "Main Stage · Costinești",
    timeSlot: "21:30 – 22:30",
    isLive: true,
    stageAnchorLat: 43.953,
    stageAnchorLng: 28.637,
  }),
  Object.freeze({
    id: "art-alex-velea",
    name: "ALEX VELEA",
    stageNameRo: "Main Stage · Costinești",
    stageNameEn: "Main Stage · Costinești",
    timeSlot: "22:45 – 23:30",
    isLive: false,
    stageAnchorLat: 43.953,
    stageAnchorLng: 28.637,
  }),
  Object.freeze({
    id: "art-mgk",
    name: "MGK",
    stageNameRo: "Main Stage · Costinești",
    stageNameEn: "Main Stage · Costinești",
    timeSlot: "23:30 – 00:30",
    isLive: false,
    stageAnchorLat: 43.953,
    stageAnchorLng: 28.637,
  }),
  Object.freeze({
    id: "art-carlas-dreams",
    name: "CARLA'S DREAMS",
    stageNameRo: "Main Stage · Costinești",
    stageNameEn: "Main Stage · Costinești",
    timeSlot: "00:30 – 01:30",
    isLive: false,
    stageAnchorLat: 43.953,
    stageAnchorLng: 28.637,
  }),
]);

export function isLightshowArtistId(value: string): value is LightshowArtistId {
  return LIGHTSHOW_ARTISTS.some((artist) => artist.id === value);
}

export type ShapePresetId =
  | "heart"
  | "star"
  | "wave"
  | "checkerboard"
  | "ring"
  | "arrow_stage"
  | "border"
  | "diagonal";

export type DeadPixelTestMode =
  | "pattern"
  | "all_on"
  | "all_off"
  | "checkerboard"
  | "scan_h"
  | "scan_v"
  | "sector_ping";

export interface LightshowFrame {
  readonly id: string;
  readonly label: string;
  /** Row-major binary grid of length rows * cols (0 = blitz OFF, 1 = blitz ON). */
  readonly cells: readonly number[];
}

export interface ArtistLightshowPattern {
  readonly id: string;
  readonly artistId: LightshowArtistId;
  readonly name: string;
  readonly gridPreset: GridPresetId;
  readonly cols: number;
  readonly rows: number;
  readonly hz: number;
  readonly gentleGlow: boolean;
  readonly frames: readonly LightshowFrame[];
  readonly isActive: boolean;
  readonly updatedAt: string;
}

export interface LightshowSyncPayload {
  readonly version: 1;
  readonly updatedAt: string;
  readonly patterns: readonly ArtistLightshowPattern[];
}

export interface SectorGpsInfo {
  readonly row: number;
  readonly col: number;
  readonly lat: number;
  readonly lng: number;
  readonly zoneLabel: string;
  readonly distanceFromStageM: number;
  readonly lateralOffsetM: number;
}

export interface PatternPlaybackSample {
  readonly isLit: boolean;
  readonly intensity: number;
  readonly frameIndex: number;
  readonly effectiveHz: number;
}

/* -------------------------------------------------------------------------- */
/* Safety Clamp & Matrix Helpers                                              */
/* -------------------------------------------------------------------------- */

export function clampPatternHz(requestedHz: number, gentleGlow = false): number {
  const ceiling = gentleGlow ? LIGHTSHOW_GENTLE_MAX_HZ : LIGHTSHOW_MAX_HZ;
  if (!Number.isFinite(requestedHz) || requestedHz <= 0) {
    return gentleGlow ? LIGHTSHOW_GENTLE_MAX_HZ : 1.5;
  }
  const clamped = Math.max(LIGHTSHOW_MIN_HZ, Math.min(requestedHz, ceiling));
  return Math.round(clamped * 10) / 10;
}

export function createEmptyCells(cols: number, rows: number, fill: 0 | 1 = 0): number[] {
  const safeCols = Math.max(1, Math.floor(cols));
  const safeRows = Math.max(1, Math.floor(rows));
  return new Array<number>(safeCols * safeRows).fill(fill);
}

export function getCell(
  cells: readonly number[],
  cols: number,
  rows: number,
  row: number,
  col: number,
): 0 | 1 {
  if (row < 0 || row >= rows || col < 0 || col >= cols) return 0;
  return cells[row * cols + col] ? 1 : 0;
}

export function setCell(
  cells: readonly number[],
  cols: number,
  rows: number,
  row: number,
  col: number,
  value: 0 | 1,
): number[] {
  const next = normalizeCells(cells, cols, rows);
  if (row < 0 || row >= rows || col < 0 || col >= cols) return next;
  next[row * cols + col] = value ? 1 : 0;
  return next;
}

export function toggleCell(
  cells: readonly number[],
  cols: number,
  rows: number,
  row: number,
  col: number,
): number[] {
  const current = getCell(cells, cols, rows, row, col);
  return setCell(cells, cols, rows, row, col, current === 1 ? 0 : 1);
}

export function normalizeCells(cells: readonly number[], cols: number, rows: number): number[] {
  const expected = Math.max(1, cols) * Math.max(1, rows);
  const out = new Array<number>(expected).fill(0);
  const limit = Math.min(expected, cells.length);
  for (let i = 0; i < limit; i += 1) {
    out[i] = cells[i] ? 1 : 0;
  }
  return out;
}

export function invertCells(cells: readonly number[], cols: number, rows: number): number[] {
  return normalizeCells(cells, cols, rows).map((v) => (v === 1 ? 0 : 1));
}

export function mirrorCellsHorizontal(
  cells: readonly number[],
  cols: number,
  rows: number,
): number[] {
  const src = normalizeCells(cells, cols, rows);
  const out = createEmptyCells(cols, rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      out[r * cols + (cols - 1 - c)] = src[r * cols + c] ? 1 : 0;
    }
  }
  return out;
}

export function shiftCells(
  cells: readonly number[],
  cols: number,
  rows: number,
  dCol: number,
  dRow: number,
  wrap = false,
): number[] {
  const src = normalizeCells(cells, cols, rows);
  const out = createEmptyCells(cols, rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let nr = r + dRow;
      let nc = c + dCol;
      if (wrap) {
        nr = ((nr % rows) + rows) % rows;
        nc = ((nc % cols) + cols) % cols;
      }
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        out[nr * cols + nc] = src[r * cols + c] ? 1 : 0;
      }
    }
  }
  return out;
}

export function resizeCells(
  cells: readonly number[],
  oldCols: number,
  oldRows: number,
  newCols: number,
  newRows: number,
): number[] {
  const src = normalizeCells(cells, oldCols, oldRows);
  const out = createEmptyCells(newCols, newRows);
  for (let r = 0; r < newRows; r += 1) {
    const srcR = Math.min(oldRows - 1, Math.floor((r / newRows) * oldRows));
    for (let c = 0; c < newCols; c += 1) {
      const srcC = Math.min(oldCols - 1, Math.floor((c / newCols) * oldCols));
      out[r * newCols + c] = src[srcR * oldCols + srcC] ? 1 : 0;
    }
  }
  return out;
}

export function countLitCells(cells: readonly number[]): number {
  let count = 0;
  for (let i = 0; i < cells.length; i += 1) {
    if (cells[i]) count += 1;
  }
  return count;
}

export function findDefaultLitSector(pattern: ArtistLightshowPattern): {
  readonly row: number;
  readonly col: number;
} {
  const firstFrame = pattern.frames[0];
  if (firstFrame) {
    for (let r = 0; r < pattern.rows; r += 1) {
      for (let c = 0; c < pattern.cols; c += 1) {
        if (firstFrame.cells[r * pattern.cols + c]) {
          return { row: r, col: c };
        }
      }
    }
  }
  return {
    row: Math.floor(pattern.rows / 2),
    col: Math.floor(pattern.cols / 2),
  };
}

/** Deterministic pseudo-random mask so simulated offline phones stay steady per cell. */
export function isSimulatedDropoutCell(row: number, col: number, dropoutPercent: number): boolean {
  if (!Number.isFinite(dropoutPercent) || dropoutPercent <= 0) return false;
  const clamped = Math.min(100, Math.max(0, dropoutPercent));
  let hash = (row + 1) * 73856093 ^ (col + 1) * 19349663;
  hash = ((hash >>> 16) ^ hash) * 0x45d9f3b;
  hash = ((hash >>> 16) ^ hash) * 0x45d9f3b;
  hash = (hash >>> 16) ^ hash;
  const bucket = Math.abs(hash) % 100;
  return bucket < clamped;
}

/* -------------------------------------------------------------------------- */
/* 5x7 & 3x5 Pixel Bitmap Font + Text / Marquee Generators                    */
/* -------------------------------------------------------------------------- */

const FONT_5X7: Readonly<Record<string, readonly string[]>> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "10000", "11110", "00001", "00001", "11110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "♥": ["00000", "01010", "11111", "11111", "01110", "00100", "00000"],
  " ": ["000", "000", "000", "000", "000", "000", "000"],
};

const FONT_3X5: Readonly<Record<string, readonly string[]>> = {
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  J: ["001", "001", "001", "101", "010"],
  K: ["101", "101", "110", "101", "101"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "111", "101", "101"],
  N: ["101", "111", "111", "111", "101"],
  O: ["111", "101", "101", "101", "111"],
  P: ["111", "101", "111", "100", "100"],
  Q: ["111", "101", "101", "111", "001"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  U: ["101", "101", "101", "101", "111"],
  V: ["101", "101", "101", "101", "010"],
  W: ["101", "101", "111", "111", "101"],
  X: ["101", "101", "010", "101", "101"],
  Y: ["101", "101", "010", "010", "010"],
  Z: ["111", "001", "010", "100", "111"],
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "001", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  "!": ["010", "010", "010", "000", "010"],
  "?": ["111", "001", "010", "000", "010"],
  "+": ["000", "010", "111", "010", "000"],
  "-": ["000", "000", "111", "000", "000"],
  "*": ["101", "010", "111", "010", "101"],
  ".": ["000", "000", "000", "000", "010"],
  ":": ["000", "010", "000", "010", "000"],
  "/": ["001", "001", "010", "100", "100"],
  "♥": ["101", "111", "111", "010", "010"],
  " ": ["00", "00", "00", "00", "00"],
};

function normalizeBitmapText(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[ĂÂ]/g, "A")
    .replace(/Î/g, "I")
    .replace(/[Ș\u015E]/g, "S")
    .replace(/[Ț\u0162]/g, "T");
}

function buildTextBitmap(
  text: string,
  useCompactFont: boolean,
): { readonly width: number; readonly height: number; readonly rows: readonly string[] } {
  const font = useCompactFont ? FONT_3X5 : FONT_5X7;
  const glyphHeight = useCompactFont ? 5 : 7;
  const clean = normalizeBitmapText(text);
  if (!clean) {
    return { width: 0, height: glyphHeight, rows: new Array<string>(glyphHeight).fill("") };
  }

  const glyphs: Array<readonly string[]> = [];
  for (const ch of clean) {
    glyphs.push(font[ch] ?? font[" "] ?? new Array<string>(glyphHeight).fill("000"));
  }

  const rows: string[] = [];
  for (let r = 0; r < glyphHeight; r += 1) {
    rows.push(glyphs.map((g) => g[r] ?? "").join("0"));
  }
  return {
    width: rows[0]?.length ?? 0,
    height: glyphHeight,
    rows,
  };
}

export function rasterizeTextToCells(text: string, cols: number, rows: number): number[] {
  const out = createEmptyCells(cols, rows);
  let bitmap = buildTextBitmap(text, false);
  if (bitmap.width > cols || bitmap.height > rows) {
    const compact = buildTextBitmap(text, true);
    if (compact.width <= bitmap.width || bitmap.height > rows) {
      bitmap = compact;
    }
  }
  if (bitmap.width === 0) return out;

  const startCol = Math.floor((cols - bitmap.width) / 2);
  const startRow = Math.floor((rows - bitmap.height) / 2);

  for (let r = 0; r < bitmap.height; r += 1) {
    const targetR = startRow + r;
    if (targetR < 0 || targetR >= rows) continue;
    const line = bitmap.rows[r] ?? "";
    for (let c = 0; c < line.length; c += 1) {
      const targetC = startCol + c;
      if (targetC < 0 || targetC >= cols) continue;
      if (line[c] === "1") {
        out[targetR * cols + targetC] = 1;
      }
    }
  }
  return out;
}

export function generateTextMarqueeFrames(
  text: string,
  cols: number,
  rows: number,
  maxFrames = 8,
): LightshowFrame[] {
  const clean = normalizeBitmapText(text) || "WBT";
  let bitmap = buildTextBitmap(clean, false);
  if (bitmap.height > rows) {
    bitmap = buildTextBitmap(clean, true);
  }
  const count = Math.max(2, Math.min(LIGHTSHOW_MAX_FRAMES, maxFrames));
  if (bitmap.width === 0) {
    return [{ id: "frame-1", label: "F1", cells: createEmptyCells(cols, rows) }];
  }

  const startRow = Math.floor((rows - bitmap.height) / 2);
  const totalTravel = cols + bitmap.width;
  const frames: LightshowFrame[] = [];

  for (let i = 0; i < count; i += 1) {
    const offsetCol = Math.round(cols - (i / count) * totalTravel);
    const cells = createEmptyCells(cols, rows);
    for (let r = 0; r < bitmap.height; r += 1) {
      const targetR = startRow + r;
      if (targetR < 0 || targetR >= rows) continue;
      const line = bitmap.rows[r] ?? "";
      for (let c = 0; c < line.length; c += 1) {
        const targetC = offsetCol + c;
        if (targetC >= 0 && targetC < cols && line[c] === "1") {
          cells[targetR * cols + targetC] = 1;
        }
      }
    }
    frames.push({
      id: `marquee-${i + 1}`,
      label: `F${i + 1}`,
      cells,
    });
  }
  return frames;
}

/* -------------------------------------------------------------------------- */
/* Spatial Shape Presets                                                      */
/* -------------------------------------------------------------------------- */

export function generateShapeCells(
  shape: ShapePresetId,
  cols: number,
  rows: number,
  phase = 0,
): number[] {
  const out = createEmptyCells(cols, rows);
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;
  const rx = Math.max(1, cols / 2);
  const ry = Math.max(1, rows / 2);

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const nx = (c - cx) / rx;
      const ny = (r - cy) / ry;
      let lit = false;

      switch (shape) {
        case "heart": {
          const sx = nx * 1.35;
          const sy = -ny * 1.35 + 0.15;
          const eq = Math.pow(sx * sx + sy * sy - 1, 3) - sx * sx * Math.pow(sy, 3);
          lit = eq <= 0.08;
          break;
        }
        case "star": {
          const dist = Math.hypot(nx * 1.15, ny * 1.15);
          const angle = Math.atan2(ny, nx) - Math.PI / 2 + phase * 0.15;
          const lobe = 0.44 + 0.42 * Math.cos(5 * angle);
          lit = dist <= lobe;
          break;
        }
        case "wave": {
          const waveRow =
            cy + Math.sin((c / Math.max(1, cols)) * Math.PI * 2 + (phase * Math.PI) / 2) * (rows * 0.32);
          lit = Math.abs(r - waveRow) <= 1.05;
          break;
        }
        case "checkerboard": {
          lit = (r + c + phase) % 2 === 0;
          break;
        }
        case "ring": {
          const dist = Math.hypot(nx, ny);
          const radius = 0.45 + (phase % 3) * 0.2;
          lit = Math.abs(dist - radius) <= 0.22;
          break;
        }
        case "arrow_stage": {
          // Points up toward Row 0 (▲ SCENĂ / STAGE FRONT)
          const tipRow = phase % rows;
          const relR = (r - tipRow + rows) % rows;
          const isHead = relR < Math.ceil(rows * 0.45) && Math.abs(c - cx) <= relR * 1.15 + 0.5;
          const isShaft = relR >= Math.ceil(rows * 0.45) && Math.abs(c - cx) <= Math.max(1, cols * 0.08);
          lit = isHead || isShaft;
          break;
        }
        case "border": {
          const inset = phase % 2;
          lit =
            r === inset ||
            r === rows - 1 - inset ||
            c === inset ||
            c === cols - 1 - inset;
          break;
        }
        case "diagonal": {
          const band = (r + c + phase * 2) % 4;
          lit = band === 0 || band === 1;
          break;
        }
      }

      if (lit) {
        out[r * cols + c] = 1;
      }
    }
  }
  return out;
}

export function generateShapeAnimationFrames(
  shape: ShapePresetId,
  cols: number,
  rows: number,
): LightshowFrame[] {
  const frames: LightshowFrame[] = [];
  for (let i = 0; i < 4; i += 1) {
    frames.push({
      id: `${shape}-f${i + 1}`,
      label: `F${i + 1}`,
      cells: generateShapeCells(shape, cols, rows, i),
    });
  }
  return frames;
}

/* -------------------------------------------------------------------------- */
/* GPS Sector Location Mapping                                                */
/* -------------------------------------------------------------------------- */

function roundCoord(value: number): number {
  return Math.round(value * 100000) / 100000;
}

export function sectorToGpsCoordinate(
  artistId: LightshowArtistId,
  cols: number,
  rows: number,
  row: number,
  col: number,
  gridPreset: GridPresetId = "main",
): SectorGpsInfo {
  const artist = LIGHTSHOW_ARTISTS.find((a) => a.id === artistId) ?? LIGHTSHOW_ARTISTS[0]!;
  const preset = LIGHTSHOW_GRID_PRESETS[gridPreset] ?? LIGHTSHOW_GRID_PRESETS.main;
  const safeCols = Math.max(1, cols);
  const safeRows = Math.max(1, rows);
  const safeRow = Math.max(0, Math.min(safeRows - 1, row));
  const safeCol = Math.max(0, Math.min(safeCols - 1, col));

  const depthFraction = (safeRow + 0.5) / safeRows;
  const lateralFraction = (safeCol + 0.5) / safeCols - 0.5;

  const distanceFromStageM = Math.round((6 + depthFraction * preset.depthMeters) * 10) / 10;
  const lateralOffsetM = Math.round(lateralFraction * preset.widthMeters * 10) / 10;

  // Approximate meter-to-degree conversion at Costinești latitude (43.95° N)
  const lat = roundCoord(artist.stageAnchorLat - distanceFromStageM / 111320);
  const lng = roundCoord(artist.stageAnchorLng + lateralOffsetM / 80200);

  const depthZone =
    depthFraction < 0.34 ? "Front Pit" : depthFraction < 0.68 ? "Mid Crowd" : "Back Arena";
  const sideZone = lateralOffsetM < -4 ? "Left" : lateralOffsetM > 4 ? "Right" : "Center";

  return {
    row: safeRow,
    col: safeCol,
    lat,
    lng,
    zoneLabel: `${depthZone} · ${sideZone}`,
    distanceFromStageM,
    lateralOffsetM,
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic Time-Synced Pattern Evaluator                                */
/* -------------------------------------------------------------------------- */

export function evaluatePatternAtTime(
  pattern: ArtistLightshowPattern,
  elapsedMs: number,
  row: number,
  col: number,
  gentleGlowOverride?: boolean,
): PatternPlaybackSample {
  const gentleGlow = gentleGlowOverride ?? pattern.gentleGlow;
  const effectiveHz = clampPatternHz(pattern.hz, gentleGlow);
  const frames = pattern.frames;
  if (frames.length === 0) {
    return { isLit: false, intensity: 0, frameIndex: 0, effectiveHz };
  }

  const safeElapsed = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);

  if (frames.length === 1) {
    const activeCell = getCell(frames[0]!.cells, pattern.cols, pattern.rows, row, col) === 1;
    if (!activeCell) {
      return { isLit: false, intensity: 0, frameIndex: 0, effectiveHz };
    }
    const periodMs = 1000 / effectiveHz;
    const phase = (safeElapsed % periodMs) / periodMs;
    if (gentleGlow) {
      const intensity = (1 - Math.cos(phase * Math.PI * 2)) / 2;
      return { isLit: intensity >= 0.35, intensity, frameIndex: 0, effectiveHz };
    }
    const isLit = phase < 0.45;
    return { isLit, intensity: isLit ? 1 : 0, frameIndex: 0, effectiveHz };
  }

  // Multi-frame animation: advance 1 frame per stepPeriodMs = 1000 / effectiveHz
  // so no individual sector transitions faster than effectiveHz / 2 (strictly <= 1.25 Hz).
  const stepPeriodMs = 1000 / effectiveHz;
  const stepIndex = Math.floor(safeElapsed / stepPeriodMs);
  const frameIndex = stepIndex % frames.length;
  const frame = frames[frameIndex]!;
  const isLit = getCell(frame.cells, pattern.cols, pattern.rows, row, col) === 1;
  if (!gentleGlow) {
    return { isLit, intensity: isLit ? 1 : 0, frameIndex, effectiveHz };
  }
  const subPhase = (safeElapsed % stepPeriodMs) / stepPeriodMs;
  const envelope = Math.sin(subPhase * Math.PI);
  return {
    isLit,
    intensity: isLit ? Math.max(0.25, envelope) : 0,
    frameIndex,
    effectiveHz,
  };
}

/* -------------------------------------------------------------------------- */
/* Default Seeded Patterns + LocalStorage / BroadcastChannel Sync             */
/* -------------------------------------------------------------------------- */

export function createDefaultLightshowPatterns(): ArtistLightshowPattern[] {
  const main = LIGHTSHOW_GRID_PRESETS.main;
  const timestamp = "2026-07-18T21:30:00.000Z";

  return [
    {
      id: "pat-nbn-text",
      artistId: "art-albert-nbn",
      name: "NBN · WBT Text",
      gridPreset: "main",
      cols: main.cols,
      rows: main.rows,
      hz: 2.0,
      gentleGlow: false,
      isActive: true,
      updatedAt: timestamp,
      frames: [
        { id: "nbn-f1", label: "NBN", cells: rasterizeTextToCells("NBN", main.cols, main.rows) },
        { id: "nbn-f2", label: "WBT", cells: rasterizeTextToCells("WBT", main.cols, main.rows) },
      ],
    },
    {
      id: "pat-nbn-heart",
      artistId: "art-albert-nbn",
      name: "Trap Heartbeat",
      gridPreset: "main",
      cols: main.cols,
      rows: main.rows,
      hz: 1.8,
      gentleGlow: false,
      isActive: false,
      updatedAt: timestamp,
      frames: [
        { id: "nbn-h1", label: "Inimă", cells: generateShapeCells("heart", main.cols, main.rows, 0) },
        { id: "nbn-h2", label: "Inel", cells: generateShapeCells("ring", main.cols, main.rows, 1) },
      ],
    },
    {
      id: "pat-velea-wave",
      artistId: "art-alex-velea",
      name: "Val Costinești",
      gridPreset: "main",
      cols: main.cols,
      rows: main.rows,
      hz: 1.6,
      gentleGlow: false,
      isActive: true,
      updatedAt: timestamp,
      frames: generateShapeAnimationFrames("wave", main.cols, main.rows),
    },
    {
      id: "pat-velea-star",
      artistId: "art-alex-velea",
      name: "Stea Main Stage",
      gridPreset: "main",
      cols: main.cols,
      rows: main.rows,
      hz: 1.4,
      gentleGlow: false,
      isActive: false,
      updatedAt: timestamp,
      frames: [
        { id: "vel-s1", label: "Stea", cells: generateShapeCells("star", main.cols, main.rows, 0) },
        { id: "vel-s2", label: "Chenar", cells: generateShapeCells("border", main.cols, main.rows, 0) },
      ],
    },
    {
      id: "pat-mgk-strobe",
      artistId: "art-mgk",
      name: "MGK Strobe",
      gridPreset: "main",
      cols: main.cols,
      rows: main.rows,
      hz: 2.4,
      gentleGlow: false,
      isActive: true,
      updatedAt: timestamp,
      frames: [
        { id: "mgk-f1", label: "MGK", cells: rasterizeTextToCells("MGK", main.cols, main.rows) },
        { id: "mgk-f2", label: "Șah", cells: generateShapeCells("checkerboard", main.cols, main.rows, 0) },
      ],
    },
    {
      id: "pat-cd-pulse",
      artistId: "art-carlas-dreams",
      name: "CD Pulse",
      gridPreset: "main",
      cols: main.cols,
      rows: main.rows,
      hz: 1.0,
      gentleGlow: false,
      isActive: true,
      updatedAt: timestamp,
      frames: [
        { id: "cd-f1", label: "Inimă", cells: generateShapeCells("heart", main.cols, main.rows, 0) },
        { id: "cd-f2", label: "CD", cells: rasterizeTextToCells("CD", main.cols, main.rows) },
      ],
    },
  ];
}

export function sanitizePattern(raw: ArtistLightshowPattern): ArtistLightshowPattern {
  const preset = LIGHTSHOW_GRID_PRESETS[raw.gridPreset] ?? LIGHTSHOW_GRID_PRESETS.main;
  const cols = Number.isInteger(raw.cols) && raw.cols >= 4 && raw.cols <= 64 ? raw.cols : preset.cols;
  const rows = Number.isInteger(raw.rows) && raw.rows >= 4 && raw.rows <= 32 ? raw.rows : preset.rows;
  const gentleGlow = Boolean(raw.gentleGlow);
  const hz = clampPatternHz(raw.hz, gentleGlow);
  const rawFrames = Array.isArray(raw.frames) ? raw.frames.slice(0, LIGHTSHOW_MAX_FRAMES) : [];
  const frames: LightshowFrame[] =
    rawFrames.length > 0
      ? rawFrames.map((frame, index) => ({
          id: typeof frame.id === "string" && frame.id.trim() ? frame.id.trim() : `frame-${index + 1}`,
          label:
            typeof frame.label === "string" && frame.label.trim()
              ? frame.label.trim()
              : `F${index + 1}`,
          cells: normalizeCells(Array.isArray(frame.cells) ? frame.cells : [], cols, rows),
        }))
      : [{ id: "frame-1", label: "F1", cells: createEmptyCells(cols, rows) }];

  return {
    id: raw.id.trim() || `pat-${Date.now()}`,
    artistId: isLightshowArtistId(raw.artistId) ? raw.artistId : "art-albert-nbn",
    name: raw.name.trim() || "Pattern nou",
    gridPreset: preset.id,
    cols,
    rows,
    hz,
    gentleGlow,
    frames,
    isActive: Boolean(raw.isActive),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
  };
}

export function serializeLightshowPatterns(patterns: readonly ArtistLightshowPattern[]): string {
  const payload: LightshowSyncPayload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    patterns: patterns.map(sanitizePattern),
  };
  return JSON.stringify(payload);
}

export function parseLightshowPatterns(raw: string | null | undefined): ArtistLightshowPattern[] | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LightshowSyncPayload> | null;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.patterns) || parsed.patterns.length === 0) {
      return null;
    }
    const valid: ArtistLightshowPattern[] = [];
    for (const item of parsed.patterns) {
      if (!item || typeof item !== "object") continue;
      if (typeof item.id !== "string" || typeof item.artistId !== "string") continue;
      if (!isLightshowArtistId(item.artistId)) continue;
      valid.push(sanitizePattern(item as ArtistLightshowPattern));
    }
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

export function getActivePatternForArtist(
  patterns: readonly ArtistLightshowPattern[],
  artistId: string,
): ArtistLightshowPattern {
  const forArtist = patterns.filter((p) => p.artistId === artistId);
  const active = forArtist.find((p) => p.isActive) ?? forArtist[0];
  if (active) return active;
  const defaults = createDefaultLightshowPatterns();
  return (
    defaults.find((p) => p.artistId === artistId && p.isActive) ??
    defaults.find((p) => p.artistId === artistId) ??
    defaults[0]!
  );
}

export function loadLightshowPatternsFromStorage(): ArtistLightshowPattern[] {
  if (typeof window === "undefined") {
    return createDefaultLightshowPatterns();
  }
  try {
    const raw = window.localStorage.getItem(LIGHTSHOW_STORAGE_KEY);
    return parseLightshowPatterns(raw) ?? createDefaultLightshowPatterns();
  } catch {
    return createDefaultLightshowPatterns();
  }
}

export function saveLightshowPatternsToStorage(patterns: readonly ArtistLightshowPattern[]): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = serializeLightshowPatterns(patterns);
    window.localStorage.setItem(LIGHTSHOW_STORAGE_KEY, serialized);
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(LIGHTSHOW_BROADCAST_CHANNEL);
      channel.postMessage({ type: "lightshow-sync", payload: serialized });
      channel.close();
    }
  } catch {
    // Ignore storage or broadcast errors in restricted frames
  }
}
