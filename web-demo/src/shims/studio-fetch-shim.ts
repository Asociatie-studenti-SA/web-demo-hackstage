import {
  invokeRecutVibe,
  loadDemoMirrorData,
  loadStudioQueue,
  resetSandboxState,
  submitSandboxRequeueRecut,
  submitSandboxUndo,
  submitStudioSwipe,
} from "../../../apps/studio-web/src/lib/studioApi.ts";
import {
  auditEscrowEntry,
  clearHaltedStall,
  confirmStallHalt,
  createInitialOpsState,
  deleteLightshowPattern,
  loadOpsConsoleState,
  saveLightshowPattern,
  setActiveLightshowPattern,
  setOpsSandboxStore,
  getOpsSandboxStore,
} from "../../../apps/studio-web/src/lib/opsStore.ts";
import type { ArtistLightshowPattern } from "../../../apps/studio-web/src/lib/lightshowPatterns.ts";
import { SWIPE_DIRECTIONS, type SwipeDirection } from "../../../apps/studio-web/src/lib/types.ts";

let installed = false;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function getHeader(headers: HeadersInit | undefined, name: string): string | null {
  if (!headers) return null;
  if (headers instanceof Headers) return headers.get(name);
  if (Array.isArray(headers)) {
    const found = headers.find(([k]) => k.toLowerCase() === name.toLowerCase());
    return found ? found[1] : null;
  }
  const entry = Object.entries(headers).find(([k]) => k.toLowerCase() === name.toLowerCase());
  return entry ? entry[1] : null;
}

