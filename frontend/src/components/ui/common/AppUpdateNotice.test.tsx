// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthConfig } from "@/api/auth";
import { AppVersion } from "@/components/settings/AppVersion";
import { toaster } from "@/components/ui/common/toaster";
import { en } from "@/i18n/english";
import { no } from "@/i18n/norsk";
import { authConfigAtom } from "@/utils/jotai/AuthConfig";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { AppUpdateNotice } from "./AppUpdateNotice";

// Before the imports above read it: this tab runs 0.0.3.
vi.hoisted(() => vi.stubEnv("VITE_APP_VERSION", "0.0.3"));

vi.mock("@/components/ui/common/toaster", () => ({
	toaster: { create: vi.fn(), dismiss: vi.fn() },
}));

const t = en.common.appUpdate;
let store: ReturnType<typeof createStore>;

const serverIs = (version: string) =>
	act(() => store.set(authConfigAtom, { version } as AuthConfig));

beforeEach(() => {
	vi.mocked(toaster.create).mockReset();
	vi.mocked(toaster.dismiss).mockReset();
	store = createStore();
	render(
		<JotaiProvider store={store}>
			<ChakraProvider value={defaultSystem}>
				<AppUpdateNotice />
				<AppVersion />
			</ChakraProvider>
		</JotaiProvider>,
	);
});

afterEach(cleanup);

describe("an update while the tab is open", () => {
	it("asks for a reload, in a toast that stays and in the settings menu", () => {
		serverIs("0.0.3");
		expect(toaster.create).not.toHaveBeenCalled();
		expect(screen.getByText("Kunbord 0.0.3")).toBeTruthy();
		expect(screen.queryByRole("button", { name: t.reload })).toBeNull();

		serverIs("0.0.4");
		expect(toaster.create).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				description: t.description("0.0.4"),
				duration: Number.POSITIVE_INFINITY,
			}),
		);
		// Still the version this tab runs.
		expect(screen.getByText("Kunbord 0.0.3")).toBeTruthy();
		expect(screen.getByRole("button", { name: t.reload })).toBeTruthy();
	});

	it("does not ask again when the config is refetched", () => {
		serverIs("0.0.3");
		serverIs("0.0.4");
		serverIs("0.0.4");
		expect(toaster.create).toHaveBeenCalledTimes(1);
	});

	it("rewrites the same toast in the user's language", () => {
		serverIs("0.0.3");
		serverIs("0.0.4");
		act(() => store.set(LocaleAtom, "no"));

		const [first, second] = vi.mocked(toaster.create).mock.calls;
		expect(second[0]?.title).toBe(no.common.appUpdate.title);
		expect(second[0]?.id).toBe(first[0]?.id);
	});

	it("takes the message away when the update is rolled back", () => {
		serverIs("0.0.3");
		serverIs("0.0.4");
		vi.mocked(toaster.dismiss).mockReset();

		serverIs("0.0.3");

		const id = vi.mocked(toaster.create).mock.calls[0][0]?.id;
		expect(toaster.dismiss).toHaveBeenCalledExactlyOnceWith(id);
		expect(screen.queryByRole("button", { name: t.reload })).toBeNull();
	});

	it("does not ask when the server differed from the start: a reload would not help", () => {
		serverIs("0.0.4");
		expect(toaster.create).not.toHaveBeenCalled();
		expect(screen.queryByRole("button", { name: t.reload })).toBeNull();
	});

	it("does not ask when the server catches up with this tab", () => {
		serverIs("0.0.2");
		serverIs("0.0.3");
		expect(toaster.create).not.toHaveBeenCalled();
	});
});
