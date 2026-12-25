import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { toaster } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { updatedVersionAtom } from "@/utils/jotai/AuthConfig";
import { LocaleAtom } from "@/utils/jotai/Locale";

const TOAST_ID = "app-update";

/**
 * Asks for a reload when Kunbord was updated while this tab was open. It never reloads by itself, which could lose
 * what someone is writing. Mount once, next to the toaster.
 */
export function AppUpdateNotice() {
	const locale = useAtomValue(LocaleAtom);
	const version = useAtomValue(updatedVersionAtom);

	useEffect(() => {
		if (!version) {
			// The update was rolled back, so there is nothing to reload for.
			toaster.dismiss(TOAST_ID);
			return;
		}
		const t = translations[locale].common.appUpdate;
		toaster.create({
			// One toast: a change of language or a second update rewrites it.
			id: TOAST_ID,
			type: "info",
			title: t.title,
			description: t.description(version),
			action: { label: t.reload, onClick: () => window.location.reload() },
			duration: Number.POSITIVE_INFINITY,
			closable: true,
		});
	}, [version, locale]);

	return null;
}
