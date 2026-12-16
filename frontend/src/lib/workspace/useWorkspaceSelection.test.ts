// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as WorkspacesApi from "@/api/workspaces";
import type { Workspace } from "@/lib/types/workspace";
import { mergeWorkspaceInCache, queryKeys } from "@/queries";
import { makeWorkspace } from "@/test/fixtures/workspace";
import {
	repairSelectedWorkspaceId,
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
	useWorkspaceSelection,
} from "./selectedWorkspace";

vi.mock("@/lib/auth/session", () => ({
	useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user-1" }),
}));

/** What `GET /api/workspace` returns in the hook tests. */
let serverList: Array<Workspace> = [];

vi.mock("@/api/workspaces", async (importOriginal) => ({
	...(await importOriginal<typeof WorkspacesApi>()),
	getUserWorkspaces: () => Promise.resolve(serverList),
}));

const key = queryKeys.userWorkspaces;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("repairSelectedWorkspaceId", () => {
	const own = makeWorkspace({ id: "own", name: "Default" });
	const shared = makeWorkspace({
		id: "shared",
		name: "Team",
		publicity: "shared",
		access: "read",
	});

	// A list fetched minutes ago, e.g. a tab that was never told about a re-invite.
	function staleClient(
		list: Array<Workspace>,
		refetched: () => Promise<Array<Workspace>>,
	) {
		const queryClient = new QueryClient();
		queryClient.setQueryDefaults(key, { queryFn: refetched });
		queryClient.setQueryData(key, list, { updatedAt: Date.now() - 60_000 });
		return queryClient;
	}

	it("selects the first workspace when none is selected", () => {
		const updates: Array<string> = [];
		repairSelectedWorkspaceId(new QueryClient(), [own, shared], null, (id) =>
			updates.push(id),
		);
		expect(updates).toEqual(["own"]);
	});

	it("leaves a selection that is in the list alone, wherever it is", () => {
		const updates: Array<string> = [];
		repairSelectedWorkspaceId(
			new QueryClient(),
			[own, shared],
			"shared",
			(id) => updates.push(id),
		);
		expect(updates).toEqual([]);
	});

	it("does nothing until the list has loaded", () => {
		const updates: Array<string> = [];
		repairSelectedWorkspaceId(new QueryClient(), undefined, null, (id) =>
			updates.push(id),
		);
		repairSelectedWorkspaceId(new QueryClient(), [], "gone", (id) =>
			updates.push(id),
		);
		expect(updates).toEqual([]);
	});

	it("falls back immediately when the list was just fetched", () => {
		const queryClient = new QueryClient();
		queryClient.setQueryData(key, [own]);
		const updates: Array<string> = [];

		repairSelectedWorkspaceId(queryClient, [own], "shared", (id) =>
			updates.push(id),
		);

		expect(updates).toEqual(["own"]);
	});

	it("keeps the selection when a refetch shows the workspace exists", async () => {
		const queryClient = staleClient([own], () =>
			Promise.resolve([own, shared]),
		);
		const updates: Array<string> = [];

		repairSelectedWorkspaceId(queryClient, [own], "shared", (id) =>
			updates.push(id),
		);

		expect(updates).toHaveLength(0);
		await settle();
		expect(updates).toHaveLength(0);
		expect(queryClient.getQueryData<Array<Workspace>>(key)).toHaveLength(2);
	});

	it("falls back once a refetch confirms the workspace is gone", async () => {
		const queryClient = staleClient([own, shared], () =>
			Promise.resolve([own]),
		);
		const updates: Array<string> = [];

		repairSelectedWorkspaceId(queryClient, [own], "shared", (id) =>
			updates.push(id),
		);

		await settle();
		expect(updates).toEqual(["own"]);
	});

	it("does not refetch again once the list confirmed the workspace is gone", async () => {
		let fetches = 0;
		const queryClient = staleClient([own], () => {
			fetches += 1;
			return Promise.resolve([own]);
		});
		const updates: Array<string> = [];
		const set = (id: string) => {
			updates.push(id);
		};

		repairSelectedWorkspaceId(queryClient, [own], "shared", set);
		await settle();
		repairSelectedWorkspaceId(queryClient, [own], "shared", set);

		expect(fetches).toBe(1);
		expect(updates).toEqual(["own", "own"]);
	});

	it("shares one refetch between repeated calls", async () => {
		let fetches = 0;
		const queryClient = staleClient([own], () => {
			fetches += 1;
			return Promise.resolve([own, shared]);
		});
		const set = () => {};

		repairSelectedWorkspaceId(queryClient, [own], "shared", set);
		repairSelectedWorkspaceId(queryClient, [own], "shared", set);
		repairSelectedWorkspaceId(queryClient, [own], "shared", set);
		await settle();

		expect(fetches).toBe(1);
	});

	it("does not override a selection that changed during the refetch", async () => {
		const queryClient = staleClient([own], () => Promise.resolve([own]));
		const updates: Array<string> = [];
		const other = makeWorkspace({ id: "other", name: "Other" });

		repairSelectedWorkspaceId(queryClient, [own, other], "shared", (id) =>
			updates.push(id),
		);
		// The user picks another workspace before the refetch resolves.
		repairSelectedWorkspaceId(queryClient, [own, other], "other", () => {});

		await settle();
		expect(updates).toHaveLength(0);
	});

	it("keeps the selection when the refetch fails", async () => {
		const queryClient = staleClient([own], () =>
			Promise.reject(new Error("offline")),
		);
		const updates: Array<string> = [];

		repairSelectedWorkspaceId(queryClient, [own], "shared", (id) =>
			updates.push(id),
		);

		await settle();
		expect(updates).toHaveLength(0);
	});
});

