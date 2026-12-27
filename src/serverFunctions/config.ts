import { createServerFn } from "@tanstack/react-start";
import {
  hasCloroAccess,
  hasDataforseoAccess,
} from "@/server/lib/provider-access";
import { requireAuthenticatedRead } from "@/serverFunctions/middleware";

export const getSeoApiKeyStatus = createServerFn({ method: "GET" })
  .middleware(requireAuthenticatedRead)
  .handler(async () => {
    const configured = await hasDataforseoAccess();
    return {
      configured,
      serpConfigured: configured || (await hasCloroAccess()),
    };
  });
