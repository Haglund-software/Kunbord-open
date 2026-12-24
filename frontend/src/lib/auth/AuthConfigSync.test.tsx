// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthConfig } from "@/api/auth";
import { getAuthConfig } from "@/api/auth";
import { authConfigQuery } from "@/queries/auth";
import { authConfigAtom, emailEnabledAtom } from "@/utils/jotai/AuthConfig";
import { AUTH_CONFIG_REFETCH_MS, AuthConfigSync } from "./AuthConfigSync";
import { clearSignedInState } from "./signOutCleanup";

vi.mock("@/api/auth", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/auth")>()),
	getAuthConfig: vi.fn(),
}));

const CONFIG: AuthConfig = {
	registration: "open",
	needsOwner: false,
	emailEnabled: true,
	emailConfirmationRequired: false,
	minPasswordLength: 12,
	version: "0.0.3",
};

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;

function renderSync() {
	render(
		<QueryClientProvider client={queryClient}>
			<JotaiProvider store={store}>
				<AuthConfigSync />
			</JotaiProvider>
		</QueryClientProvider>,
	);
}

/** Lets the time pass, and the requests it starts finish. */
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
	vi.useFakeTimers();
	queryClient = new QueryClient();
	store = createStore();
	vi.mocked(getAuthConfig).mockReset().mockResolvedValue(CONFIG);
});

afterEach(() => {
	cleanup();
	queryClient.clear();
	vi.useRealTimers();
});

describe("AuthConfigSync", () => {
	it("says email is off until the config is known, then follows it", async () => {
		renderSync();
		expect(store.get(emailEnabledAtom)).toBe(false);

		await pass(0);

		expect(store.get(authConfigAtom)).toEqual(CONFIG);
		expect(store.get(emailEnabledAtom)).toBe(true);
	});

	it("asks again on the interval, not before", async () => {
		renderSync();
		await pass(0);
		vi.mocked(getAuthConfig).mockResolvedValue({
			...CONFIG,
			emailEnabled: false,
		});

		await pass(AUTH_CONFIG_REFETCH_MS - 1000);
		expect(getAuthConfig).toHaveBeenCalledTimes(1);
		expect(store.get(emailEnabledAtom)).toBe(true);

		await pass(2000);
		expect(getAuthConfig).toHaveBeenCalledTimes(2);
		expect(store.get(emailEnabledAtom)).toBe(false);
	});

	it("keeps the last known config when a refetch fails", async () => {
		renderSync();
		await pass(0);
		vi.mocked(getAuthConfig).mockRejectedValue(new Error("down"));

		// Past the interval and the one retry.
		await pass(AUTH_CONFIG_REFETCH_MS + 5000);

		expect(queryClient.getQueryState(authConfigQuery.queryKey)?.status).toBe(
			"error",
		);
		expect(store.get(emailEnabledAtom)).toBe(true);
	});

	it("keeps the config through a sign-out, and keeps refreshing it", async () => {
		renderSync();
		await pass(0);

		act(() => clearSignedInState(queryClient, store));
		expect(store.get(emailEnabledAtom)).toBe(true);

		vi.mocked(getAuthConfig).mockResolvedValue({
			...CONFIG,
			emailEnabled: false,
		});
		await pass(AUTH_CONFIG_REFETCH_MS + 1000);
		expect(store.get(emailEnabledAtom)).toBe(false);
	});
});
