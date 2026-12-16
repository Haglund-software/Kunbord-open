import { useRouter, useRouterState } from "@tanstack/react-router";
import { useAtom, useSetAtom } from "jotai";
import { useEffect } from "react";
import type { UmamiConfig } from "@/lib/analytics/umami";
import { loadUmami, UMAMI_CONFIG } from "@/lib/analytics/umami";
import {
	getPrivacyChoices,
	PRIVACY_CHOICES_KEY,
	PRIVACY_SETTINGS_HASH,
	removeLegacyCookieNoticeFlag,
} from "@/lib/consent/privacyChoices";
import {
	PrivacyChoicesAtom,
	PrivacySettingsOpenAtom,
} from "@/utils/jotai/PrivacyChoices";
import { PrivacyBanner } from "./PrivacyBanner";
import { PrivacySettingsDialog } from "./PrivacySettingsDialog";

/**
 * Asks about usage statistics only when the instance has its own Umami server configured. Without one there is
 * nothing optional to choose, so this renders nothing and no analytics server is contacted. Mounted once, in `_app`.
 */
export function PrivacyConsent() {
	if (UMAMI_CONFIG === null) return null;
	return <UmamiConsent config={UMAMI_CONFIG} />;
}

/**
 * Reads the stored choice, follows changes made in other tabs, and loads Umami
 * only once usage statistics are allowed.
 */
function UmamiConsent({ config }: { config: UmamiConfig }) {
	const [choices, setChoices] = useAtom(PrivacyChoicesAtom);
	const setSettingsOpen = useSetAtom(PrivacySettingsOpenAtom);
	const router = useRouter();
	const hash = useRouterState({ select: (s) => s.location.hash });

	useEffect(() => {
		removeLegacyCookieNoticeFlag();
		setChoices(getPrivacyChoices());

		const onStorage = (event: StorageEvent) => {
			// `key` is null when another tab clears all of localStorage.
			if (event.key === PRIVACY_CHOICES_KEY || event.key === null) {
				setChoices(getPrivacyChoices());
			}
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, [setChoices]);

	// After the effect above, so the dialog opens with the stored choice.
	useEffect(() => {
		if (hash !== PRIVACY_SETTINGS_HASH) return;
		setSettingsOpen(true);
		// Drop the hash, so the same link opens the dialog again next time.
		const { pathname, searchStr, state } = router.state.location;
		router.history.replace(pathname + searchStr, state);
	}, [hash, router, setSettingsOpen]);

	useEffect(() => {
		if (choices?.analytics) loadUmami(config, choices);
	}, [config, choices]);

	return (
		<>
			<PrivacyBanner />
			<PrivacySettingsDialog />
		</>
	);
}
