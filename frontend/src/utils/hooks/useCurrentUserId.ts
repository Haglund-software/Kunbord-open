import { useAuth } from "@/lib/auth/session";

/**
 * The signed-in user's Kunbord id, for comparing against ids in API responses ("is this member me?").
 * `isLoaded` turns true once the session is known; `userId` is undefined when signed out.
 */
export function useCurrentUserId(): {
	userId: string | undefined;
	isLoaded: boolean;
} {
	const { isLoaded, userId } = useAuth();
	return { userId: userId ?? undefined, isLoaded };
}
