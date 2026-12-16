import { describe, expect, it } from "vitest";
import {
	AFTER_AUTH_PATH,
	inviteInRedirect,
	isAuthPath,
	safeRedirectPath,
	signInHref,
} from "./authPaths";

describe("safeRedirectPath", () => {
	it.each(["/archive?view=table", "/invite?id=1&token=abc", "/about#faq"])(
		"keeps the path %s",
		(path) => {
			expect(safeRedirectPath(path)).toBe(path);
		},
	);

	it.each([
		undefined,
		"",
		"kanban",
		"https://evil.example/kanban",
		"//evil.example",
		"/\\evil.example",
		"/\t/evil.example",
		"javascript:alert(1)",
	])("refuses %s", (value) => {
		expect(safeRedirectPath(value)).toBe(AFTER_AUTH_PATH);
	});

	it("does not send a signed-in visitor back to sign-in", () => {
		expect(safeRedirectPath("/sign-in?redirect_url=/")).toBe(AFTER_AUTH_PATH);
		expect(safeRedirectPath("/sign-up")).toBe(AFTER_AUTH_PATH);
	});
});

describe("isAuthPath", () => {
	it.each([
		"/sign-in",
		"/sign-up",
		"/forgot-password",
		"/reset-password",
		"/confirm-email",
		"/confirm-email-change",
	])("matches %s", (path) => {
		expect(isAuthPath(path)).toBe(true);
	});

	it.each(["/", "/archive", "/sign-ins", "/about"])(
		"leaves %s alone",
		(path) => {
			expect(isAuthPath(path)).toBe(false);
		},
	);
});

describe("inviteInRedirect", () => {
	it("reads the invite from a path back to an invite link", () => {
		expect(inviteInRedirect("/invite?id=abc&token=xyz")).toEqual({
			inviteId: "abc",
			inviteHash: "xyz",
		});
	});

	it.each(["/archive", "/invite?id=abc", "/invites?id=a&token=b"])(
		"finds none in %s",
		(path) => {
			expect(inviteInRedirect(path)).toBeNull();
		},
	);
});

describe("signInHref", () => {
	it("carries the page to return to", () => {
		expect(signInHref("/invite?id=1&token=a")).toBe(
			"/sign-in?redirect_url=%2Finvite%3Fid%3D1%26token%3Da",
		);
	});
});
