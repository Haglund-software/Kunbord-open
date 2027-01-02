// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateWorkspacePreferences } from "@/api";
import { getAiUsage } from "@/api/ai";
import type { InstanceRole, Session } from "@/api/auth";
import { getSession } from "@/api/auth";
import { setInstanceAi } from "@/api/instance";
import { getUserWorkspaces } from "@/api/workspaces";
import { en } from "@/i18n/english";
import type { AiUsageSummary } from "@/lib/types/aiUsage";
import type { Workspace } from "@/lib/types/workspace";
import type { WorkspaceSettings } from "@/lib/types/workspaceSettings";
import { DEFAULT_WORKSPACE_PREFERENCES } from "@/lib/types/workspaceSettings";
import { queryKeys } from "@/queries/keys";
import { makeWorkspace } from "@/test/fixtures/workspace";
import { AiUsageSettingsTab } from "./AiUsageSettingsTab";

vi.mock("@/api", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api")>()),
	updateWorkspacePreferences: vi.fn(),
}));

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

vi.mock("@/api/workspaces", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/workspaces")>()),
	getUserWorkspaces: vi.fn(),
}));

const t = en.settings.aiUsage;
const WORKSPACE = makeWorkspace({ id: "ws-1", name: "Mine" });
const SHARED = makeWorkspace({
	id: "ws-2",
	name: "Ours",
	publicity: "shared",
	numberOfMembers: 5,
});
const NOT_OWNED = makeWorkspace({
	id: "ws-3",
	name: "Theirs",
	publicity: "shared",
	access: "admin",
});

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

function usageOf(
	tokens: Array<[workspaceId: string | null, totalTokens: number]>,
	limit: number | null = 100_000,
): AiUsageSummary {
	return {
		periodStart: "2027-01-01",
		pool: {
			limit,
			used: tokens.reduce((sum, [, total]) => sum + total, 0),
			workspaces: tokens.map(([workspaceId, totalTokens]) => ({
				workspaceId,
				inputTokens: totalTokens,
				outputTokens: 0,
				totalTokens,
			})),
		},
		sharedPools: [],
	};
}

