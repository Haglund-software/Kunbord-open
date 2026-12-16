import { createFileRoute } from "@tanstack/react-router";
import { EmailLinkPage } from "@/components/ui/auth/EmailLinkPage";
import { translations } from "@/i18n/translations";
import { validateEmailLinkSearch } from "@/lib/auth/authSearch";
import { authPageMeta } from "@/utils/siteSeo";

export const Route = createFileRoute("/confirm-email")({
	ssr: false,
	validateSearch: validateEmailLinkSearch,
	head: () => {
		const t = translations.en;
		return {
			meta: authPageMeta(
				t.common.auth.confirmEmailTitle,
				t.authPages.confirmEmail.confirming,
			),
		};
	},
	component: ConfirmEmailPage,
});

function ConfirmEmailPage() {
	return <EmailLinkPage kind="confirmEmail" search={Route.useSearch()} />;
}
