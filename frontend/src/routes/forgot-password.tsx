import {
	Button,
	Link as ChakraLink,
	Field,
	Input,
	Stack,
} from "@chakra-ui/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { forgotPassword } from "@/api/auth";
import {
	AuthAlert,
	AuthCard,
	AuthCardFallback,
	AuthPageLayout,
	AuthUnreachableCard,
} from "@/components/ui/auth/AuthPageLayout";
import { translations } from "@/i18n/translations";
import { authErrorMessage, readAuthError } from "@/lib/auth/authErrors";
import { validateLanguageSearch } from "@/lib/auth/authSearch";
import { applyEmailLinkLanguage } from "@/lib/auth/emailLinkLanguage";
import { authConfigQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { authPageMeta } from "@/utils/siteSeo";

export const Route = createFileRoute("/forgot-password")({
	ssr: false,
	validateSearch: validateLanguageSearch,
	beforeLoad: ({ context, search }) => applyEmailLinkLanguage(context, search),
	head: () => {
		const t = translations.en;
		return {
			meta: authPageMeta(
				t.common.auth.forgotPasswordTitle,
				t.authPages.forgotPassword.description,
			),
		};
	},
	component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;
	const configQuery = useQuery(authConfigQuery);
	const [email, setEmail] = useState("");
	const [errorCode, setErrorCode] = useState<string | null>(null);
	const [sentTo, setSentTo] = useState<string | null>(null);

	const send = useMutation({
		mutationFn: (address: string) => forgotPassword(address, locale),
		onMutate: () => setErrorCode(null),
		onSuccess: (_, address) => setSentTo(address),
		onError: async (error) => setErrorCode((await readAuthError(error)).code),
	});

	if (configQuery.isPending) {
		return (
			<AuthPageLayout>
				<AuthCardFallback />
			</AuthPageLayout>
		);
	}
	if (configQuery.isError) {
		return (
			<AuthPageLayout>
				<AuthUnreachableCard
					title={t.forgotPassword.title}
					retrying={configQuery.isFetching}
					onRetry={() => void configQuery.refetch()}
				/>
			</AuthPageLayout>
		);
	}

	const backToSignIn = (
		<ChakraLink asChild fontWeight="medium" color="fg">
			<Link to="/sign-in">{t.forgotPassword.backToSignIn}</Link>
		</ChakraLink>
	);

	if (!configQuery.data.emailEnabled) {
		return (
			<AuthPageLayout>
				<AuthCard
					title={t.forgotPassword.title}
					description={t.forgotPassword.emailDisabled}
					footer={backToSignIn}
				/>
			</AuthPageLayout>
		);
	}

	if (sentTo) {
		return (
			<AuthPageLayout>
				<AuthCard
					title={t.forgotPassword.sentTitle}
					description={t.forgotPassword.sentBody(sentTo)}
					footer={backToSignIn}
				/>
			</AuthPageLayout>
		);
	}

	return (
		<AuthPageLayout>
			<AuthCard
				title={t.forgotPassword.title}
				description={t.forgotPassword.description}
				footer={backToSignIn}
			>
				<Stack
					as="form"
					gap="4"
					onSubmit={(event) => {
						event.preventDefault();
						send.mutate(email.trim());
					}}
				>
					{errorCode ? (
						<AuthAlert status="error">
							{authErrorMessage(errorCode, t)}
						</AuthAlert>
					) : null}
					<Field.Root required>
						<Field.Label>{t.email}</Field.Label>
						<Input
							type="email"
							autoComplete="email"
							maxLength={256}
							value={email}
							onChange={(event) => setEmail(event.currentTarget.value)}
						/>
					</Field.Root>
					<Button type="submit" w="full" loading={send.isPending}>
						{t.forgotPassword.submit}
					</Button>
				</Stack>
			</AuthCard>
		</AuthPageLayout>
	);
}
