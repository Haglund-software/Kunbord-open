import type { QueryClient } from "@tanstack/react-query";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import type { Session } from "@/api/auth";
import { getSession, logout, SIGNED_OUT } from "@/api/auth";
import { toaster } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { queryKeys } from "@/queries/keys";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * The browser's sign-in state, from `GET api/auth/session`. Only the browser holds the session cookie, so it is
 * never fetched on the server: there, and on the first client render, the session is not known yet.
 */
export const sessionQuery = queryOptions({
	queryKey: queryKeys.session,
	queryFn: getSession,
	enabled: () => typeof window !== "undefined",
	// Checked again when the tab regains focus after this, so signing out in another tab shows here too.
	staleTime: 30_000,
	// Route guards wait for it, so an API that is down is reported soon rather than after several tries.
	retry: 1,
});

/** Shows the browser as signed out at once: after signing out, or when the API answers 401. */
export function markSignedOut(queryClient: QueryClient) {
	queryClient.setQueryData(sessionQuery.queryKey, SIGNED_OUT);
}

/** The session as it is now, fetched unless known; for route guards. Counts as signed out when the API is down. */
export async function ensureSession(queryClient: QueryClient) {
	try {
		return await queryClient.ensureQueryData(sessionQuery);
	} catch {
		return SIGNED_OUT;
	}
}

export type AuthState =
	| {
			isLoaded: false;
			isSignedIn: undefined;
			userId: undefined;
			session: undefined;
	  }
	| {
			isLoaded: true;
			isSignedIn: false;
			userId: null;
			session: Session;
	  }
	| {
			isLoaded: true;
			isSignedIn: true;
			/** The Kunbord id, the same the API uses for members, owners and assignees. */
			userId: string;
			session: Extract<Session, { signedIn: true }>;
	  };

const NOT_LOADED: AuthState = {
	isLoaded: false,
	isSignedIn: undefined,
	userId: undefined,
	session: undefined,
};

/**
 * Whether someone is signed in, and who. `isLoaded` is false until the session is known. When the API cannot be
 * reached the browser counts as signed out, so the sign-in page can say what went wrong.
 */
export function useAuth(): AuthState {
	const { data, isError } = useQuery(sessionQuery);
	const session = data ?? (isError ? SIGNED_OUT : undefined);

	if (!session) return NOT_LOADED;
	if (session.signedIn) {
		return {
			isLoaded: true,
			isSignedIn: true,
			userId: session.userId,
			session,
		};
	}
	return { isLoaded: true, isSignedIn: false, userId: null, session };
}

/**
 * Signs this browser out and goes to the home page. The account's data in this tab is then forgotten by
 * `SignOutCleanup`, which sees the user change.
 */
export function useSignOut() {
	const queryClient = useQueryClient();
	const router = useRouter();
	const locale = useAtomValue(LocaleAtom);

	return async () => {
		try {
			await logout();
		} catch {
			// The cookie may still work, so don't pretend the browser is signed out.
			toaster.create({
				title: translations[locale].common.auth.signOutFailed,
				type: "error",
				closable: true,
			});
			return;
		}
		// Away from the signed-in pages first, so they do not send the visitor to sign-in on the way out.
		await router.navigate({ to: "/" });
		markSignedOut(queryClient);
	};
}

/** Renders its children only once the session is known and matches `when`. */
export function Show({
	when,
	children,
}: {
	when: "signed-in" | "signed-out";
	children: ReactNode;
}) {
	const { isLoaded, isSignedIn } = useAuth();
	if (!isLoaded) return null;
	return isSignedIn === (when === "signed-in") ? children : null;
}