describe("useWorkspaceSelection", () => {
	const defaultWs = makeWorkspace({
		id: "default",
		name: "Default",
		createdAt: "2026-01-01T00:00:00.000Z",
	});
	const second = makeWorkspace({
		id: "second",
		name: "Second",
		createdAt: "2026-02-01T00:00:00.000Z",
	});

	let queryClient: QueryClient;
	let store: ReturnType<typeof createStore>;

	function renderSelection() {
		const wrapper = ({ children }: { children: ReactNode }) =>
			createElement(
				QueryClientProvider,
				{ client: queryClient },
				createElement(JotaiProvider, { store }, children),
			);
		return renderHook(
			() => {
				useWorkspaceSelection();
				return useSelectedWorkspace();
			},
			{ wrapper },
		);
	}

	beforeEach(() => {
		localStorage.clear();
		queryClient = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		serverList = [];
		store = createStore();
	});

	afterEach(() => {
		queryClient.clear();
	});

	it("picks the first workspace and reads it from the query cache", async () => {
		queryClient.setQueryData(key, [defaultWs, second]);
		const { result } = renderSelection();
		await act(settle);

		expect(store.get(SelectedWorkspaceIdAtom)).toBe("default");
		expect(result.current?.name).toBe("Default");
	});

	it("migrates the legacy full-object selection to an id", async () => {
		localStorage.setItem("selected-workspace", JSON.stringify(second));
		queryClient.setQueryData(key, [defaultWs, second]);

		const { result } = renderSelection();
		await act(settle);

		expect(store.get(SelectedWorkspaceIdAtom)).toBe("second");
		expect(result.current?.id).toBe("second");
		expect(localStorage.getItem("selected-workspace")).toBeNull();
		expect(localStorage.getItem("selected-workspace-id")).toBe('"second"');
	});

	// Regression: sharing a workspace used to flip the selection back and forth
	// (and churn the hub connection) because the list order and the stored copy
	// of the workspace both changed.
	it("never changes the selected id when the selected or another workspace is shared", async () => {
		serverList = [defaultWs, second];
		queryClient.setQueryData(key, serverList);
		store.set(SelectedWorkspaceIdAtom, "second");
		const { result } = renderSelection();
		await act(settle);

		const seen: Array<string | null> = [];
		const unsubscribe = store.sub(SelectedWorkspaceIdAtom, () => {
			seen.push(store.get(SelectedWorkspaceIdAtom));
		});

		// Share the selected workspace: the mutation merges the result into the
		// cache, then a hub event refetches a list where the old backend had moved
		// the updated row to the end.
		const sharedSecond = { ...second, publicity: "shared" as const };
		await act(async () => {
			mergeWorkspaceInCache(queryClient, "second", sharedSecond);
			serverList = [sharedSecond, defaultWs];
			await queryClient.refetchQueries({ queryKey: key });
			await settle();
		});
		expect(result.current?.publicity).toBe("shared");

		// Share the workspace that is not selected.
		const sharedDefault = { ...defaultWs, publicity: "shared" as const };
		await act(async () => {
			mergeWorkspaceInCache(queryClient, "default", sharedDefault);
			serverList = [sharedSecond, sharedDefault];
			await queryClient.refetchQueries({ queryKey: key });
			await settle();
		});

		unsubscribe();
		expect(seen).toEqual([]);
		expect(store.get(SelectedWorkspaceIdAtom)).toBe("second");
		expect(result.current?.id).toBe("second");
	});

	it("moves to the first workspace when the selected one is deleted", async () => {
		queryClient.setQueryData(key, [defaultWs, second]);
		store.set(SelectedWorkspaceIdAtom, "second");
		renderSelection();
		await act(settle);

		await act(async () => {
			serverList = [defaultWs];
			await queryClient.refetchQueries({ queryKey: key });
			await settle();
		});

		expect(store.get(SelectedWorkspaceIdAtom)).toBe("default");
	});
});