function setWorkspaces(...workspaces: Array<Workspace>) {
	queryClient.setQueryData(queryKeys.userWorkspaces, workspaces);
	for (const { id } of workspaces) {
		queryClient.setQueryData(queryKeys.workspaceSettings(id), {
			preferences: {
				...DEFAULT_WORKSPACE_PREFERENCES,
				isAiTextSuggestionsEnabled: true,
			},
		} as WorkspaceSettings);
	}
}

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
		// The usage query sets its own number of retries.
		defaultOptions: {
			queries: { retry: false, retryDelay: 0, staleTime: 60_000 },
		},
	});
	setWorkspaces(WORKSPACE);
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
				expect(everyone?.getAttribute("aria-busy")).toBe("false");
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

	it("lists each owned workspace once, with its tokens, who is in it and its switch", async () => {
		setWorkspaces(WORKSPACE, SHARED, NOT_OWNED);
		vi.mocked(getAiUsage).mockResolvedValue(
			usageOf([
				[SHARED.id, 42_000],
				[WORKSPACE.id, 1_000],
			]),
		);
		renderTab(sessionOf("Member"));

		expect(await screen.findByText(t.memberUsage("42,000"))).toBeTruthy();
		expect(screen.getByText(t.memberUsage("1,000"))).toBeTruthy();
		for (const { name } of [WORKSPACE, SHARED]) {
			expect(screen.getAllByText(name)).toHaveLength(1);
			expect(screen.getByRole("progressbar", { name })).toBeTruthy();
			expect(switchFor(t.toggleAriaLabel(name))).toBeTruthy();
		}
		expect(screen.getByText(t.collaborators(5))).toBeTruthy();
		expect(screen.queryByText(NOT_OWNED.name)).toBeNull();
		// In the order of the workspace menu, not by tokens.
		expect(
			screen
				.getByText(WORKSPACE.name)
				.compareDocumentPosition(screen.getByText(SHARED.name)),
		).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
	});

	it("shows no tokens for a workspace that used none, and no bars without a monthly limit", async () => {
		vi.mocked(getAiUsage).mockResolvedValue(usageOf([], null));
		renderTab(sessionOf("Member"));

		expect(await screen.findByText(t.memberUsage("0"))).toBeTruthy();
		expect(screen.queryByRole("progressbar")).toBeNull();
		expect(screen.queryByText(t.deletedWorkspaces)).toBeNull();
	});

	it("shows what deleted workspaces used, with nothing to switch", async () => {
		vi.mocked(getAiUsage).mockResolvedValue(usageOf([[null, 3_000]]));
		renderTab(sessionOf("Member"));

		expect(await screen.findByText(t.deletedWorkspaces)).toBeTruthy();
		expect(screen.getByText(t.memberUsage("3,000"))).toBeTruthy();
		expect(screen.getAllByRole("checkbox")).toHaveLength(1);
	});

	it("offers to try again when the workspaces can't be loaded", async () => {
		queryClient.removeQueries({ queryKey: queryKeys.userWorkspaces });
		vi.mocked(getUserWorkspaces).mockRejectedValue(new Error("offline"));
		vi.mocked(getAiUsage).mockResolvedValue(usageOf([[WORKSPACE.id, 1_000]]));
		renderTab(sessionOf("Member"));

		expect(await screen.findByText(t.workspacesListLoadFailed)).toBeTruthy();
		expect(screen.queryByText(t.workspacesEmpty)).toBeNull();

		vi.mocked(getUserWorkspaces).mockResolvedValue([WORKSPACE]);
		fireEvent.click(screen.getByRole("button", { name: t.tryAgain }));

		expect(await screen.findByText(WORKSPACE.name)).toBeTruthy();
		expect(screen.queryByText(t.workspacesListLoadFailed)).toBeNull();
	});

	it("shows the tokens of a workspace the list lacks, and fetches the list again", async () => {
		setWorkspaces();
		let answer = (_: Array<Workspace>) => {};
		vi.mocked(getUserWorkspaces).mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		vi.mocked(getAiUsage).mockResolvedValue(
			usageOf([
				[SHARED.id, 42_000],
				[null, 3_000],
			]),
		);
		renderTab(sessionOf("Member"));

		expect(await screen.findByText(t.otherWorkspaces)).toBeTruthy();
		expect(screen.getByText(t.memberUsage("42,000"))).toBeTruthy();
		expect(screen.getByText(t.deletedWorkspaces)).toBeTruthy();
		expect(screen.queryByText(t.workspacesEmpty)).toBeNull();

		answer([SHARED]);
		expect(await screen.findByText(SHARED.name)).toBeTruthy();
		expect(screen.queryByText(t.otherWorkspaces)).toBeNull();
		expect(screen.getByText(t.memberUsage("42,000"))).toBeTruthy();
		expect(getUserWorkspaces).toHaveBeenCalledOnce();
	});

	it("keeps the tokens of a workspace the list lacks when it can't be fetched again", async () => {
		vi.mocked(getUserWorkspaces).mockRejectedValue(new Error("offline"));
		vi.mocked(getAiUsage).mockResolvedValue(usageOf([[SHARED.id, 42_000]]));
		renderTab(sessionOf("Member"));

		expect(await screen.findByText(t.otherWorkspaces)).toBeTruthy();
		await waitFor(() =>
			expect(queryClient.getQueryState(queryKeys.userWorkspaces)?.status).toBe(
				"error",
			),
		);
		expect(screen.getByText(t.otherWorkspaces)).toBeTruthy();
		expect(switchFor(t.toggleAriaLabel(WORKSPACE.name))).toBeTruthy();
		// The first try and the query's three retries: a failure doesn't start another round.
		expect(getUserWorkspaces).toHaveBeenCalledTimes(4);
	});

	it("keeps the workspaces' switches when the usage can't be loaded", async () => {
		vi.mocked(getAiUsage).mockRejectedValue(new Error("offline"));
		renderTab(sessionOf("Member"));

		expect(await screen.findByText(t.loadFailed)).toBeTruthy();
		expect(switchFor(t.toggleAriaLabel(WORKSPACE.name))?.disabled).toBe(false);
		expect(screen.queryByText(t.memberUsage("…"))).toBeNull();
	});

	it("says what drafts may see, and opens the switches that change it", async () => {
		vi.mocked(updateWorkspacePreferences).mockReturnValue(
			new Promise(() => {}),
		);
		renderTab(sessionOf("Member"));
		const recentItems = t.contextToggleAriaLabel(
			t.contextRecentItems,
			WORKSPACE.name,
		);

		const summary = screen.getByRole("button", {
			name: `${t.contextSummary("board names and category names")} (${WORKSPACE.name})`,
		});
		expect(switchFor(recentItems)).toBeNull();

		fireEvent.click(summary);
		const toggle = await screen.findByRole("checkbox", { name: recentItems });
		fireEvent.click(toggle);

		await waitFor(() =>
			expect(updateWorkspacePreferences).toHaveBeenCalledWith(
				{ aiContextIncludeRecentItems: true },
				WORKSPACE.id,
			),
		);
		expect(
			within(summary).getByText(
				t.contextSummary("board names, category names and recent item names"),
			),
		).toBeTruthy();
	});

	it("keeps the switches focusable while they save, and takes no second change", async () => {
		vi.mocked(setInstanceAi).mockReturnValue(new Promise(() => {}));
		vi.mocked(updateWorkspacePreferences).mockReturnValue(
			new Promise(() => {}),
		);
		renderTab(sessionOf("Owner"));
		fireEvent.click(
			screen.getByRole("button", {
				name: `${t.contextSummary("board names and category names")} (${WORKSPACE.name})`,
			}),
		);
		const boards = await screen.findByRole<HTMLInputElement>("checkbox", {
			name: t.contextToggleAriaLabel(t.contextBoards, WORKSPACE.name),
		});
		const workspace = screen.getByRole<HTMLInputElement>("checkbox", {
			name: t.toggleAriaLabel(WORKSPACE.name),
		});
		const everyone = screen.getByRole<HTMLInputElement>("checkbox", {
			name: t.instanceToggle,
		});

		fireEvent.click(boards);
		fireEvent.click(everyone);

		// The workspace's own switch too: one change to a workspace at a time.
		for (const toggle of [boards, workspace, everyone]) {
			await waitFor(() =>
				expect(toggle.getAttribute("aria-busy")).toBe("true"),
			);
			// Browsers take the focus from a disabled switch. jsdom doesn't.
			expect(toggle.disabled).toBe(false);
			fireEvent.click(toggle);
		}
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(updateWorkspacePreferences).toHaveBeenCalledExactlyOnceWith(
			{ aiContextExcludeBoards: true },
			WORKSPACE.id,
		);
		expect(setInstanceAi).toHaveBeenCalledOnce();
	});

	it("says so when drafts may see none of the choices", () => {
		queryClient.setQueryData(queryKeys.workspaceSettings(WORKSPACE.id), {
			preferences: {
				...DEFAULT_WORKSPACE_PREFERENCES,
				isAiTextSuggestionsEnabled: true,
				aiContextExcludeBoards: true,
				aiContextExcludeCategories: true,
			},
		} as WorkspaceSettings);
		renderTab(sessionOf("Member"));

		expect(screen.getByText(t.contextSummaryNone)).toBeTruthy();
	});
});
