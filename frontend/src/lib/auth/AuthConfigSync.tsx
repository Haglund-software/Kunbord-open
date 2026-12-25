import { useQuery } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useEffect } from "react";
import { authConfigQuery } from "@/queries/auth";
import { MINUTE_MS } from "@/queries/shared";
import { authConfigAtom } from "@/utils/jotai/AuthConfig";

/** How often an open tab asks again. Paused while the tab is hidden. */
export const AUTH_CONFIG_REFETCH_MS = 10 * MINUTE_MS;

/**
 * Loads the auth config for the whole app and keeps `authConfigAtom` in step with it. Mount once, inside the query
 * client and Jotai providers.
 */
export function AuthConfigSync() {
	// The interval is set here and not in authConfigQuery, or every page using the query would run its own timer.
	const { data } = useQuery({
		...authConfigQuery,
		refetchInterval: AUTH_CONFIG_REFETCH_MS,
	});
	const setAuthConfig = useSetAtom(authConfigAtom);

	useEffect(() => {
		// Signing out clears the query cache. The config is the instance's, so the last known one stays.
		if (data) setAuthConfig(data);
	}, [data, setAuthConfig]);

	return null;
}
