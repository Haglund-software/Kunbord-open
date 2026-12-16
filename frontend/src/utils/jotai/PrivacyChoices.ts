import { atom, useSetAtom } from "jotai";
import type {
	AnalyticsOptions,
	PrivacyChoices,
} from "@/lib/consent/privacyChoices";
import { savePrivacyChoices } from "@/lib/consent/privacyChoices";

/**
 * `undefined` until storage has been read on the client (so the server render
 * and hydration match), then `null` for no choice yet, or the saved choice.
 */
export const PrivacyChoicesAtom = atom<PrivacyChoices | null | undefined>(
	undefined,
);

export const PrivacySettingsOpenAtom = atom(false);

/** Saves to storage and updates every component that shows the choice. */
export function useSavePrivacyChoices() {
	const setChoices = useSetAtom(PrivacyChoicesAtom);
	return (options: AnalyticsOptions) => {
		setChoices(savePrivacyChoices(options));
	};
}
