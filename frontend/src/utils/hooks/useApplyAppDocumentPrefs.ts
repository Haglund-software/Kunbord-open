import { useSetAtom } from "jotai";
import { useTheme } from "next-themes";
import { useLayoutEffect, useRef } from "react";
import type { UserPreferences } from "@/lib/types/userPreferences";
import { appThemeToNextThemes } from "@/utils/appTheme";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Applies the signed-in user's theme, motion, and language to the document. */
export function useApplyAppDocumentPrefs(
	preferences: UserPreferences | undefined,
	userId: string | null | undefined,
) {
	const { setTheme } = useTheme();
	const setLocale = useSetAtom(LocaleAtom);
	const lastUserId = useRef<string | null | undefined>(userId);
	const last = useRef<UserPreferences | undefined>(undefined);

	if (lastUserId.current !== userId) {
		last.current = undefined;
		lastUserId.current = userId;
	}
	if (userId && preferences) last.current = preferences;

	const applied = userId ? (preferences ?? last.current) : undefined;

	useLayoutEffect(() => {
		const el = document.documentElement;
		if (applied?.animationsEnabled === false) {
			el.setAttribute("data-no-animations", "");
		} else if (applied?.animationsEnabled === true) {
			el.removeAttribute("data-no-animations");
		}
	}, [applied?.animationsEnabled]);

	useLayoutEffect(() => {
		if (applied?.theme === undefined) return;
		setTheme(appThemeToNextThemes(applied.theme));
	}, [applied?.theme, setTheme]);

	useLayoutEffect(() => {
		if (applied?.locale === undefined) return;
		document.documentElement.lang = applied.locale;
		setLocale(applied.locale);
	}, [applied?.locale, setLocale]);

	useLayoutEffect(() => {
		return () => {
			document.documentElement.removeAttribute("data-no-animations");
		};
	}, []);
}
