import type { Locale } from "@/i18n/translations";
import { api, publicApi } from "./client";

/** Who may create an account once the instance has its Owner. */
export type RegistrationMode = "inviteOnly" | "open" | "closed";

export type InstanceRole = "Owner" | "Admin" | "Member";

/** What the sign-in and sign-up pages need to know before anyone is signed in. */
export interface AuthConfig {
	registration: RegistrationMode;
	/** No account holds the Owner role yet: the next sign-up creates it, whatever the mode. */
	needsOwner: boolean;
	/** Email can be sent, so "forgot password" works. */
	emailEnabled: boolean;
	emailConfirmationRequired: boolean;
	minPasswordLength: number;
	/** The release the server is, such as "0.0.3", or "dev". */
	version: string;
}

/** The browser's sign-in state, from its session cookie. */
export type Session =
	| {
			signedIn: true;
			userId: string;
			/** Such as `v****@example.com`. Only `revealEmail` gets the whole address. */
			maskedEmail: string;
			emailConfirmed: boolean;
			role: InstanceRole;
			/** AI is on for the whole Kunbord. */
			aiEnabled: boolean;
			/** The account may use AI while it is on, where a workspace has it on. */
			canUseAi: boolean;
			canCreateWorkspaces: boolean;
	  }
	| {
			signedIn: false;
			userId: null;
			maskedEmail: null;
			emailConfirmed: false;
			role: null;
			aiEnabled: false;
			canUseAi: false;
			canCreateWorkspaces: false;
	  };

export const SIGNED_OUT: Session = {
	signedIn: false,
	userId: null,
	maskedEmail: null,
	emailConfirmed: false,
	role: null,
	aiEnabled: false,
	canUseAi: false,
	canCreateWorkspaces: false,
};

export interface RegisterResponse {
	userId: string;
	role: InstanceRole;
	/** The account cannot sign in until its email is confirmed; the browser is not signed in yet. */
	emailConfirmationRequired: boolean;
}

/** The `userId` and `code` from an email link. */
export interface EmailLink {
	userId: string;
	code: string;
}

export const getAuthConfig = () =>
	publicApi.get("api/auth/config").json<AuthConfig>();

/** Always answers, signed in or not. */
export const getSession = () =>
	publicApi.get("api/auth/session").json<Session>();

export const register = (body: {
	email: string;
	password: string;
	/** The name other people see; must not be taken. */
	username: string;
	language: Locale;
	inviteId?: string;
	inviteHash?: string;
}) =>
	publicApi
		.post("api/auth/register", { json: body, retry: 0 })
		.json<RegisterResponse>();

export const login = (body: { email: string; password: string }) =>
	publicApi.post("api/auth/login", { json: body, retry: 0 }).json<Session>();

export const logout = async () => {
	await publicApi.post("api/auth/logout", { retry: 0 });
};

export const confirmEmail = async (link: EmailLink) => {
	await publicApi.post("api/auth/confirm-email", { json: link, retry: 0 });
};

/** Answers the same whether or not the email has an account. */
export const resendConfirmation = async (email: string, language: Locale) => {
	await publicApi.post("api/auth/resend-confirmation", {
		json: { email, language },
		retry: 0,
	});
};

/** Signed in only: sends the account's own confirmation link again. */
export const resendOwnConfirmation = async (language: Locale) => {
	await api.post("api/auth/resend-own-confirmation", {
		json: { language },
		retry: 0,
	});
};

/** Signed in only: the account's whole email address, which the session only has masked. */
export const revealEmail = async () => {
	const { email } = await api
		.post("api/auth/reveal-email", { retry: 0 })
		.json<{ email: string }>();
	return email;
};

/** Answers the same whether or not the email has an account. */
export const forgotPassword = async (email: string, language: Locale) => {
	await publicApi.post("api/auth/forgot-password", {
		json: { email, language },
		retry: 0,
	});
};

export const resetPassword = async (link: EmailLink, newPassword: string) => {
	await publicApi.post("api/auth/reset-password", {
		json: { ...link, newPassword },
		retry: 0,
	});
};

/** Signed in only: a 401 here means the session ended. */
export const changePassword = async (
	currentPassword: string,
	newPassword: string,
) => {
	await api.post("api/auth/change-password", {
		json: { currentPassword, newPassword },
		retry: 0,
	});
};

/**
 * Signed in only. `confirmationSent`: the change waits for the link sent to the new address; otherwise it is
 * already made.
 */
export const changeEmail = (body: {
	newEmail: string;
	password: string;
	language: Locale;
}) =>
	api
		.post("api/auth/change-email", { json: body, retry: 0 })
		.json<{ confirmationSent: boolean }>();

export const confirmEmailChange = async (link: EmailLink) => {
	await publicApi.post("api/auth/confirm-email-change", {
		json: link,
		retry: 0,
	});
};