export function installStudioFetchShim(): void {
  if (installed || typeof window === "undefined") {
    return;
  }
  installed = true;
  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl, window.location.href);
    const pathname = url.pathname;
    const method = (init?.method ?? "GET").toUpperCase();

    if (pathname.endsWith("/api/health")) {
      return jsonResponse({ ok: true, mode: "sandbox" }, 200);
    }

    if (pathname.endsWith("/api/demo/feed")) {
      const payload = await loadDemoMirrorData();
      return jsonResponse(payload, 200);
    }

    if (pathname.endsWith("/api/studio/queue") && method === "GET") {
      const headerRole = getHeader(init?.headers, "x-stagebuddy-role");
      const actorRole = headerRole?.trim() || url.searchParams.get("role") || "attendee";
      const result = await loadStudioQueue({ actorRole });
      if (!result.ok) {
        return jsonResponse({ error: result.errorCode, message: result.message }, result.status);
      }
      return jsonResponse(result.data, 200);
    }

    if (pathname.endsWith("/api/studio/swipe") && method === "POST") {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "INVALID_JSON", message: "Request body must be valid JSON." }, 400);
      }

      const headerRole = getHeader(init?.headers, "x-stagebuddy-role");
      const actorRole = headerRole?.trim() || (typeof body.actorRole === "string" ? body.actorRole : "attendee");
      const action = typeof body.action === "string" ? body.action : "swipe";

      if (action === "undo") {
        const undo = submitSandboxUndo(actorRole);
        return undo.ok
          ? jsonResponse(undo, 200)
          : jsonResponse({ error: undo.errorCode }, undo.status);
      }

      if (action === "reset") {
        if (actorRole !== "wbt_ops" && actorRole !== "artist_manager" && actorRole !== "admin") {
          return jsonResponse({ error: "FORBIDDEN_ROLE" }, 403);
        }
        return jsonResponse({ ok: true, snapshot: resetSandboxState() }, 200);
      }

      if (action === "requeue") {
        const clipId = typeof body.clipId === "string" ? body.clipId : "";
        if (!clipId) {
          return jsonResponse({ error: "INVALID_CLIP_ID", message: "clipId is required." }, 400);
        }
        const requeued = submitSandboxRequeueRecut(clipId, actorRole);
        return requeued.ok
          ? jsonResponse(requeued, 200)
          : jsonResponse({ error: "REQUEUE_FAILED" }, requeued.status);
      }

      const clipId = typeof body.clipId === "string" ? body.clipId : "";
      const direction = typeof body.direction === "string" ? body.direction : "";
      if (!clipId) {
        return jsonResponse({ error: "INVALID_CLIP_ID", message: "clipId is required." }, 400);
      }
      if (!(SWIPE_DIRECTIONS as readonly string[]).includes(direction)) {
        return jsonResponse({ error: "INVALID_DIRECTION" }, 400);
      }

      const result = await submitStudioSwipe({
        clipId,
        direction: direction as SwipeDirection,
        actorRole,
        targetTrendId: typeof body.targetTrendId === "string" ? body.targetTrendId : undefined,
      });
      if (!result.ok) {
        return jsonResponse(
          {
            error: result.errorCode,
            message: result.message,
            reasons: "reasons" in result ? result.reasons : undefined,
          },
          result.status,
        );
      }
      return jsonResponse(result, 200);
    }

    if ((pathname.endsWith("/api/v1/recut-vibe") || pathname.endsWith("/v1/recut-vibe")) && method === "POST") {
      const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
        readonly raw_storage_path?: string;
        readonly target_trend_id?: string;
        readonly campaign_id?: string | null;
      };
      if (!body.raw_storage_path || !body.target_trend_id) {
        return jsonResponse({ error: "INVALID_RECUT_REQUEST" }, 400);
      }
      const { result } = await invokeRecutVibe({
        raw_storage_path: body.raw_storage_path,
        target_trend_id: body.target_trend_id,
        campaign_id: body.campaign_id ?? null,
      });
      return jsonResponse(result, 200);
    }

    if (pathname.endsWith("/api/ops")) {
      if (method === "GET") {
        const state = await loadOpsConsoleState();
        return jsonResponse({ state }, 200);
      }
      if (method === "POST") {
        const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as Record<string, unknown>;
        const actorRole = (typeof body.actorRole === "string" ? body.actorRole : "wbt_ops") as
          | "wbt_ops"
          | "admin"
          | "attendee"
          | "artist_manager";
        const current = getOpsSandboxStore();
        if (body.action === "reset") {
          const fresh = createInitialOpsState("sandbox");
          setOpsSandboxStore(fresh);
          return jsonResponse({ ok: true, state: fresh }, 200);
        }
        if (body.action === "confirm_halt") {
          const res = confirmStallHalt(current, {
            stallId: String(body.stallId ?? ""),
            actorRole,
          });
          if (!res.ok) return jsonResponse({ error: res.errorCode, message: res.message }, res.status);
          setOpsSandboxStore(res.state);
          return jsonResponse(res, 200);
        }
        if (body.action === "clear_stall") {
          const res = clearHaltedStall(current, {
            stallId: String(body.stallId ?? ""),
            actorRole,
            tempCelsius: Number(body.tempCelsius ?? 3.2),
            photoUrl: String(body.photoUrl ?? "probe.jpg"),
          });
          if (!res.ok) return jsonResponse({ error: res.errorCode, message: res.message }, res.status);
          setOpsSandboxStore(res.state);
          return jsonResponse(res, 200);
        }
        if (body.action === "audit_escrow") {
          const res = auditEscrowEntry(current, {
            entryId: String(body.entryId ?? ""),
            actorRole,
            decision: String(body.decision ?? "ELIBERAT") as "T24_OK" | "T48_OK" | "T72_VERIFIED" | "ELIBERAT" | "BLOCKED_COMPETITOR" | "DISPUTED_TAG_REMOVED",
          });
          if (!res.ok) return jsonResponse({ error: res.errorCode, message: res.message }, res.status);
          setOpsSandboxStore(res.state);
          return jsonResponse(res, 200);
        }
        if (body.action === "save_lightshow_pattern") {
          if (!body.pattern || typeof body.pattern !== "object") {
            return jsonResponse({ error: "INVALID_PATTERN", message: "pattern payload is required." }, 400);
          }
          const res = saveLightshowPattern(current, {
            actorRole,
            pattern: body.pattern as ArtistLightshowPattern,
          });
          if (!res.ok) return jsonResponse({ error: res.errorCode, message: res.message }, res.status);
          setOpsSandboxStore(res.state);
          return jsonResponse(res, 200);
        }
        if (body.action === "activate_lightshow_pattern") {
          const res = setActiveLightshowPattern(current, {
            actorRole,
            patternId: String(body.patternId ?? ""),
          });
          if (!res.ok) return jsonResponse({ error: res.errorCode, message: res.message }, res.status);
          setOpsSandboxStore(res.state);
          return jsonResponse(res, 200);
        }
        if (body.action === "delete_lightshow_pattern") {
          const res = deleteLightshowPattern(current, {
            actorRole,
            patternId: String(body.patternId ?? ""),
          });
          if (!res.ok) return jsonResponse({ error: res.errorCode, message: res.message }, res.status);
          setOpsSandboxStore(res.state);
          return jsonResponse(res, 200);
        }
      }
    }

    return nativeFetch(input, init);
  };
}
