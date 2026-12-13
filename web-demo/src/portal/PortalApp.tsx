import React, { useEffect, useRef, useState } from "react";

declare const __DEMO_BUILD_ID__: string;
const BUILD_ID = typeof __DEMO_BUILD_ID__ === "string" ? __DEMO_BUILD_ID__ : "live";

type PortalSurface = "mobile" | "lightshow" | "studio" | "demo" | "ops";
type DevicePreset = "iphone" | "android";

const SURFACE_OPTIONS: ReadonlyArray<{
  readonly id: PortalSurface;
  readonly label: string;
  readonly badge: string;
}> = [
  { id: "mobile", label: "Mobile App", badge: "6 Tabs · 4 Modals" },
  { id: "lightshow", label: "Light Show Studio", badge: "/lightshow" },
  { id: "studio", label: "WBT Studio", badge: "/studio" },
  { id: "demo", label: "Judge Mirror", badge: "/demo" },
  { id: "ops", label: "Ops Console", badge: "/ops" },
];

const MOBILE_SHORTCUTS: ReadonlyArray<{
  readonly label: string;
  readonly href: string;
  readonly kind: "tab" | "modal" | "kds";
}> = [
  { label: "Acasă", href: "/", kind: "tab" },
  { label: "Hartă", href: "/map", kind: "tab" },
  { label: "Pe scenă", href: "/stage", kind: "tab" },
  { label: "Clasament", href: "/ranks", kind: "tab" },
  { label: "Mâncare", href: "/food", kind: "tab" },
  { label: "Colaborări", href: "/partners", kind: "tab" },
  { label: "Setări", href: "/settings", kind: "modal" },
  { label: "Notificări", href: "/notifications", kind: "modal" },
  { label: "Prieteni", href: "/friends", kind: "modal" },
  { label: "Vendor KDS", href: "/vendor-scan", kind: "kds" },
];

