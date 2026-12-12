import { installStudioFetchShim } from "../shims/studio-fetch-shim.ts";
installStudioFetchShim();

import "../../../apps/studio-web/app/globals.css";

import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { DemoJudgeMirror } from "../../../apps/studio-web/src/components/DemoJudgeMirror.tsx";
import { LightshowStudioWorkspace } from "../../../apps/studio-web/src/components/LightshowStudioWorkspace.tsx";
import { OpsConsole } from "../../../apps/studio-web/src/components/OpsConsole.tsx";
import { StudioPreferencesProvider } from "../../../apps/studio-web/src/components/StudioPreferencesContext.tsx";
import { SwipeDeckWorkspace } from "../../../apps/studio-web/src/components/SwipeDeckWorkspace.tsx";
import { buildPreferencesBootstrapScript } from "../../../apps/studio-web/src/lib/preferences.ts";
import { loadOpsConsoleState, type OpsConsoleState } from "../../../apps/studio-web/src/lib/opsStore.ts";
import {
  loadDemoMirrorData,
  loadStudioQueue,
  type StudioQueueSnapshot,
} from "../../../apps/studio-web/src/lib/studioApi.ts";
import { ENABLED_TIERS } from "../../../apps/studio-web/src/lib/types.ts";

// Run upstream pre-paint theme & locale bootstrap script cleanly before React renders.
try {
  new Function(buildPreferencesBootstrapScript())();
} catch {
  // Ignore if storage unavailable
}

type StudioSurface = "lightshow" | "studio" | "demo" | "ops";

function parseSurfaceFromHash(): StudioSurface {
  const clean = window.location.hash.replace(/^#\/?/, "").split("?")[0]?.toLowerCase() ?? "studio";
  if (clean === "lightshow") return "lightshow";
  if (clean === "demo") return "demo";
  if (clean === "ops") return "ops";
  return "studio";
}

function StudioHostApp(): React.ReactElement {
  const [surface, setSurface] = useState<StudioSurface>(() => parseSurfaceFromHash());
  const [studioSnapshot, setStudioSnapshot] = useState<StudioQueueSnapshot | null>(null);
  const [demoData, setDemoData] = useState<Awaited<ReturnType<typeof loadDemoMirrorData>> | null>(null);
  const [opsState, setOpsState] = useState<OpsConsoleState | null>(null);

  useEffect(() => {
    const syncRoute = () => {
      const next = parseSurfaceFromHash();
      setSurface(next);
      try {
        window.parent?.postMessage({ type: "stagebuddy:studio-route", path: `/${next}` }, "*");
      } catch {
        // Ignore cross-frame messaging errors
      }
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { readonly type?: string; readonly surface?: StudioSurface } | null;
      if (data?.type === "stagebuddy:navigate-studio" && data.surface) {
        window.location.hash = `#/${data.surface}`;
        setSurface(data.surface);
      }
    };
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("hashchange", syncRoute);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [queueRes, mirrorData, opsData] = await Promise.all([
        loadStudioQueue({ actorRole: "wbt_ops" }),
        loadDemoMirrorData(),
        loadOpsConsoleState(),
      ]);
      if (!active) return;
      if (queueRes.ok) {
        setStudioSnapshot(queueRes.data);
      } else {
        setStudioSnapshot({
          mode: "sandbox",
          enabledTiers: [...ENABLED_TIERS],
          pendingDeck: [],
          approvedQueue: [],
          recutQueue: [],
          archivedQueue: [],
          excludedDiagnostics: [],
          templates: [],
          historyCount: 0,
          lastAction: null,
        });
      }
      setDemoData(mirrorData);
      setOpsState(opsData);
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!studioSnapshot || !demoData || !opsState) {
    return (
      <div className="studio-shell" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ color: "var(--text-secondary)", fontWeight: 600 }}>Loading StageBuddy Studio…</p>
      </div>
    );
  }

  return (
    <StudioPreferencesProvider>
      {surface === "lightshow" ? (
        <LightshowStudioWorkspace initialState={opsState} initialRole="wbt_ops" roleSwitcherEnabled />
      ) : surface === "demo" ? (
        <DemoJudgeMirror initialData={demoData} />
      ) : surface === "ops" ? (
        <OpsConsole initialState={opsState} initialRole="wbt_ops" roleSwitcherEnabled />
      ) : (
        <SwipeDeckWorkspace initialSnapshot={studioSnapshot} initialRole="wbt_ops" />
      )}
    </StudioPreferencesProvider>
  );
}

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <StudioHostApp />
    </React.StrictMode>,
  );
}
