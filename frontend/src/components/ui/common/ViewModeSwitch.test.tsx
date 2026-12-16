// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider as JotaiProvider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "@/i18n/english";
import type { AppView } from "@/utils/jotai/PrivateBoards";
import { APP_VIEW_STORAGE_KEY } from "@/utils/jotai/PrivateBoards";
import { useCurrentAppView, ViewModeSegments } from "./ViewModeSwitch";

const nav = en.common.nav;

/** The board page at `/` is the `/_app/` route, as in the generated route tree; `/sign-in` is outside `_app`. */
function buildRouter(path: string) {
	const rootRoute = createRootRoute({ component: () => <Outlet /> });
	const appRoute = createRoute({
		getParentRoute: () => rootRoute,
		id: "/_app",
		component: () => <Outlet />,
	});
	const boardRoute = createRoute({
		getParentRoute: () => appRoute,
		path: "/",
		component: BoardPage,
	});
	const signInRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/sign-in",
		component: SignInPage,
	});
	const routeTree = rootRoute.addChildren([
		appRoute.addChildren([boardRoute]),
		signInRoute,
	]);
	return createRouter({
		routeTree,
		history: createMemoryHistory({ initialEntries: [path] }),
	});
}

/** Text of the probe on the page; the probe is read after each switch, so this waits for the view. */
async function viewText() {
	return (await screen.findByTestId("view")).textContent;
}

function ViewProbe() {
	const view = useCurrentAppView();
	return <div data-testid="view">{view ?? "none"}</div>;
}

function BoardPage() {
	return (
		<>
			<ViewModeSegments />
			<ViewProbe />
		</>
	);
}

function SignInPage() {
	return (
		<>
			<ViewModeSegments />
			<ViewProbe />
		</>
	);
}

async function renderAt(path: string, stored: AppView) {
	// The stored view is read when the store first reads the atom, so set it before the render.
	window.localStorage.setItem(APP_VIEW_STORAGE_KEY, JSON.stringify(stored));
	const store = createStore();
	const router = buildRouter(path);
	await router.load();
	render(
		<ChakraProvider value={defaultSystem}>
			<JotaiProvider store={store}>
				<RouterProvider router={router} />
			</JotaiProvider>
		</ChakraProvider>,
	);
	return { router };
}

beforeEach(() => {
	window.localStorage.clear();
	// Board and archive scroll the page to the top when they switch; jsdom has no layout to scroll.
	vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	window.localStorage.clear();
});

describe("useCurrentAppView", () => {
	it("is the stored view on the board page", async () => {
		await renderAt("/", "archive");
		expect(await viewText()).toBe("archive");
	});

	it("is none off the board page", async () => {
		await renderAt("/sign-in", "archive");
		expect(await viewText()).toBe("none");
	});
});

describe("the board and archive switch", () => {
	it("switches the view on the board page without leaving it", async () => {
		const { router } = await renderAt("/", "kanban");
		const archive = await screen.findByRole("button", {
			name: nav.archiveView,
		});

		archive.click();

		await waitFor(async () => expect(await viewText()).toBe("archive"));
		expect(router.state.location.pathname).toBe("/");
	});

	it("goes to the board page, and shows that view, from another page", async () => {
		const { router } = await renderAt("/sign-in", "kanban");
		const archive = await screen.findByRole("button", {
			name: nav.archiveView,
		});

		archive.click();

		await waitFor(() => expect(router.state.location.pathname).toBe("/"));
		expect(
			(await screen.findByRole("button", { name: nav.viewBoard })).getAttribute(
				"aria-pressed",
			),
		).toBe("false");
		expect(
			screen
				.getByRole("button", { name: nav.archiveView })
				.getAttribute("aria-pressed"),
		).toBe("true");
	});
});
