import { queryOptions } from "@tanstack/react-query";
import { getAuthConfig } from "@/api/auth";
import { queryKeys } from "./keys";
import { MINUTE_MS } from "./shared";

/**
 * Who may sign up and whether email works. It changes only when the instance gets its Owner or is
 * reconfigured. `AuthConfigSync` loads it for the whole app: read `authConfigAtom` or `emailEnabledAtom`, and use
 * this query only where its loading and error states matter, or where it must be fresh (the sign-up page).
 */
export const authConfigQuery = queryOptions({
	queryKey: queryKeys.authConfig,
	queryFn: getAuthConfig,
	staleTime: 2 * MINUTE_MS,
	retry: 1,
});
