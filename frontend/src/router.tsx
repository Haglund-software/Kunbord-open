import { notifyManager, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { createStore } from "jotai";
import { setUnauthorizedHandler } from "./api/client";
import { DefaultError } from "./components/ui/common/DefaultError";
import { NotFoundComponent } from "./components/ui/common/NotFound";
import { SimpleLoader } from "./components/ui/common/SimpleLoader";
import { translations } from "./i18n/translations";
import { markSignedOut } from "./lib/auth/session";
import { routeTree } from "./routeTree.gen";

// Render cache writes before the next frame. With the default setTimeout,
// a drag and drop paints the old order once before the move shows.
// Tested in production: it must stay active.
notifyManager.setScheduler(queueMicrotask);

// Create a new router instance
export const getRouter = () => {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: {
				gcTime: 5 * 60 * 1000,
			},
		},
	});

	// The app's Jotai store. RootComponent provides it; the language in it follows the signed-in user's preference.
	const store = createStore();

	// A 401 means the session ended elsewhere (signed out in another tab, expired, password changed): the
	// signed-in pages see the browser signed out and send the visitor to sign-in.
	if (typeof window !== "undefined") {
		setUnauthorizedHandler(() => markSignedOut(queryClient));
	}

	const router = createRouter({
		defaultPendingComponent: () =>
			SimpleLoader({
				text: translations.en.common.loadingApp,
				minH: "dvh",
			}),
		defaultErrorComponent: DefaultError,
		defaultNotFoundComponent: NotFoundComponent,
		routeTree,
		defaultPreload: "intent",
		context: {
			queryClient,
			store,
		},
	});

	setupRouterSsrQueryIntegration({
		router,
		queryClient,
	});
	return router;
};
