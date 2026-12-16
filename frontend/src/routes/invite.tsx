import { createFileRoute, redirect } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { translations } from "@/i18n/translations";
import { ensureSession } from "@/lib/auth/session";
import { LocaleAtom } from "@/utils/jotai/Locale";

interface InviteRouteParams {
	id: string;
	token: string;
}

/**
 * Where invite links point. Signed in, it goes on to joining the workspace; signed out, to sign-up, which can
 * use the invite to create the account (and links to sign-in for someone who has one). Both come back here.
 */
export const Route = createFileRoute("/invite")({
	ssr: false,
	validateSearch: (search: Record<string, unknown>): InviteRouteParams => {
		return {
			id: (search.id as string) || "",
			token: (search.token as string) || "",
		};
	},
	head: () => ({
		meta: [
			{ title: "Kunbord" },
			{ name: "robots", content: "noindex, nofollow" },
		],
	}),
	beforeLoad: async ({ context, search }) => {
		const session = await ensureSession(context.queryClient);
		if (session.signedIn) {
			throw redirect({ to: "/onboarding", search, replace: true });
		}
		throw redirect({
			to: "/sign-up",
			search: { redirect_url: `/invite?${new URLSearchParams({ ...search })}` },
			replace: true,
		});
	},
	component: InviteRouteComponent,
});

/** Shown only for a moment: the route always moves on before it renders. */
function InviteRouteComponent() {
	const locale = useAtomValue(LocaleAtom);
	return (
		<SimpleLoader text={translations[locale].common.signingIn} minH="dvh" />
	);
}
