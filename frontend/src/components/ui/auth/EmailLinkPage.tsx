import { Button } from "@chakra-ui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import type { EmailLink } from "@/api/auth";
import { confirmEmail, confirmEmailChange } from "@/api/auth";
import {
	AuthAlert,
	AuthCard,
	AuthCardFallback,
	AuthPageLayout,
	AuthUnreachableCard,
} from "@/components/ui/auth/AuthPageLayout";
import { translations } from "@/i18n/translations";
import type { EmailLinkSearch } from "@/lib/auth/authSearch";
import { sessionQuery, useAuth } from "@/lib/auth/session";
import { queryKeys } from "@/queries/keys";
import { LocaleAtom } from "@/utils/jotai/Locale";

type EmailLinkKind = "confirmEmail" | "confirmEmailChange";

const sendLink: Record<EmailLinkKind, (link: EmailLink) => Promise<void>> = {
	confirmEmail,
	confirmEmailChange,
};

/**
 * Uses the link as soon as the page opens. It runs as a query, so it is sent once even when the page renders
 * again, and it is never sent from the server, which has no session cookie to keep signed in.
 */
export function EmailLinkPage({
	kind,
	search,
}: {
	kind: EmailLinkKind;
	search: EmailLinkSearch;
}) {
	const locale = useAtomValue(LocaleAtom);
	const tPages = translations[locale].authPages;
	const t = tPages[kind];
	const queryClient = useQueryClient();
	const { isSignedIn } = useAuth();
	const { userId, code } = search;
	const hasLink = Boolean(userId && code);

	const result = useQuery({
		queryKey: queryKeys.emailLink(kind, `${userId}:${code}`),
		queryFn: async () => {
			await sendLink[kind]({ userId: userId ?? "", code: code ?? "" });
			// The session shows the email and whether it is confirmed.
			await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
			return true;
		},
		enabled: hasLink && typeof window !== "undefined",
		retry: false,
		staleTime: Infinity,
	});

	const status = result.error
		? isHTTPError(result.error)
			? result.error.response.status
			: 0
		: null;

	if (!hasLink || status === 400) {
		return (
			<AuthPageLayout>
				<AuthCard title={t.invalidLinkTitle} description={t.invalidLinkBody}>
					<NextButton signedIn={isSignedIn === true} />
				</AuthCard>
			</AuthPageLayout>
		);
	}
	if (kind === "confirmEmailChange" && status === 409) {
		return (
			<AuthPageLayout>
				<AuthCard title={t.invalidLinkTitle}>
					<AuthAlert status="error">
						{tPages.confirmEmailChange.emailTaken}
					</AuthAlert>
					<NextButton signedIn={isSignedIn === true} />
				</AuthCard>
			</AuthPageLayout>
		);
	}
	if (result.isError) {
		return (
			<AuthPageLayout>
				<AuthUnreachableCard
					title={t.confirming}
					retrying={result.isFetching}
					onRetry={() => void result.refetch()}
				/>
			</AuthPageLayout>
		);
	}
	if (!result.isSuccess) {
		return (
			<AuthPageLayout>
				<AuthCardFallback text={t.confirming} />
			</AuthPageLayout>
		);
	}

	return (
		<AuthPageLayout>
			<AuthCard title={t.doneTitle} description={t.doneBody}>
				<NextButton signedIn={isSignedIn === true} />
			</AuthCard>
		</AuthPageLayout>
	);
}

/** On into the app when signed in, else to sign-in. */
function NextButton({ signedIn }: { signedIn: boolean }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;

	return (
		<Button asChild w="full">
			{signedIn ? (
				<Link to="/">{t.confirmEmail.openApp}</Link>
			) : (
				<Link to="/sign-in">{t.signInLink}</Link>
			)}
		</Button>
	);
}
