"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  LIGHTSHOW_ARTISTS,
  LIGHTSHOW_GENTLE_MAX_HZ,
  LIGHTSHOW_GRID_PRESETS,
  LIGHTSHOW_MAX_FRAMES,
  LIGHTSHOW_MAX_HZ,
  LIGHTSHOW_MIN_HZ,
  clampPatternHz,
  countLitCells,
  createEmptyCells,
  evaluatePatternAtTime,
  findDefaultLitSector,
  generateShapeAnimationFrames,
  generateShapeCells,
  generateTextMarqueeFrames,
  getCell,
  invertCells,
  isSimulatedDropoutCell,
  mirrorCellsHorizontal,
  rasterizeTextToCells,
  resizeCells,
  sectorToGpsCoordinate,
  setCell,
  shiftCells,
  type ArtistLightshowPattern,
  type DeadPixelTestMode,
  type GridPresetId,
  type LightshowArtistId,
  type LightshowFrame,
  type ShapePresetId,
} from "../lib/lightshowPatterns.ts";
import type { OpsCopy } from "../lib/opsStore.ts";
import type { AppRole, Locale } from "../lib/types.ts";

export interface OpsLightshowPanelProps {
  readonly patterns: readonly ArtistLightshowPattern[];
  readonly actorRole: AppRole;
  readonly locale: Locale;
  readonly copy: OpsCopy;
  readonly onSavePattern: (pattern: ArtistLightshowPattern) => { readonly ok: boolean; readonly message?: string };
  readonly onActivatePattern: (patternId: string) => { readonly ok: boolean; readonly message?: string };
  readonly onDeletePattern: (patternId: string) => { readonly ok: boolean; readonly message?: string };
}

type BrushMode = "toggle" | "paint" | "erase";

const SHAPE_OPTIONS: ReadonlyArray<{
  readonly id: ShapePresetId;
  readonly labelRo: string;
  readonly labelEn: string;
  readonly icon: string;
}> = [
  { id: "heart", labelRo: "Inimă", labelEn: "Heart", icon: "♥" },
  { id: "star", labelRo: "Stea", labelEn: "Star", icon: "★" },
  { id: "wave", labelRo: "Val", labelEn: "Wave", icon: "〰" },
  { id: "checkerboard", labelRo: "Șah", labelEn: "Checker", icon: "▦" },
  { id: "ring", labelRo: "Inel", labelEn: "Ring", icon: "◎" },
  { id: "arrow_stage", labelRo: "Săgeată Scenă", labelEn: "Stage Arrow", icon: "▲" },
  { id: "border", labelRo: "Chenar", labelEn: "Border", icon: "▢" },
  { id: "diagonal", labelRo: "Diagonală", labelEn: "Diagonal", icon: "▤" },
];

const DROPOUT_OPTIONS = [0, 5, 15, 30] as const;

function buildBlankDraft(
  artistId: LightshowArtistId,
  base?: ArtistLightshowPattern,
): ArtistLightshowPattern {
  const preset = base ? LIGHTSHOW_GRID_PRESETS[base.gridPreset] : LIGHTSHOW_GRID_PRESETS.main;
  const nowIso = new Date().toISOString();
  return {
    id: `pat-${artistId}-${Date.now()}`,
    artistId,
    name: base ? `${base.name} (Copie)` : "Pattern nou",
    gridPreset: preset.id,
    cols: base ? base.cols : preset.cols,
    rows: base ? base.rows : preset.rows,
    hz: base ? base.hz : 1.8,
    gentleGlow: base ? base.gentleGlow : false,
    frames: base
      ? base.frames.map((f, idx) => ({
          id: `${f.id}-copy-${idx + 1}`,
          label: f.label,
          cells: [...f.cells],
        }))
      : [
          {
            id: `frame-${Date.now()}-1`,
            label: "F1",
            cells: createEmptyCells(preset.cols, preset.rows),
          },
        ],
    isActive: false,
    updatedAt: nowIso,
  };
}

function FrameMiniPreview({
  frame,
  cols,
  rows,
}: {
  readonly frame: LightshowFrame;
  readonly cols: number;
  readonly rows: number;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gap: 1,
        width: 72,
        height: 34,
        padding: 3,
        borderRadius: 6,
        backgroundColor: "#0B0F17",
        border: "1px solid rgba(255,255,255,0.16)",
      }}
      aria-hidden="true"
    >
      {Array.from({ length: rows * cols }, (_, idx) => {
        const lit = Boolean(frame.cells[idx]);
        return (
          <span
            key={idx}
            style={{
              backgroundColor: lit ? "#FFFFFF" : "#1E2534",
              borderRadius: 1,
            }}
          />
        );
      })}
    </div>
  );
}

