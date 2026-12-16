import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { AuthCardFallback, AuthPageLayout } from "./AuthPageLayout";

/**
 * Moves on to `href`, a path checked by `safeRedirectPath`, in place of the current history entry. For a
 * signed-in visitor on sign-in or sign-up; `<Navigate>` only takes typed route paths.
 */
export function GoTo({ href }: { href: string }) {
	const router = useRouter();

	useEffect(() => {
		void router.navigate({ href, replace: true });
	}, [href, router]);

	return (
		<AuthPageLayout>
			<AuthCardFallback />
		</AuthPageLayout>
	);
}
