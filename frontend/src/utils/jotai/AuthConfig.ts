import { atom } from "jotai";
import type { AuthConfig } from "@/api/auth";
import { APP_VERSION } from "@/config/version";

const configAtom = atom<AuthConfig | null>(null);
/** The server's release when this tab first heard from it. */
const firstServerVersionAtom = atom<string | null>(null);

/** The instance's auth config, null until it is known. Written only by `AuthConfigSync`. */
export const authConfigAtom = atom(
	(get) => get(configAtom),
	(get, set, config: AuthConfig) => {
		set(configAtom, config);
		if (get(firstServerVersionAtom) === null) {
			set(firstServerVersionAtom, config.version);
		}
	},
);

/** Whether this Kunbord can send email. False until the config is known. */
export const emailEnabledAtom = atom(
	(get) => get(authConfigAtom)?.emailEnabled === true,
);

/**
 * The release Kunbord was updated to while this tab was open, or null. Only a change counts: a page loaded just now
 * already has the newest app, so when that differs from the server, reloading would not help.
 */
export const updatedVersionAtom = atom((get) => {
	const version = get(authConfigAtom)?.version;
	if (!version || version === APP_VERSION) return null;
	return version === get(firstServerVersionAtom) ? null : version;
});