export function OpsLightshowPanel({
  patterns,
  locale,
  copy,
  onSavePattern,
  onActivatePattern,
  onDeletePattern,
}: OpsLightshowPanelProps) {
  const [selectedArtistId, setSelectedArtistId] = useState<LightshowArtistId>("art-albert-nbn");

  const artistPatterns = useMemo(
    () => patterns.filter((p) => p.artistId === selectedArtistId),
    [patterns, selectedArtistId],
  );

  const initialForArtist =
    artistPatterns.find((p) => p.isActive) ?? artistPatterns[0] ?? patterns[0]!;

  const [selectedPatternId, setSelectedPatternId] = useState<string>(initialForArtist.id);
  const [draft, setDraft] = useState<ArtistLightshowPattern>(initialForArtist);
  const [selectedFrameIndex, setSelectedFrameIndex] = useState<number>(0);

  // Canvas & interaction state
  const [brushMode, setBrushMode] = useState<BrushMode>("toggle");
  const [showGridLines, setShowGridLines] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackElapsedMs, setPlaybackElapsedMs] = useState<number>(0);
  const [inspectedSector, setInspectedSector] = useState<{ readonly row: number; readonly col: number }>(
    () => findDefaultLitSector(initialForArtist),
  );

  // Pointer drag drawing
  const isDrawingRef = useRef<boolean>(false);
  const dragPaintValueRef = useRef<0 | 1>(1);

  // Text & Shape generators
  const [textInput, setTextInput] = useState<string>("NBN");
  const [shapeApplyMode, setShapeApplyMode] = useState<"frame" | "animate">("frame");

  // Feedback
  const [feedback, setFeedback] = useState<{ readonly text: string; readonly isError: boolean } | null>(
    null,
  );

  // Fullscreen Dead-Pixel Test modal state
  const [deadPixelOpen, setDeadPixelOpen] = useState<boolean>(false);
  const [deadPixelMode, setDeadPixelMode] = useState<DeadPixelTestMode>("pattern");
  const [deadPixelDropout, setDeadPixelDropout] = useState<number>(0);
  const [deadPixelGridLines, setDeadPixelGridLines] = useState<boolean>(true);
  const [deadPixelHudHidden, setDeadPixelHudHidden] = useState<boolean>(false);
  const [deadPixelPlaying, setDeadPixelPlaying] = useState<boolean>(true);
  const [deadPixelElapsedMs, setDeadPixelElapsedMs] = useState<number>(0);
  const [pingSector, setPingSector] = useState<{ readonly row: number; readonly col: number }>(
    () => findDefaultLitSector(initialForArtist),
  );

  // Sync draft when artist changes or saved pattern changes externally (e.g. Reset Sandbox)
  useEffect(() => {
    const list = patterns.filter((p) => p.artistId === selectedArtistId);
    const matching = list.find((p) => p.id === selectedPatternId);
    const fallback = list.find((p) => p.isActive) ?? list[0];
    const target = matching ?? fallback;
    if (target) {
      setSelectedPatternId(target.id);
      setDraft(target);
      setSelectedFrameIndex((prev) => Math.min(prev, Math.max(0, target.frames.length - 1)));
      setInspectedSector(findDefaultLitSector(target));
    }
  }, [patterns, selectedArtistId, selectedPatternId]);

  useEffect(() => {
    const stopDrawing = () => {
      isDrawingRef.current = false;
    };
    window.addEventListener("pointerup", stopDrawing);
    return () => window.removeEventListener("pointerup", stopDrawing);
  }, []);

  // Inline preview playback loop
  useEffect(() => {
    if (!isPlaying) return;
    const startTime = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      setPlaybackElapsedMs(now - startTime);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Fullscreen dead-pixel diagnostic playback loop + keyboard shortcuts
  useEffect(() => {
    if (!deadPixelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDeadPixelOpen(false);
      } else if (event.key.toLowerCase() === "h") {
        setDeadPixelHudHidden((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deadPixelOpen]);

  useEffect(() => {
    if (!deadPixelOpen || !deadPixelPlaying) return;
    const startTime = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      setDeadPixelElapsedMs(now - startTime);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [deadPixelOpen, deadPixelPlaying]);

  const activeFrameIndex = Math.min(selectedFrameIndex, Math.max(0, draft.frames.length - 1));
  const currentFrame = draft.frames[activeFrameIndex] ?? draft.frames[0]!;
  const effectiveHz = clampPatternHz(draft.hz, draft.gentleGlow);

  const inspectedGps = useMemo(
    () =>
      sectorToGpsCoordinate(
        draft.artistId,
        draft.cols,
        draft.rows,
        inspectedSector.row,
        inspectedSector.col,
        draft.gridPreset,
      ),
    [draft.artistId, draft.cols, draft.rows, draft.gridPreset, inspectedSector.row, inspectedSector.col],
  );

  const pingGps = useMemo(
    () =>
      sectorToGpsCoordinate(
        draft.artistId,
        draft.cols,
        draft.rows,
        pingSector.row,
        pingSector.col,
        draft.gridPreset,
      ),
    [draft.artistId, draft.cols, draft.rows, draft.gridPreset, pingSector.row, pingSector.col],
  );

  const updateCurrentFrameCells = (nextCells: number[]) => {
    setIsPlaying(false);
    setDraft((prev) => {
      const nextFrames = prev.frames.map((frame, idx) =>
        idx === activeFrameIndex ? { ...frame, cells: nextCells } : frame,
      );
      return { ...prev, frames: nextFrames };
    });
  };

  const handleSelectArtist = (artistId: LightshowArtistId) => {
    setSelectedArtistId(artistId);
    setIsPlaying(false);
    setFeedback(null);
    const list = patterns.filter((p) => p.artistId === artistId);
    const active = list.find((p) => p.isActive) ?? list[0];
    if (active) {
      setSelectedPatternId(active.id);
      setDraft(active);
      setSelectedFrameIndex(0);
      setInspectedSector(findDefaultLitSector(active));
    }
  };

  const handleSelectPattern = (pattern: ArtistLightshowPattern) => {
    setIsPlaying(false);
    setFeedback(null);
    setSelectedPatternId(pattern.id);
    setDraft(pattern);
    setSelectedFrameIndex(0);
    setInspectedSector(findDefaultLitSector(pattern));
  };

  const handleCreateNewPattern = () => {
    setIsPlaying(false);
    setFeedback(null);
    const created = buildBlankDraft(selectedArtistId);
    const res = onSavePattern(created);
    if (res.ok) {
      setSelectedPatternId(created.id);
      setDraft(created);
      setSelectedFrameIndex(0);
      setFeedback({ text: copy.lightshowSavedToast, isError: false });
    } else if (res.message) {
      setFeedback({ text: res.message, isError: true });
    }
  };

  const handleDuplicatePattern = () => {
    setIsPlaying(false);
    setFeedback(null);
    const duplicated = buildBlankDraft(selectedArtistId, draft);
    const res = onSavePattern(duplicated);
    if (res.ok) {
      setSelectedPatternId(duplicated.id);
      setDraft(duplicated);
      setSelectedFrameIndex(0);
      setFeedback({ text: copy.lightshowSavedToast, isError: false });
    } else if (res.message) {
      setFeedback({ text: res.message, isError: true });
    }
  };

  const handleDeletePattern = (patternId: string) => {
    setIsPlaying(false);
    const res = onDeletePattern(patternId);
    if (!res.ok) {
      setFeedback({
        text: res.message || copy.lightshowErrorLastPattern,
        isError: true,
      });
      return;
    }
    setFeedback(null);
  };

  const handleSaveDraft = () => {
    const res = onSavePattern(draft);
    if (!res.ok) {
      setFeedback({ text: res.message ?? "Save failed", isError: true });
      return;
    }
    setFeedback({ text: copy.lightshowSavedToast, isError: false });
  };

  const handleCellPointerDown = (row: number, col: number) => {
    setIsPlaying(false);
    setInspectedSector({ row, col });
    const current = getCell(currentFrame.cells, draft.cols, draft.rows, row, col);
    const targetVal: 0 | 1 =
      brushMode === "paint" ? 1 : brushMode === "erase" ? 0 : current === 1 ? 0 : 1;
    dragPaintValueRef.current = targetVal;
    isDrawingRef.current = true;
    updateCurrentFrameCells(setCell(currentFrame.cells, draft.cols, draft.rows, row, col, targetVal));
  };

  const handleCellPointerEnter = (row: number, col: number) => {
    setInspectedSector({ row, col });
    if (!isDrawingRef.current) return;
    updateCurrentFrameCells(
      setCell(currentFrame.cells, draft.cols, draft.rows, row, col, dragPaintValueRef.current),
    );
  };

  const handleGridPresetChange = (presetId: GridPresetId) => {
    const nextSpec = LIGHTSHOW_GRID_PRESETS[presetId];
    setIsPlaying(false);
    setDraft((prev) => ({
      ...prev,
      gridPreset: nextSpec.id,
      cols: nextSpec.cols,
      rows: nextSpec.rows,
      frames: prev.frames.map((frame) => ({
        ...frame,
        cells: resizeCells(frame.cells, prev.cols, prev.rows, nextSpec.cols, nextSpec.rows),
      })),
    }));
    setInspectedSector({ row: 0, col: 0 });
  };

  const handleAddFrame = () => {
    if (draft.frames.length >= LIGHTSHOW_MAX_FRAMES) return;
    setIsPlaying(false);
    const nextIndex = draft.frames.length;
    const newFrame: LightshowFrame = {
      id: `frame-${Date.now()}-${nextIndex + 1}`,
      label: `F${nextIndex + 1}`,
      cells: createEmptyCells(draft.cols, draft.rows),
    };
    setDraft((prev) => ({ ...prev, frames: [...prev.frames, newFrame] }));
    setSelectedFrameIndex(nextIndex);
  };

  const handleDuplicateFrame = () => {
    if (draft.frames.length >= LIGHTSHOW_MAX_FRAMES) return;
    setIsPlaying(false);
    const clone: LightshowFrame = {
      id: `frame-${Date.now()}-dup`,
      label: `${currentFrame.label}*`,
      cells: [...currentFrame.cells],
    };
    const nextFrames = [...draft.frames];
    nextFrames.splice(activeFrameIndex + 1, 0, clone);
    setDraft((prev) => ({ ...prev, frames: nextFrames }));
    setSelectedFrameIndex(activeFrameIndex + 1);
  };

  const handleMoveFrame = (direction: -1 | 1) => {
    const targetIdx = activeFrameIndex + direction;
    if (targetIdx < 0 || targetIdx >= draft.frames.length) return;
    setIsPlaying(false);
    const nextFrames = [...draft.frames];
    const [moved] = nextFrames.splice(activeFrameIndex, 1);
    if (!moved) return;
    nextFrames.splice(targetIdx, 0, moved);
    setDraft((prev) => ({ ...prev, frames: nextFrames }));
    setSelectedFrameIndex(targetIdx);
  };

  const handleDeleteFrame = () => {
    if (draft.frames.length <= 1) return;
    setIsPlaying(false);
    const nextFrames = draft.frames.filter((_, idx) => idx !== activeFrameIndex);
    setDraft((prev) => ({ ...prev, frames: nextFrames }));
    setSelectedFrameIndex(Math.max(0, activeFrameIndex - 1));
  };

  const handleApplyText = () => {
    setIsPlaying(false);
    const cells = rasterizeTextToCells(textInput, draft.cols, draft.rows);
    setDraft((prev) => ({
      ...prev,
      frames: prev.frames.map((frame, idx) =>
        idx === activeFrameIndex
          ? { ...frame, label: textInput.trim().slice(0, 6) || frame.label, cells }
          : frame,
      ),
    }));
  };

  const handleApplyMarquee = () => {
    setIsPlaying(false);
    const marqueeFrames = generateTextMarqueeFrames(textInput, draft.cols, draft.rows, 8);
    setDraft((prev) => ({ ...prev, frames: marqueeFrames }));
    setSelectedFrameIndex(0);
  };

  const handleApplyShape = (shapeId: ShapePresetId) => {
    setIsPlaying(false);
    if (shapeApplyMode === "animate") {
      const animFrames = generateShapeAnimationFrames(shapeId, draft.cols, draft.rows);
      setDraft((prev) => ({ ...prev, frames: animFrames }));
      setSelectedFrameIndex(0);
    } else {
      updateCurrentFrameCells(generateShapeCells(shapeId, draft.cols, draft.rows, 0));
    }
  };

  const activePlaybackSample = isPlaying
    ? evaluatePatternAtTime(draft, playbackElapsedMs, 0, 0)
    : null;
  const activeFrameForGrid = activePlaybackSample
    ? draft.frames[activePlaybackSample.frameIndex] ?? currentFrame
    : currentFrame;

  const litCount = countLitCells(activeFrameForGrid.cells);
  const totalSectors = draft.cols * draft.rows;
  const bpm = Math.round(effectiveHz * 60);

  const evaluateDeadPixelCell = (row: number, col: number): { readonly lit: boolean; readonly intensity: number } => {
    if (isSimulatedDropoutCell(row, col, deadPixelDropout)) {
      return { lit: false, intensity: 0 };
    }
    switch (deadPixelMode) {
      case "all_on":
        return { lit: true, intensity: 1 };
      case "all_off":
        return { lit: false, intensity: 0 };
      case "checkerboard": {
        const phase = Math.floor(deadPixelElapsedMs / (1000 / Math.max(0.5, effectiveHz))) % 2;
        const lit = (row + col + phase) % 2 === 0;
        return { lit, intensity: lit ? 1 : 0 };
      }
      case "scan_h": {
        const activeRow =
          Math.floor((deadPixelElapsedMs / 1000) * Math.max(1, effectiveHz * 3)) % draft.rows;
        const lit = row === activeRow;
        return { lit, intensity: lit ? 1 : 0 };
      }
      case "scan_v": {
        const activeCol =
          Math.floor((deadPixelElapsedMs / 1000) * Math.max(1, effectiveHz * 4)) % draft.cols;
        const lit = col === activeCol;
        return { lit, intensity: lit ? 1 : 0 };
      }
      case "sector_ping": {
        const lit = row === pingSector.row && col === pingSector.col;
        return { lit, intensity: lit ? 1 : 0 };
      }
      case "pattern":
      default: {
        const sample = evaluatePatternAtTime(draft, deadPixelElapsedMs, row, col);
        return { lit: sample.isLit, intensity: sample.intensity };
      }
    }
  };

  return (
    <section
      className="editorial-card"
      style={{ marginBottom: 22 }}
      data-testid="ops-lightshow-panel"
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h3
            style={{
              margin: "0 0 4px",
              fontFamily: "var(--font-display)",
              fontSize: 20,
              lineHeight: 1.35,
            }}
          >
            {copy.lightshowHeading}
          </h3>
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", maxWidth: 740 }}>
            {copy.lightshowSubheading}
          </p>
        </div>

        <div
          className="mode-badge"
          style={{
            backgroundColor: "var(--brand-orchid-soft)",
            color: "var(--brand-orchid-text)",
          }}
        >
          {copy.lightshowPseBadge}
        </div>
      </div>

      {/* Artist Selector (strictly the 4 Costinesti lineup artists) */}
      <div className="sunken-well" style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 8 }}>
          {copy.lightshowArtistLabel}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {LIGHTSHOW_ARTISTS.map((artist) => {
            const isSelected = artist.id === selectedArtistId;
            const artistActive = patterns.find((p) => p.artistId === artist.id && p.isActive);
            return (
              <button
                key={artist.id}
                type="button"
                data-testid={`lightshow-artist-btn-${artist.id}`}
                className={`pill-nav-link ${isSelected ? "active" : ""}`}
                onClick={() => handleSelectArtist(artist.id)}
              >
                <span>{artist.name}</span>
                {artist.isLive ? (
                  <span
                    className="coral-pill"
                    style={{ padding: "2px 7px", fontSize: 10 }}
                  >
                    {copy.lightshowLiveBadge}
                  </span>
                ) : (
                  <span style={{ fontSize: 11, opacity: 0.78 }}>{artist.timeSlot}</span>
                )}
                {artistActive ? (
                  <span style={{ fontSize: 10, opacity: 0.85 }}>· {artistActive.hz} Hz</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Saved Patterns Library for Artist */}
      <div
        className="sunken-well"
        style={{
          marginBottom: 18,
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700 }}>{copy.lightshowLibraryTitle}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className="btn-orchid-soft"
              style={{ padding: "7px 12px", fontSize: 12 }}
              onClick={handleCreateNewPattern}
            >
              {copy.lightshowNewBtn}
            </button>
            <button
              type="button"
              className="btn-outline"
              style={{ padding: "7px 12px", fontSize: 12 }}
              onClick={handleDuplicatePattern}
            >
              {copy.lightshowDuplicateBtn}
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {artistPatterns.map((pat) => {
            const isEditing = pat.id === draft.id;
            return (
              <div
                key={pat.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 12px",
                  borderRadius: 14,
                  backgroundColor: "var(--bg-surface)",
                  border: isEditing
                    ? "2px solid var(--brand-orchid-end)"
                    : "1px solid var(--border-hairline)",
                }}
              >
                <button
                  type="button"
                  onClick={() => handleSelectPattern(pat)}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: "var(--text-primary)",
                    textAlign: "left",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700 }}>
                    <span>{pat.name}</span>
                    {pat.isActive ? (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 7px",
                          borderRadius: 9999,
                          backgroundColor: "var(--status-positive)",
                          color: "#111827",
                        }}
                      >
                        {copy.lightshowActiveBadge}
                      </span>
                    ) : null}
                  </div>
                  <div className="tnum" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                    {pat.cols}×{pat.rows} · {pat.hz} Hz · {pat.frames.length}F
                    {pat.gentleGlow ? " · Gentle" : ""}
                  </div>
                </button>

                {!pat.isActive ? (
                  <button
                    type="button"
                    className="btn-orchid-soft"
                    style={{ padding: "5px 10px", fontSize: 11 }}
                    onClick={() => onActivatePattern(pat.id)}
                  >
                    {copy.lightshowSetActiveBtn}
                  </button>
                ) : null}

                {artistPatterns.length > 1 ? (
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ padding: "5px 9px", fontSize: 11 }}
                    onClick={() => handleDeletePattern(pat.id)}
                  >
                    {copy.lightshowDeleteBtn}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Editor Grid: Matrix + Timeline (Left) | Settings & Generators (Right) */}
      <div className="studio-grid">
        {/* LEFT: Matrix Canvas + GPS Inspector + Multi-Frame Timeline */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Matrix Card */}
          <div
            className="navy-card"
            style={{
              padding: 16,
              borderRadius: 20,
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            {/* Stage Front Orientation Banner */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.05em",
                opacity: 0.9,
              }}
            >
              <span>{copy.lightshowStageLeft}</span>
              <span
                style={{
                  padding: "4px 12px",
                  borderRadius: 9999,
                  background: "linear-gradient(135deg, var(--brand-orchid-start), var(--brand-orchid-end))",
                  color: "#FFFFFF",
                }}
              >
                {copy.lightshowStageFront}
              </span>
              <span>{copy.lightshowStageRight}</span>
            </div>

            {/* Interactive Binary Pixel Grid */}
            <div
              data-testid="lightshow-pixel-grid"
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${draft.cols}, minmax(0, 1fr))`,
                gap: showGridLines ? 2 : 0,
                padding: 8,
                borderRadius: 14,
                backgroundColor: "#05070B",
                border: "1px solid rgba(255,255,255,0.16)",
                userSelect: "none",
                touchAction: "none",
              }}
              onPointerLeave={() => {
                isDrawingRef.current = false;
              }}
            >
              {Array.from({ length: draft.rows * draft.cols }, (_, idx) => {
                const row = Math.floor(idx / draft.cols);
                const col = idx % draft.cols;
                let cellOn = Boolean(activeFrameForGrid.cells[idx]);
                let cellOpacity = 1;

                if (isPlaying) {
                  const sample = evaluatePatternAtTime(draft, playbackElapsedMs, row, col);
                  cellOn = sample.isLit;
                  cellOpacity = sample.isLit ? Math.max(0.25, sample.intensity) : 1;
                }

                const isInspected =
                  inspectedSector.row === row && inspectedSector.col === col;

                return (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Sector R${row + 1} C${col + 1} ${cellOn ? "ON" : "OFF"}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleCellPointerDown(row, col);
                    }}
                    onPointerEnter={() => handleCellPointerEnter(row, col)}
                    style={{
                      aspectRatio: "1 / 1",
                      padding: 0,
                      border: isInspected
                        ? "2px solid var(--brand-orchid-end)"
                        : showGridLines
                          ? "1px solid rgba(255,255,255,0.08)"
                          : "0",
                      borderRadius: showGridLines ? 3 : 0,
                      backgroundColor: cellOn ? "#FFFFFF" : "#111622",
                      opacity: cellOpacity,
                      boxShadow: cellOn ? "0 0 6px rgba(255,255,255,0.55)" : "none",
                      cursor: "crosshair",
                    }}
                  />
                );
              })}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 11,
                opacity: 0.8,
              }}
              className="tnum"
            >
              <span>{copy.lightshowBackArena}</span>
              <span>
                {litCount}/{totalSectors} blitz ON · {activeFrameForGrid.label} · {effectiveHz} Hz ({bpm} BPM)
              </span>
            </div>

            {/* Matrix Toolbars */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.85 }}>{copy.lightshowBrushLabel}:</span>
              {(
                [
                  ["toggle", copy.lightshowBrushToggle],
                  ["paint", copy.lightshowBrushPaint],
                  ["erase", copy.lightshowBrushErase],
                ] as const
              ).map(([modeId, label]) => (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => setBrushMode(modeId)}
                  style={{
                    borderRadius: 9999,
                    border: "1px solid rgba(255,255,255,0.22)",
                    padding: "4px 10px",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                    backgroundColor: brushMode === modeId ? "#FFFFFF" : "rgba(255,255,255,0.08)",
                    color: brushMode === modeId ? "#111827" : "#FFFFFF",
                  }}
                >
                  {label}
                </button>
              ))}

              <label
                style={{
                  marginLeft: "auto",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={showGridLines}
                  onChange={(e) => setShowGridLines(e.target.checked)}
                />
                {copy.lightshowGridLinesLabel}
              </label>
            </div>

            {/* Transform + Playback + Fullscreen Dead-Pixel Test CTA */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: "5px 10px", fontSize: 11 }}
                onClick={() =>
                  updateCurrentFrameCells(invertCells(currentFrame.cells, draft.cols, draft.rows))
                }
              >
                {copy.lightshowInvertBtn}
              </button>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: "5px 10px", fontSize: 11 }}
                onClick={() =>
                  updateCurrentFrameCells(
                    mirrorCellsHorizontal(currentFrame.cells, draft.cols, draft.rows),
                  )
                }
              >
                {copy.lightshowMirrorBtn}
              </button>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: "5px 10px", fontSize: 11 }}
                onClick={() =>
                  updateCurrentFrameCells(createEmptyCells(draft.cols, draft.rows, 1))
                }
              >
                {copy.lightshowFillBtn}
              </button>
              <button
                type="button"
                className="btn-outline"
                style={{ padding: "5px 10px", fontSize: 11 }}
                onClick={() =>
                  updateCurrentFrameCells(createEmptyCells(draft.cols, draft.rows, 0))
                }
              >
                {copy.lightshowClearBtn}
              </button>
              {(
                [
                  [-1, 0, "←"],
                  [1, 0, "→"],
                  [0, -1, "↑"],
                  [0, 1, "↓"],
                ] as const
              ).map(([dx, dy, arrow]) => (
                <button
                  key={arrow}
                  type="button"
                  className="btn-outline"
                  style={{ padding: "5px 9px", fontSize: 11 }}
                  onClick={() =>
                    updateCurrentFrameCells(
                      shiftCells(currentFrame.cells, draft.cols, draft.rows, dx, dy, true),
                    )
                  }
                >
                  {arrow}
                </button>
              ))}

              <button
                type="button"
                data-testid="lightshow-play-btn"
                className="btn-orchid-primary"
                style={{ padding: "6px 12px", fontSize: 12, marginLeft: "auto" }}
                onClick={() => setIsPlaying((prev) => !prev)}
              >
                {isPlaying ? copy.lightshowPauseBtn : copy.lightshowPlayBtn}
              </button>

              <button
                type="button"
                data-testid="lightshow-open-deadpixel-btn"
                style={{
                  border: "1px solid rgba(255,255,255,0.35)",
                  backgroundColor: "#FFFFFF",
                  color: "#111827",
                  borderRadius: 12,
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
                onClick={() => {
                  setPingSector(inspectedSector);
                  setDeadPixelOpen(true);
                }}
              >
                {copy.lightshowDeadPixelBtn}
              </button>
            </div>
          </div>

          {/* Live GPS Coordinate Inspector */}
          <div className="sunken-well tnum" style={{ fontSize: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>{copy.lightshowGpsLabel}</div>
            <div>
              <strong>
                R{inspectedGps.row + 1}·C{inspectedGps.col + 1}
              </strong>{" "}
              ({inspectedGps.zoneLabel}) · {inspectedGps.lat.toFixed(5)}°N,{" "}
              {inspectedGps.lng.toFixed(5)}°E · {inspectedGps.distanceFromStageM}m ·{" "}
              {inspectedGps.lateralOffsetM >= 0
                ? `+${inspectedGps.lateralOffsetM}m`
                : `${inspectedGps.lateralOffsetM}m`}{" "}
              ·{" "}
              <strong>
                {getCell(
                  activeFrameForGrid.cells,
                  draft.cols,
                  draft.rows,
                  inspectedGps.row,
                  inspectedGps.col,
                ) === 1
                  ? "BLITZ ON"
                  : "BLITZ OFF"}
              </strong>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
              {copy.lightshowGpsHint}
            </div>
          </div>

          {/* Multi-Frame Timeline */}
          <div className="sunken-well">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                marginBottom: 10,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700 }}>
                {copy.lightshowTimelineTitle} ({draft.frames.length}/{LIGHTSHOW_MAX_FRAMES})
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                <button
                  type="button"
                  className="btn-orchid-soft"
                  style={{ padding: "5px 10px", fontSize: 11 }}
                  disabled={draft.frames.length >= LIGHTSHOW_MAX_FRAMES}
                  onClick={handleAddFrame}
                >
                  {copy.lightshowAddFrameBtn}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  style={{ padding: "5px 10px", fontSize: 11 }}
                  disabled={draft.frames.length >= LIGHTSHOW_MAX_FRAMES}
                  onClick={handleDuplicateFrame}
                >
                  {copy.lightshowDuplicateFrameBtn}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  style={{ padding: "5px 9px", fontSize: 11 }}
                  disabled={activeFrameIndex <= 0}
                  onClick={() => handleMoveFrame(-1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  style={{ padding: "5px 9px", fontSize: 11 }}
                  disabled={activeFrameIndex >= draft.frames.length - 1}
                  onClick={() => handleMoveFrame(1)}
                >
                  →
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  style={{ padding: "5px 10px", fontSize: 11 }}
                  disabled={draft.frames.length <= 1}
                  onClick={handleDeleteFrame}
                >
                  {copy.lightshowDeleteFrameBtn}
                </button>
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {draft.frames.map((frame, idx) => {
                const isSelected = idx === activeFrameIndex;
                const isLivePlayingFrame = isPlaying && activePlaybackSample?.frameIndex === idx;
                return (
                  <button
                    key={frame.id}
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setSelectedFrameIndex(idx);
                    }}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 4,
                      padding: 6,
                      borderRadius: 10,
                      cursor: "pointer",
                      backgroundColor: "var(--bg-surface)",
                      border: isLivePlayingFrame
                        ? "2px solid var(--status-positive)"
                        : isSelected
                          ? "2px solid var(--brand-orchid-end)"
                          : "1px solid var(--border-hairline)",
                    }}
                  >
                    <FrameMiniPreview frame={frame} cols={draft.cols} rows={draft.rows} />
                    <span
                      className="tnum"
                      style={{ fontSize: 11, fontWeight: 700, color: "var(--text-primary)" }}
                    >
                      {idx + 1}. {frame.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT: Settings, Text/Letters Generator, Shape Presets, Save CTA */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="sunken-well" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{copy.lightshowSettingsTitle}</div>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
              {copy.lightshowPatternNameLabel}
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                style={{
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid var(--border-input)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>
              {copy.lightshowGridPresetLabel}
              <select
                value={draft.gridPreset}
                onChange={(e) => handleGridPresetChange(e.target.value as GridPresetId)}
                style={{
                  padding: "8px 10px",
                  borderRadius: 10,
                  border: "1px solid var(--border-input)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--text-primary)",
                }}
              >
                {(Object.values(LIGHTSHOW_GRID_PRESETS) as Array<(typeof LIGHTSHOW_GRID_PRESETS)[GridPresetId]>).map(
                  (preset) => (
                    <option key={preset.id} value={preset.id}>
                      {locale === "ro" ? preset.labelRo : preset.labelEn}
                    </option>
                  ),
                )}
              </select>
            </label>

            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 12,
                  fontWeight: 600,
                  marginBottom: 4,
                }}
                className="tnum"
              >
                <span>{copy.lightshowHzLabel}</span>
                <span>
                  {effectiveHz.toFixed(1)} Hz · {bpm} BPM
                </span>
              </div>
              <input
                type="range"
                min={LIGHTSHOW_MIN_HZ}
                max={draft.gentleGlow ? LIGHTSHOW_GENTLE_MAX_HZ : LIGHTSHOW_MAX_HZ}
                step={0.1}
                value={effectiveHz}
                onChange={(e) => {
                  const nextHz = clampPatternHz(Number(e.target.value), draft.gentleGlow);
                  setDraft((prev) => ({ ...prev, hz: nextHz }));
                }}
                style={{ width: "100%" }}
              />
            </div>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={draft.gentleGlow}
                onChange={(e) => {
                  const gentleGlow = e.target.checked;
                  setDraft((prev) => ({
                    ...prev,
                    gentleGlow,
                    hz: clampPatternHz(prev.hz, gentleGlow),
                  }));
                }}
              />
              {copy.lightshowGentleGlowLabel}
            </label>

            <button
              type="button"
              data-testid="lightshow-save-btn"
              className="btn-orchid-primary"
              onClick={handleSaveDraft}
            >
              {copy.lightshowSaveBtn}
            </button>

            {feedback ? (
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: "8px 10px",
                  borderRadius: 10,
                  backgroundColor: "var(--bg-surface)",
                  border: `1px solid ${feedback.isError ? "var(--accent-coral)" : "var(--status-positive)"}`,
                  color: feedback.isError ? "var(--accent-coral)" : "var(--status-positive)",
                }}
              >
                {feedback.text}
              </div>
            ) : null}
          </div>

          {/* Text / Letters Generator */}
          <div className="sunken-well" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{copy.lightshowTextTitle}</div>
            <input
              type="text"
              data-testid="lightshow-text-input"
              value={textInput}
              placeholder={copy.lightshowTextPlaceholder}
              onChange={(e) => setTextInput(e.target.value)}
              style={{
                padding: "8px 10px",
                borderRadius: 10,
                border: "1px solid var(--border-input)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--text-primary)",
                fontWeight: 700,
                letterSpacing: "0.06em",
              }}
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                type="button"
                data-testid="lightshow-apply-text-btn"
                className="btn-orchid-soft"
                style={{ flex: 1, fontSize: 12 }}
                onClick={handleApplyText}
              >
                {copy.lightshowApplyTextBtn}
              </button>
              <button
                type="button"
                className="btn-outline"
                style={{ flex: 1, fontSize: 12 }}
                onClick={handleApplyMarquee}
              >
                {copy.lightshowMarqueeBtn}
              </button>
            </div>
          </div>

          {/* Spatial Shapes Generator */}
          <div className="sunken-well" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700 }}>{copy.lightshowShapesTitle}</span>
              <div className="pill-control">
                <button
                  type="button"
                  className={`pill-segment-btn ${shapeApplyMode === "frame" ? "active" : ""}`}
                  style={{ fontSize: 11, padding: "4px 8px" }}
                  onClick={() => setShapeApplyMode("frame")}
                >
                  {copy.lightshowShapeTargetFrame}
                </button>
                <button
                  type="button"
                  className={`pill-segment-btn ${shapeApplyMode === "animate" ? "active" : ""}`}
                  style={{ fontSize: 11, padding: "4px 8px" }}
                  onClick={() => setShapeApplyMode("animate")}
                >
                  {copy.lightshowShapeTargetAnim}
                </button>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 8,
              }}
            >
              {SHAPE_OPTIONS.map((shape) => (
                <button
                  key={shape.id}
                  type="button"
                  data-testid={`lightshow-shape-${shape.id}`}
                  className="btn-outline"
                  style={{
                    justifyContent: "flex-start",
                    padding: "8px 10px",
                    fontSize: 12,
                  }}
                  onClick={() => handleApplyShape(shape.id)}
                >
                  <span aria-hidden="true">{shape.icon}</span>
                  <span>{locale === "ro" ? shape.labelRo : shape.labelEn}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* FULLSCREEN DEAD-PIXEL TEST MODAL */}
      {deadPixelOpen ? (
        <div
          data-testid="lightshow-deadpixel-modal"
          role="dialog"
          aria-modal="true"
          aria-label={copy.lightshowDeadPixelTitle}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            backgroundColor: "#000000",
            color: "#FFFFFF",
            display: "flex",
            flexDirection: "column",
            padding: deadPixelHudHidden ? 8 : 16,
            gap: 12,
          }}
        >
          {!deadPixelHudHidden ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "10px 14px",
                borderRadius: 14,
                backgroundColor: "rgba(18, 22, 29, 0.92)",
                border: "1px solid rgba(255,255,255,0.22)",
              }}
            >
              <div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{copy.lightshowDeadPixelTitle}</div>
                <div style={{ fontSize: 11, opacity: 0.78 }}>{copy.lightshowDeadPixelSub}</div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(
                  [
                    ["pattern", copy.lightshowModePattern],
                    ["all_on", copy.lightshowModeAllOn],
                    ["all_off", copy.lightshowModeAllOff],
                    ["checkerboard", copy.lightshowModeChecker],
                    ["scan_h", copy.lightshowModeScanH],
                    ["scan_v", copy.lightshowModeScanV],
                    ["sector_ping", copy.lightshowModeSectorPing],
                  ] as const
                ).map(([modeId, label]) => (
                  <button
                    key={modeId}
                    type="button"
                    onClick={() => setDeadPixelMode(modeId)}
                    style={{
                      borderRadius: 9999,
                      border: "1px solid rgba(255,255,255,0.28)",
                      padding: "5px 11px",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                      backgroundColor: deadPixelMode === modeId ? "#FFFFFF" : "transparent",
                      color: deadPixelMode === modeId ? "#000000" : "#FFFFFF",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Fullscreen Crowd Matrix Canvas */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: "grid",
              gridTemplateColumns: `repeat(${draft.cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${draft.rows}, minmax(0, 1fr))`,
              gap: deadPixelGridLines ? 2 : 0,
              backgroundColor: "#000000",
              borderRadius: 10,
              overflow: "hidden",
              border: deadPixelGridLines ? "1px solid rgba(255,255,255,0.18)" : "0",
            }}
            onClick={() => {
              if (deadPixelHudHidden) setDeadPixelHudHidden(false);
            }}
          >
            {Array.from({ length: draft.rows * draft.cols }, (_, idx) => {
              const row = Math.floor(idx / draft.cols);
              const col = idx % draft.cols;
              const evalResult = evaluateDeadPixelCell(row, col);
              const isPing =
                deadPixelMode === "sector_ping" &&
                pingSector.row === row &&
                pingSector.col === col;

              const cellStyle: CSSProperties = {
                border: isPing
                  ? "2px solid var(--brand-orchid-end)"
                  : deadPixelGridLines
                    ? "1px solid rgba(255,255,255,0.08)"
                    : "0",
                backgroundColor: evalResult.lit ? "#FFFFFF" : "#000000",
                opacity: evalResult.lit ? Math.max(0.25, evalResult.intensity) : 1,
                cursor: deadPixelMode === "sector_ping" ? "pointer" : "default",
                padding: 0,
              };

              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Test sector R${row + 1} C${col + 1}`}
                  style={cellStyle}
                  onClick={(e) => {
                    if (deadPixelMode === "sector_ping") {
                      e.stopPropagation();
                      setPingSector({ row, col });
                    }
                  }}
                />
              );
            })}
          </div>

          {!deadPixelHudHidden ? (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: "10px 14px",
                borderRadius: 14,
                backgroundColor: "rgba(18, 22, 29, 0.92)",
                border: "1px solid rgba(255,255,255,0.22)",
                fontSize: 12,
              }}
              className="tnum"
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <span style={{ fontWeight: 700 }}>{copy.lightshowDropoutLabel}:</span>
                {DROPOUT_OPTIONS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setDeadPixelDropout(pct)}
                    style={{
                      borderRadius: 9999,
                      border: "1px solid rgba(255,255,255,0.25)",
                      padding: "4px 9px",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                      backgroundColor: deadPixelDropout === pct ? "#FFFFFF" : "transparent",
                      color: deadPixelDropout === pct ? "#000000" : "#FFFFFF",
                    }}
                  >
                    {pct}%
                  </button>
                ))}
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={deadPixelGridLines}
                    onChange={(e) => setDeadPixelGridLines(e.target.checked)}
                  />
                  {copy.lightshowGridLinesLabel}
                </label>
                {deadPixelMode === "sector_ping" ? (
                  <span>
                    Ping R{pingGps.row + 1}·C{pingGps.col + 1}: {pingGps.lat.toFixed(5)}°N,{" "}
                    {pingGps.lng.toFixed(5)}°E ({pingGps.distanceFromStageM}m)
                  </span>
                ) : null}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setDeadPixelPlaying((p) => !p)}
                  style={{
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.3)",
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    backgroundColor: "transparent",
                    color: "#FFFFFF",
                  }}
                >
                  {deadPixelPlaying ? copy.lightshowPauseBtn : copy.lightshowPlayBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setDeadPixelHudHidden(true)}
                  style={{
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.3)",
                    padding: "6px 12px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    backgroundColor: "transparent",
                    color: "#FFFFFF",
                  }}
                >
                  {copy.lightshowHideHudBtn}
                </button>
                <button
                  type="button"
                  data-testid="lightshow-close-deadpixel-btn"
                  onClick={() => setDeadPixelOpen(false)}
                  style={{
                    borderRadius: 10,
                    border: 0,
                    padding: "6px 14px",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                    backgroundColor: "#FFFFFF",
                    color: "#000000",
                  }}
                >
                  {copy.lightshowCloseBtn}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setDeadPixelHudHidden(false)}
              style={{
                position: "fixed",
                bottom: 16,
                right: 16,
                borderRadius: 9999,
                border: "1px solid rgba(255,255,255,0.4)",
                backgroundColor: "rgba(0,0,0,0.8)",
                color: "#FFFFFF",
                padding: "6px 12px",
                fontSize: 11,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {copy.lightshowShowHudBtn}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
