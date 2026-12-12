import { headers } from "next/headers";
import { LightshowStudioWorkspace } from "../../src/components/LightshowStudioWorkspace.tsx";
import { extractOpsToken, resolveTrustedOpsRole } from "../../src/lib/opsAuth.ts";
import { canAccessOps, createInitialOpsState, loadOpsConsoleState } from "../../src/lib/opsStore.ts";
import { resolveRuntimeEnvConfig } from "../../src/lib/studioApi.ts";
import type { AppRole } from "../../src/lib/types.ts";

export const dynamic = "force-dynamic";

export default async function LightshowStudioPage({
  searchParams,
}: {
  readonly searchParams?: Promise<{ readonly role?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const envConfig = resolveRuntimeEnvConfig();
  const requestHeaders = await headers();

  const initialRole: AppRole = resolveTrustedOpsRole({
    requestedRole: params.role,
    presentedToken: extractOpsToken(requestHeaders),
    fallbackRole: envConfig.mode === "sandbox" ? "wbt_ops" : "attendee",
  });

  const initialState =
    envConfig.mode === "live" && !canAccessOps(initialRole)
      ? createInitialOpsState("live")
      : await loadOpsConsoleState();

  return (
    <LightshowStudioWorkspace
      initialState={initialState}
      initialRole={initialRole}
      roleSwitcherEnabled={envConfig.mode === "sandbox"}
    />
  );
}