function readInitialSurface(): PortalSurface {
  const hash = window.location.hash.replace(/^#\/?/, "").toLowerCase();
  if (hash === "lightshow" || hash === "studio" || hash === "demo" || hash === "ops" || hash === "mobile") {
    return hash;
  }
  return "mobile";
}

export function PortalApp(): React.ReactElement {
  const [surface, setSurface] = useState<PortalSurface>(() => readInitialSurface());
  const [device, setDevice] = useState<DevicePreset>("iphone");
  const [mobileRoute, setMobileRoute] = useState<string>("/");
  // Mirrors the mobile host: visitor by default, a picked role lasts for this tab session.
  const [kdsRoleActive, setKdsRoleActive] = useState(() => {
    try {
      return window.sessionStorage.getItem("stagebuddy_demo_role") === "wbt_ops";
    } catch {
      return false;
    }
  });
  const [fitScaleEnabled, setFitScaleEnabled] = useState(true);
  const [viewportDims, setViewportDims] = useState(() =>
    typeof window !== "undefined"
      ? { width: window.innerWidth, height: window.innerHeight }
      : { width: 1280, height: 900 },
  );
  const isCompactViewport = viewportDims.width <= 640;
  // Phone layout: one slim bar + a menu panel, app fills the rest of the screen.
  const [menuOpen, setMenuOpen] = useState(false);

  const mobileFrameRef = useRef<HTMLIFrameElement>(null);
  const studioFrameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const onResize = () =>
      setViewportDims({ width: window.innerWidth, height: window.innerHeight });
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        readonly type?: string;
        readonly pathname?: string;
        readonly path?: string;
      } | null;
      if (data?.type === "stagebuddy:mobile-route" && typeof data.pathname === "string") {
        setMobileRoute(data.pathname);
      }
      if (data?.type === "stagebuddy:studio-route" && typeof data.path === "string") {
        const clean = data.path.replace(/^\/+/, "");
        if (clean === "lightshow" || clean === "studio" || clean === "demo" || clean === "ops") {
          setSurface(clean);
          window.history.replaceState(null, "", `#${clean}`);
        }
      }
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  const selectSurface = (next: PortalSurface) => {
    setMenuOpen(false);
    setSurface(next);
    window.history.replaceState(null, "", `#${next}`);
    if (next !== "mobile" && studioFrameRef.current?.contentWindow) {
      studioFrameRef.current.contentWindow.postMessage(
        { type: "stagebuddy:navigate-studio", surface: next },
        "*",
      );
    }
  };

  const navigateMobile = (shortcut: (typeof MOBILE_SHORTCUTS)[number]) => {
    setMenuOpen(false);
    if (shortcut.kind === "kds") {
      setKdsRoleActive(true);
      mobileFrameRef.current?.contentWindow?.postMessage(
        { type: "stagebuddy:set-demo-role", role: "wbt_ops" },
        "*",
      );
      return;
    }
    mobileFrameRef.current?.contentWindow?.postMessage(
      { type: "stagebuddy:navigate-mobile", href: shortcut.href },
      "*",
    );
  };

  const toggleKdsDemoRole = () => {
    const next = !kdsRoleActive;
    setKdsRoleActive(next);
    mobileFrameRef.current?.contentWindow?.postMessage(
      { type: "stagebuddy:set-demo-role", role: next ? "wbt_ops" : "attendee", preserveRoute: true },
      "*",
    );
  };

  const frameDims = device === "iphone" ? { width: 390, height: 844 } : { width: 360, height: 800 };
  const phoneZoom = fitScaleEnabled
    ? Math.min(1, Math.max(0.7, (viewportDims.height - 148) / (frameDims.height + 24)))
    : 1;

  return (
    <div className="portal-root">
      <style>{`
        *, *::before, *::after { box-sizing: border-box; }
        html, body, #root {
          margin: 0;
          padding: 0;
          height: 100%;
          width: 100%;
          background: #F4F3F8;
          color: #111827;
          font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .portal-root {
          display: flex;
          flex-direction: column;
          height: 100%;
          width: 100%;
          overflow: hidden;
        }
        .portal-bar {
          background: #252A4A;
          color: #FFFFFF;
          border-bottom: 1px solid rgba(255, 255, 255, 0.12);
          padding: 10px 16px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          z-index: 20;
        }
        .portal-brand {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .portal-mark {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          background: linear-gradient(135deg, #9428AA, #A82291);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 800;
          font-size: 13px;
          color: #FFFFFF;
          flex-shrink: 0;
        }
        .portal-title {
          font-weight: 700;
          font-size: 14px;
          line-height: 1.25;
        }
        .portal-sub {
          font-size: 11px;
          color: rgba(255, 255, 255, 0.72);
        }
        .portal-tabs {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .portal-tab {
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(255, 255, 255, 0.08);
          color: #FFFFFF;
          border-radius: 9999px;
          padding: 6px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          text-decoration: none;
        }
        .portal-tab.active {
          border-color: transparent;
          background: linear-gradient(135deg, #9428AA, #A82291);
        }
        .portal-tab-badge {
          font-size: 10px;
          opacity: 0.8;
          font-weight: 500;
        }
        .portal-links {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .portal-link {
          color: rgba(255, 255, 255, 0.88);
          font-size: 11px;
          font-weight: 600;
          text-decoration: none;
          padding: 5px 9px;
          border-radius: 9999px;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.12);
        }
        .portal-link:hover {
          background: rgba(255, 255, 255, 0.16);
        }
        .portal-stage {
          flex: 1;
          min-height: 0;
          position: relative;
          display: flex;
          flex-direction: column;
          background: radial-gradient(circle at 18% 12%, rgba(148, 40, 170, 0.12), transparent 45%), #F4F3F8;
        }
        .mobile-workspace {
          flex: 1;
          min-height: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 10px 12px 14px;
          gap: 10px;
          overflow: auto;
        }
        .mobile-toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 6px;
          max-width: 960px;
        }
        .chip-btn {
          border: 1px solid #E6E7EE;
          background: #FFFFFF;
          color: #252A4A;
          border-radius: 9999px;
          padding: 5px 10px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
        }
        .chip-btn.active {
          background: #4A2552;
          border-color: #4A2552;
          color: #FFFFFF;
        }
        .phone-shell {
          background: #141726;
          border-radius: 42px;
          padding: 12px;
          box-shadow: 0 24px 60px rgba(37, 42, 74, 0.28), 0 0 0 1px rgba(255, 255, 255, 0.14);
          display: flex;
          flex-direction: column;
          align-items: center;
          flex-shrink: 0;
        }
        .phone-screen {
          border-radius: 32px;
          overflow: hidden;
          background: #FFFFFF;
          border: 0;
          display: block;
        }
        .portal-menu-btn {
          display: none;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: rgba(255, 255, 255, 0.08);
          color: #FFFFFF;
          border-radius: 10px;
          width: 38px;
          height: 38px;
          font-size: 18px;
          line-height: 1;
          cursor: pointer;
        }
        .portal-menu-title {
          width: 100%;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.06em;
          text-transform: uppercase;
          color: rgba(255, 255, 255, 0.6);
          margin-top: 4px;
        }
        @media (max-width: 640px) {
          html, body, #root { height: 100dvh; }
          .portal-root { height: 100dvh; }
          .portal-bar {
            position: relative;
            flex-wrap: nowrap;
            padding: 8px 12px;
            padding-top: max(8px, env(safe-area-inset-top));
          }
          .portal-mark { width: 30px; height: 30px; font-size: 12px; }
          .portal-sub { display: none; }
          .portal-title { font-size: 13px; }
          .portal-menu-btn { display: inline-flex; align-items: center; justify-content: center; }
          .portal-menu {
            display: none;
            position: absolute;
            top: 100%;
            left: 0;
            right: 0;
            max-height: calc(100dvh - 60px);
            overflow-y: auto;
            background: #252A4A;
            padding: 6px 12px 14px;
            flex-direction: column;
            gap: 8px;
            box-shadow: 0 18px 40px rgba(17, 24, 39, 0.45);
          }
          .portal-menu.open { display: flex; }
          .portal-menu .portal-tab { padding: 8px 12px; font-size: 13px; }
          .portal-menu .chip-btn {
            background: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.14);
            color: #FFFFFF;
            padding: 7px 12px;
            font-size: 12px;
          }
          .portal-menu .chip-btn.active {
            background: linear-gradient(135deg, #9428AA, #A82291);
            border-color: transparent;
          }
          .mobile-workspace { padding: 0; gap: 0; overflow: hidden; }
          .mobile-toolbar.desktop-only { display: none; }
        }
        @media (min-width: 641px) {
          .portal-menu { display: contents; }
          .portal-menu-title, .portal-menu .mobile-only { display: none; }
        }
        .studio-frame {
          width: 100%;
          height: 100%;
          border: 0;
          display: block;
          background: #FFFFFF;
        }
      `}</style>

      <header className="portal-bar">
        <div className="portal-brand">
          <div className="portal-mark">SB</div>
          <div>
            <div className="portal-title">StageBuddy · Self-Hosted Web Demo</div>
            <div className="portal-sub">StageBuddy Web Demo · 100% Client Sandbox</div>
          </div>
        </div>

        <button
          type="button"
          className="portal-menu-btn"
          aria-label="Meniu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          {menuOpen ? "✕" : "☰"}
        </button>

        <div className={`portal-menu ${menuOpen ? "open" : ""}`}>
        <div className="portal-menu-title">Secțiuni</div>
        <nav className="portal-tabs" aria-label="Demo surfaces">
          {SURFACE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`portal-tab ${surface === opt.id ? "active" : ""}`}
              onClick={() => selectSurface(opt.id)}
            >
              <span>{opt.label}</span>
              <span className="portal-tab-badge">{opt.badge}</span>
            </button>
          ))}
        </nav>

        <div className="portal-menu-title">Documente</div>
        <div className="portal-links">
          <a className="portal-link" href="./fixes-to-port-to-hackstage.txt" target="_blank" rel="noreferrer">
            Fixes List (.txt)
          </a>
          <a className="portal-link" href="./bugs-and-incompatibilities.txt" target="_blank" rel="noreferrer">
            Bugs Report (.txt)
          </a>
          <a className="portal-link" href="./port-evaluation-8-of-10.txt" target="_blank" rel="noreferrer">
            8/10 Judge (.txt)
          </a>
          <a
            className="portal-link"
            href="https://github.com/Asociatie-studenti-SA/HackStage"
            target="_blank"
            rel="noreferrer"
          >
            Upstream Repo
          </a>
        </div>

        {isCompactViewport && surface === "mobile" ? (
          <>
            <div className="portal-menu-title">Ecrane aplicație</div>
            <div className="portal-links mobile-only">
              {MOBILE_SHORTCUTS.map((sc) => (
                <button
                  key={sc.href}
                  type="button"
                  className={`chip-btn ${mobileRoute === sc.href ? "active" : ""}`}
                  onClick={() => navigateMobile(sc)}
                >
                  {sc.label}
                </button>
              ))}
              <button
                type="button"
                className={`chip-btn ${kdsRoleActive ? "active" : ""}`}
                onClick={toggleKdsDemoRole}
              >
                Role: {kdsRoleActive ? "wbt_ops" : "attendee"}
              </button>
            </div>
          </>
        ) : null}
        </div>
      </header>

      <main className="portal-stage">
        <div
          className="mobile-workspace"
          style={{ display: surface === "mobile" ? "flex" : "none" }}
        >
          <div className="mobile-toolbar desktop-only">
            {MOBILE_SHORTCUTS.map((sc) => {
              const isCurrent = mobileRoute === sc.href;
              return (
                <button
                  key={sc.href}
                  type="button"
                  className={`chip-btn ${isCurrent ? "active" : ""}`}
                  onClick={() => navigateMobile(sc)}
                >
                  {sc.label}
                </button>
              );
            })}
            <button
              type="button"
              className={`chip-btn ${device === "iphone" ? "active" : ""}`}
              onClick={() => setDevice("iphone")}
            >
              390×844
            </button>
            <button
              type="button"
              className={`chip-btn ${device === "android" ? "active" : ""}`}
              onClick={() => setDevice("android")}
            >
              360×800
            </button>
            <button
              type="button"
              className={`chip-btn ${fitScaleEnabled ? "active" : ""}`}
              onClick={() => setFitScaleEnabled((v) => !v)}
            >
              {fitScaleEnabled ? "Fit Screen" : "1:1 Scale"}
            </button>
            <button
              type="button"
              className={`chip-btn ${kdsRoleActive ? "active" : ""}`}
              onClick={toggleKdsDemoRole}
              title="Vendor KDS requires wbt_ops/admin role in unmodified upstream vendor-scan.tsx"
            >
              Role: {kdsRoleActive ? "wbt_ops" : "attendee"}
            </button>
            <a className="chip-btn" href={`./mobile.html?v=${BUILD_ID}`} target="_blank" rel="noreferrer">
              Fullscreen Mobile ↗
            </a>
          </div>

          {isCompactViewport ? (
            <iframe
              ref={mobileFrameRef}
              title="StageBuddy Mobile Preview"
              src={`./mobile.html?v=${BUILD_ID}`}
              style={{ width: "100%", flex: 1, minHeight: 0, border: 0, display: "block" }}
            />
          ) : (
            <div className="phone-shell" style={{ zoom: phoneZoom } as React.CSSProperties}>
              <iframe
                ref={mobileFrameRef}
                title="StageBuddy Mobile Preview"
                src={`./mobile.html?v=${BUILD_ID}`}
                className="phone-screen"
                style={{ width: frameDims.width, height: frameDims.height }}
              />
            </div>
          )}
        </div>

        <iframe
          ref={studioFrameRef}
          title="StageBuddy Studio Web"
          src={`./studio.html?v=${BUILD_ID}#/${surface === "mobile" ? "studio" : surface}`}
          className="studio-frame"
          style={{ display: surface === "mobile" ? "none" : "block" }}
        />
      </main>
    </div>
  );
}
