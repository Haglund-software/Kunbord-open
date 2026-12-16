import { queryOptions } from "@tanstack/react-query";
import { getAuthConfig } from "@/api/auth";
import { queryKeys } from "./keys";

/**
 * Who may sign up and whether email works. It changes only when the instance gets its Owner or is
 * reconfigured, so the sign-up page fetches it fresh and other pages may use it as it is.
 */
export const authConfigQuery = queryOptions({
	queryKey: queryKeys.authConfig,
	queryFn: getAuthConfig,
	staleTime: 60_000,
	retry: 1,
});
