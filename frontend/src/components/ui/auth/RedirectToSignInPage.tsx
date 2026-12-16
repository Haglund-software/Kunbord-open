import { useRouter } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { signInHref } from "@/lib/auth/authPaths";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Sends a signed-out visitor to the sign-in page and back here afterwards.
 *
 * For a session that ends while a signed-in page is open; route guards cover the way in. Replaces the history
 * entry, so Back from sign-in skips the gated page instead of bouncing to sign-in again.
 */
export function RedirectToSignInPage() {
	const locale = useAtomValue(LocaleAtom);
	const router = useRouter();
	// Read once: this stays mounted while the router moves to sign-in, and
	// re-reading the location then would nest `redirect_url` in itself.
	const [href] = useState(() => signInHref(router.state.location.href));

	useEffect(() => {
		void router.navigate({ href, replace: true });
	}, [href, router]);

	return <SimpleLoader text={translations[locale].common.loading} minH="dvh" />;
}
