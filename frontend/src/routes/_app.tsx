import { createFileRoute, Outlet } from "@tanstack/react-router";
import { NewItemDialogHost } from "@/components/item/NewItemDialogHost";
import { SettingsMenuOverlayViewport } from "@/components/settings/SettingsMenuOverlayViewport";
import { RedirectToSignInPage } from "@/components/ui/auth/RedirectToSignInPage";
import { AppShell } from "@/components/ui/common/AppShell";
import { PrivacyConsent } from "@/components/ui/legal/PrivacyConsent";
import { requireSession } from "@/lib/auth/guards";
import { useAuth } from "@/lib/auth/session";
import { WorkspaceHubProvider } from "@/lib/signalr/WorkspaceHubProvider";
import { useWorkspaceSelection } from "@/lib/workspace/selectedWorkspace";
import appCss from "@/styles/app.css?url";

/**
 * The signed-in app: the board at `/` and the archive at `/archive`. Everything under this pathless layout needs a
 * session and shares the app frame. Sign-in and the other public pages are routes of their own, outside it.
 */
export const Route = createFileRoute("/_app")({
	ssr: false,
	head: () => ({
		links: [{ rel: "stylesheet", href: appCss }],
	}),
	beforeLoad: ({ context, location }) => requireSession(context, location),
	component: AppLayout,
});

function AppLayout() {
	useWorkspaceSelection();
	const { isLoaded, isSignedIn } = useAuth();

	// The guard ran on the way in; this covers a session that ends while the app is open.
	if (isLoaded && !isSignedIn) return <RedirectToSignInPage />;

	return (
		<WorkspaceHubProvider>
			<PrivacyConsent />

			<AppShell>
				<Outlet />

				<SettingsMenuOverlayViewport />
				<NewItemDialogHost />
			</AppShell>
		</WorkspaceHubProvider>
	);
}
