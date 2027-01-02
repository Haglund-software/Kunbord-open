import {
	Button,
	Link as ChakraLink,
	Field,
	HStack,
	Input,
	Stack,
	Text,
} from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { login, resendConfirmation } from "@/api/auth";
import {
	AuthAlert,
	AuthCard,
	AuthCardFallback,
	AuthPageLayout,
} from "@/components/ui/auth/AuthPageLayout";
import { GoTo } from "@/components/ui/auth/GoTo";
import { PasswordInput } from "@/components/ui/password-input";
import type { IAuthPages } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import { authErrorMessage, readAuthError } from "@/lib/auth/authErrors";
import { safeRedirectPath } from "@/lib/auth/authPaths";
import { validateRedirectSearch } from "@/lib/auth/authSearch";
import { sessionQuery, useAuth } from "@/lib/auth/session";
import { authConfigAtom, emailEnabledAtom } from "@/utils/jotai/AuthConfig";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { authPageMeta } from "@/utils/siteSeo";

export const Route = createFileRoute("/sign-in")({
	ssr: false,
	validateSearch: validateRedirectSearch,
	head: () => {
		const t = translations.en.common.auth;
		return { meta: authPageMeta(t.signInTitle, t.signInDescription) };
	},
	component: SignInPage,
});

function SignInPage() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;
	const { redirect_url } = Route.useSearch();
	const { isLoaded, isSignedIn } = useAuth();
	const queryClient = useQueryClient();
	const config = useAtomValue(authConfigAtom);
	const emailEnabled = useAtomValue(emailEnabledAtom);
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [errorCode, setErrorCode] = useState<string | null>(null);

	const signIn = useMutation({
		mutationFn: () => login({ email: email.trim(), password }),
		onMutate: () => setErrorCode(null),
		// Signed in: the page re-renders and goes on to `redirect_url`.
		onSuccess: (session) =>
			queryClient.setQueryData(sessionQuery.queryKey, session),
		onError: async (error) => setErrorCode((await readAuthError(error)).code),
	});
	const resend = useMutation({
		mutationFn: () => resendConfirmation(email.trim(), locale),
	});

	if (isSignedIn) {
		return <GoTo href={safeRedirectPath(redirect_url)} />;
	}
	if (!isLoaded) {
		return (
			<AuthPageLayout>
				<AuthCardFallback />
			</AuthPageLayout>
		);
	}

	const canSignUp = config?.needsOwner || config?.registration !== "closed";

	return (
		<AuthPageLayout>
			<AuthCard
				title={t.signIn.title}
				description={t.signIn.description}
				footer={
					canSignUp ? (
						<>
							{t.signIn.noAccount}{" "}
							<ChakraLink asChild fontWeight="medium" color="fg">
								<Link to="/sign-up" search={{ redirect_url }}>
									{t.signIn.signUpLink}
								</Link>
							</ChakraLink>
						</>
					) : null
				}
			>
				<Stack
					as="form"
					gap="4"
					onSubmit={(event) => {
						event.preventDefault();
						signIn.mutate();
					}}
				>
					{errorCode ? (
						<AuthAlert status="error">
							<Text>{signInErrorMessage(errorCode, t)}</Text>
							{errorCode === "email_not_confirmed" && emailEnabled ? (
								resend.isSuccess ? (
									<Text mt="1">{t.signIn.confirmationResent}</Text>
								) : (
									<Button
										mt="2"
										size="xs"
										variant="outline"
										loading={resend.isPending}
										onClick={() => resend.mutate()}
									>
										{t.signIn.resendConfirmation}
									</Button>
								)
							) : null}
						</AuthAlert>
					) : null}

					<Field.Root required>
						<Field.Label>{t.email}</Field.Label>
						<Input
							type="email"
							name="email"
							autoComplete="username"
							maxLength={256}
							value={email}
							onChange={(event) => setEmail(event.currentTarget.value)}
						/>
					</Field.Root>

					<Field.Root required>
						<HStack justify="space-between" w="full">
							<Field.Label>{t.password}</Field.Label>
							{emailEnabled ? (
								<ChakraLink asChild fontSize="sm" color="fg.muted">
									<Link to="/forgot-password">{t.signIn.forgotPassword}</Link>
								</ChakraLink>
							) : null}
						</HStack>
						<PasswordInput
							name="password"
							autoComplete="current-password"
							maxLength={128}
							value={password}
							onChange={(event) => setPassword(event.currentTarget.value)}
						/>
					</Field.Root>

					<Button type="submit" w="full" loading={signIn.isPending}>
						{t.signIn.submit}
					</Button>
				</Stack>
			</AuthCard>
		</AuthPageLayout>
	);
}

function signInErrorMessage(code: string, t: IAuthPages): string {
	switch (code) {
		case "invalid_credentials":
			return t.signIn.invalidCredentials;
		case "email_not_confirmed":
			return t.signIn.emailNotConfirmed;
		default:
			return authErrorMessage(code, t);
	}
}
