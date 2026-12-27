// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAiUsage } from "@/api/ai";
import type { InstanceRole, Session } from "@/api/auth";
import { getSession } from "@/api/auth";
import { setInstanceAi } from "@/api/instance";
import { en } from "@/i18n/english";
import type { Workspace } from "@/lib/types/workspace";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { queryKeys } from "@/queries/keys";
import { AiUsageSettingsTab } from "./AiUsageSettingsTab";

vi.mock("@/api/ai", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/ai")>()),
	getAiUsage: vi.fn(),
}));

vi.mock("@/api/auth", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/auth")>()),
	getSession: vi.fn(),
}));

vi.mock("@/api/instance", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/instance")>()),
	setInstanceAi: vi.fn(),
}));

const t = en.settings.aiUsage;
const WORKSPACE = { id: "ws-1", name: "Mine", access: "owner" } as Workspace;

let queryClient: QueryClient;

const sessionOf = (
	role: InstanceRole,
	{ aiEnabled = true, canUseAi = true } = {},
): Session => ({
	signedIn: true,
	userId: "user-ada",
	maskedEmail: "a****@example.com",
	emailConfirmed: true,
	role,
	aiEnabled,
	canUseAi,
	canCreateWorkspaces: true,
});

function renderTab(session: Session) {
	vi.mocked(getSession).mockResolvedValue(session);
	queryClient.setQueryData(queryKeys.session, session);
	render(
		<QueryClientProvider client={queryClient}>
			<ChakraProvider value={defaultSystem}>
				<AiUsageSettingsTab />
			</ChakraProvider>
		</QueryClientProvider>,
	);
}

const switchFor = (name: string) =>
	screen.queryByRole<HTMLInputElement>("checkbox", { name });

beforeEach(() => {
	vi.resetAllMocks();
	vi.mocked(getAiUsage).mockReturnValue(new Promise(() => {}));
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
	});
	queryClient.setQueryData(queryKeys.userWorkspaces, [WORKSPACE]);
	queryClient.setQueryData(queryKeys.workspaceSettings(WORKSPACE.id), {
		preferences: {
			...DEFAULT_WORKSPACE_PREFERENCES,
			isAiTextSuggestionsEnabled: true,
		},
	} as WorkspaceSettings);
});

afterEach(() => {
	cleanup();
	queryClient.clear();
});

describe("AiUsageSettingsTab", () => {
	it.each(["Owner", "Admin"] as const)(
		"lets the %s turn AI off for everyone",
		async (role) => {
			renderTab(sessionOf(role));
			vi.mocked(setInstanceAi).mockImplementation(async (enabled) => {
				vi.mocked(getSession).mockResolvedValue(
					sessionOf(role, { aiEnabled: enabled }),
				);
			});

			const everyone = switchFor(t.instanceToggle);
			expect(everyone?.checked).toBe(true);
			if (everyone) fireEvent.click(everyone);

			await waitFor(() =>
				expect(vi.mocked(setInstanceAi).mock.calls[0]?.[0]).toBe(false),
			);
			await waitFor(() => {
				expect(everyone?.checked).toBe(false);
				expect(everyone?.disabled).toBe(false);
			});
			// The workspace keeps its choice, but can't change it now.
			const workspace = switchFor(t.toggleAriaLabel(WORKSPACE.name));
			expect(workspace?.checked).toBe(true);
			expect(workspace?.disabled).toBe(true);
			expect(screen.getByText(t.workspacesInstanceOff)).toBeTruthy();
		},
	);

	it("shows a user no switch for everyone, and nothing to explain while they can use AI", () => {
		renderTab(sessionOf("Member"));

		expect(switchFor(t.instanceToggle)).toBeNull();
		expect(screen.queryByText(t.instanceOff)).toBeNull();
		expect(screen.queryByText(t.notPermitted)).toBeNull();
		expect(switchFor(t.toggleAriaLabel(WORKSPACE.name))?.disabled).toBe(false);
	});

	it("tells a user when AI is off for everyone", () => {
		renderTab(sessionOf("Member", { aiEnabled: false, canUseAi: false }));

		expect(screen.getByText(t.instanceOff)).toBeTruthy();
		expect(screen.queryByText(t.notPermitted)).toBeNull();
	});

	it("tells a user who can't use AI, but leaves their workspaces' switches on", () => {
		renderTab(sessionOf("Member", { canUseAi: false }));

		expect(screen.getByText(t.notPermitted)).toBeTruthy();
		expect(switchFor(t.toggleAriaLabel(WORKSPACE.name))?.disabled).toBe(false);
	});
});
