"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  loadLightshowPatternsFromStorage,
  saveLightshowPatternsToStorage,
  type ArtistLightshowPattern,
} from "../lib/lightshowPatterns.ts";
import {
  canAccessOps,
  createInitialOpsState,
  deleteLightshowPattern,
  getOpsCopy,
  saveLightshowPattern,
  setActiveLightshowPattern,
  type OpsConsoleState,
} from "../lib/opsStore.ts";
import type { AppRole } from "../lib/types.ts";
import { OpsLightshowPanel } from "./OpsLightshowPanel.tsx";
import { StudioChrome } from "./StudioChrome.tsx";
import { useStudioPreferences } from "./StudioPreferencesContext.tsx";

export interface LightshowStudioWorkspaceProps {
  readonly initialState: OpsConsoleState;
  readonly initialRole: AppRole;
  /** Demo role switcher is only enabled in sandbox mode. */
  readonly roleSwitcherEnabled?: boolean;
}

export function LightshowStudioWorkspace({
  initialState,
  initialRole,
  roleSwitcherEnabled = true,
}: LightshowStudioWorkspaceProps) {
  const [opsState, setOpsState] = useState<OpsConsoleState>(initialState);
  const [actorRole, setActorRole] = useState<AppRole>(initialRole);
  const { locale, setLocale, themeMode, setThemeMode } = useStudioPreferences();

  const copy = getOpsCopy(locale);
  const isAuthorized = canAccessOps(actorRole);

  useEffect(() => {
    const stored = loadLightshowPatternsFromStorage();
    setOpsState((prev) => ({ ...prev, lightshowPatterns: stored }));
  }, []);

  const handleResetSandbox = () => {
    const fresh = createInitialOpsState(opsState.mode);
    setOpsState((prev) => ({
      ...prev,
      lightshowPatterns: fresh.lightshowPatterns,
    }));
    saveLightshowPatternsToStorage(fresh.lightshowPatterns);
  };

  const handleSaveLightshowPattern = (pattern: ArtistLightshowPattern) => {
    const result = saveLightshowPattern(opsState, { actorRole, pattern });
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
    setOpsState(result.state);
    saveLightshowPatternsToStorage(result.state.lightshowPatterns);
    return { ok: true };
  };

  const handleActivateLightshowPattern = (patternId: string) => {
    const result = setActiveLightshowPattern(opsState, { actorRole, patternId });
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
    setOpsState(result.state);
    saveLightshowPatternsToStorage(result.state.lightshowPatterns);
    return { ok: true };
  };

  const handleDeleteLightshowPattern = (patternId: string) => {
    const result = deleteLightshowPattern(opsState, { actorRole, patternId });
    if (!result.ok) {
      return {
        ok: false,
        message:
          result.errorCode === "LAST_PATTERN_FOR_ARTIST"
            ? copy.lightshowErrorLastPattern
            : result.message,
      };
    }
    setOpsState(result.state);
    saveLightshowPatternsToStorage(result.state.lightshowPatterns);
    return { ok: true };
  };

  return (
    <StudioChrome
      activeRoute="lightshow"
      locale={locale}
      onLocaleChange={setLocale}
      themeMode={themeMode}
      onThemeModeChange={setThemeMode}
      mode={opsState.mode}
    >
      {/* Role Switcher & Reset Bar */}
      <section
        className="editorial-card"
        style={{
          marginBottom: 18,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-secondary)" }}>
            {copy.roleLabel}:
          </span>
          <div className="pill-control" role="group" aria-label={copy.roleLabel}>
            {(
              [
                ["wbt_ops", copy.roleWbtOps],
                ["admin", copy.roleAdmin],
                ["artist_manager", copy.roleArtistManager],
                ["attendee", copy.roleAttendee],
              ] as const
            ).map(([roleVal, roleLabel]) => (
              <button
                key={roleVal}
                type="button"
                className={`pill-segment-btn ${actorRole === roleVal ? "active" : ""}`}
                aria-pressed={actorRole === roleVal}
                disabled={!roleSwitcherEnabled && actorRole !== roleVal}
                onClick={() => {
                  if (roleSwitcherEnabled) setActorRole(roleVal);
                }}
              >
                {roleLabel}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="btn-outline" onClick={handleResetSandbox}>
          {copy.resetSandboxBtn}
        </button>
      </section>

      {!isAuthorized ? (
        <section className="plum-hero-card" data-testid="lightshow-role-gate">
          <span className="coral-pill" style={{ marginBottom: 10 }}>
            {copy.roleGateEyebrow}
          </span>
          <h2
            style={{
              margin: "0 0 8px",
              fontFamily: "var(--font-display)",
              fontSize: 26,
              lineHeight: 1.33,
              color: "#FFFFFF",
            }}
          >
            {copy.roleGateTitle}
          </h2>
          <p style={{ margin: "0 0 18px", maxWidth: 680, opacity: 0.92 }}>
            {copy.roleGateBody}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <button
              type="button"
              className="btn-orchid-primary"
              onClick={() => setActorRole("wbt_ops")}
            >
              {copy.roleGateCtaSwitch}
            </button>
            <Link
              href="/demo"
              className="btn-outline"
              style={{ backgroundColor: "#FFFFFF", color: "#111827" }}
            >
              {copy.roleGateCtaDemo}
            </Link>
          </div>
        </section>
      ) : (
        <OpsLightshowPanel
          patterns={opsState.lightshowPatterns}
          actorRole={actorRole}
          locale={locale}
          copy={copy}
          onSavePattern={handleSaveLightshowPattern}
          onActivatePattern={handleActivateLightshowPattern}
          onDeletePattern={handleDeleteLightshowPattern}
        />
      )}
    </StudioChrome>
  );
}
