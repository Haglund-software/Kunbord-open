import { createFileRoute, redirect } from "@tanstack/react-router";
import { storeAppView } from "@/utils/jotai/PrivateBoards";

// Deep links only: the archive is a view of the board page, so this stores that view and goes there.
export const Route = createFileRoute("/_app/archive/")({
	beforeLoad: () => {
		storeAppView("archive");
		throw redirect({ to: "/", replace: true });
	},
});
