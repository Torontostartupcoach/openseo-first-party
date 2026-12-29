import { createServerFn } from "@tanstack/react-start";
import {
  hasCloroAccess,
  hasDataforseoAccess,
} from "@/server/lib/provider-access";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import { requireAuthenticatedRead } from "@/serverFunctions/middleware";

export const getSeoApiKeyStatus = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedRead)
  .handler(async () => {
    const configured = await hasDataforseoAccess();
    const cloro = await hasCloroAccess();
    return {
      configured,
      serpConfigured: configured || cloro,
      aiTrackingConfigured:
        configured ||
        (cloro &&
          (await getOptionalEnvValue("AI_VISIBILITY_PROVIDER")) === "cloro"),
    };
  });
