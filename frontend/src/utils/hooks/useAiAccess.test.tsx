// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@/api/auth";
import { SIGNED_OUT } from "@/api/auth";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { queryKeys } from "@/queries/keys";
import { useCanUseAi, useShowAiSuggestions } from "./useAiAccess";

const session = (aiEnabled: boolean, canUseAi: boolean): Session => ({
	signedIn: true,
	userId: "user-ada",
	maskedEmail: "a****@example.com",
	emailConfirmed: true,
	role: "Member",
	aiEnabled,
	canUseAi,
	canCreateWorkspaces: true,
});

const settings = (isAiTextSuggestionsEnabled: boolean) =>
	({
		preferences: {
			...DEFAULT_WORKSPACE_PREFERENCES,
			isAiTextSuggestionsEnabled,
		},
	}) as WorkspaceSettings;

function render<T>(hook: () => T, current: Session): T {
	const queryClient = new QueryClient();
	queryClient.setQueryData(queryKeys.session, current);
	return renderHook(hook, {
		wrapper: ({ children }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	}).result.current;
}

afterEach(cleanup);

describe("useCanUseAi", () => {
	it.each([
		{ aiEnabled: true, canUseAi: true, expected: true },
		{ aiEnabled: false, canUseAi: true, expected: false },
		{ aiEnabled: true, canUseAi: false, expected: false },
	])(
		"is $expected with AI on for everyone $aiEnabled and the permission $canUseAi",
		({ aiEnabled, canUseAi, expected }) => {
			expect(render(() => useCanUseAi(), session(aiEnabled, canUseAi))).toBe(
				expected,
			);
		},
	);

	it("is false when signed out", () => {
		expect(render(() => useCanUseAi(), SIGNED_OUT)).toBe(false);
	});
});

describe("useShowAiSuggestions", () => {
	it("needs the workspace's setting as well as the user's permission", () => {
		const shown = (workspaceOn: boolean, canUseAi: boolean) =>
			render(
				() => useShowAiSuggestions(settings(workspaceOn)),
				session(true, canUseAi),
			);

		expect(shown(true, true)).toBe(true);
		expect(shown(false, true)).toBe(false);
		expect(shown(true, false)).toBe(false);
	});

	it("is off until the workspace's settings are loaded", () => {
		expect(
			render(() => useShowAiSuggestions(undefined), session(true, true)),
		).toBe(false);
	});
});
