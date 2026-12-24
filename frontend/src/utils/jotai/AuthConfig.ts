import { atom } from "jotai";
import type { AuthConfig } from "@/api/auth";

/** The instance's auth config, null until it is known. Written only by `AuthConfigSync`. */
export const authConfigAtom = atom<AuthConfig | null>(null);

/** Whether this Kunbord can send email. False until the config is known. */
export const emailEnabledAtom = atom(
	(get) => get(authConfigAtom)?.emailEnabled === true,
);
