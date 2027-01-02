import {
	Button,
	Link as ChakraLink,
	Field,
	Input,
	Stack,
} from "@chakra-ui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useState } from "react";
import type { AuthConfig } from "@/api/auth";
import { register, resendConfirmation } from "@/api/auth";
import {
	AuthAlert,
	AuthCard,
	AuthCardFallback,
	AuthPageLayout,
	AuthUnreachableCard,
} from "@/components/ui/auth/AuthPageLayout";
import { GoTo } from "@/components/ui/auth/GoTo";
import {
	PasswordInput,
	PasswordStrengthMeter,
} from "@/components/ui/password-input";
import type { IAuthPages } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { AuthError } from "@/lib/auth/authErrors";
import {
	authErrorMessage,
	isEmailTaken,
	isPasswordTooShort,
	readAuthError,
} from "@/lib/auth/authErrors";
import { inviteInRedirect, safeRedirectPath } from "@/lib/auth/authPaths";
import { validateRedirectSearch } from "@/lib/auth/authSearch";
import { sessionQuery, useAuth } from "@/lib/auth/session";
import { USER_INFO_FIELD_MAX_LENGTH } from "@/lib/types/userInfo";
import { USER_INFO_ERROR_CODES } from "@/lib/userInfoError";
import { authConfigQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { authPageMeta } from "@/utils/siteSeo";

export const Route = createFileRoute("/sign-up")({
	ssr: false,
	validateSearch: validateRedirectSearch,
	head: () => {
		const t = translations.en.common.auth;
		return { meta: authPageMeta(t.signUpTitle, t.signUpDescription) };
	},
	component: SignUpPage,
});

/** Which sign-up this is, from the instance's rules and whether the visitor came from an invite link. */
type SignUpKind = "owner" | "invite" | "open" | "closed" | "inviteRequired";

function signUpKind(config: AuthConfig, hasInvite: boolean): SignUpKind {
	if (config.needsOwner) return "owner";
	if (config.registration === "closed") return "closed";
	if (hasInvite) return "invite";
	return config.registration === "open" ? "open" : "inviteRequired";
}

function SignUpPage() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;
	const { redirect_url } = Route.useSearch();
	const target = safeRedirectPath(redirect_url);
	const invite = inviteInRedirect(target);
	const { isLoaded, isSignedIn } = useAuth();
	// Fresh, so a first visit sees whether the owner account was created meanwhile.
	const configQuery = useQuery({ ...authConfigQuery, staleTime: 0 });
	const [sentTo, setSentTo] = useState<string | null>(null);

	const resend = useMutation({
		mutationFn: (address: string) => resendConfirmation(address, locale),
	});

	if (isSignedIn) return <GoTo href={target} />;
	if (!isLoaded || configQuery.isPending) {
		return (
			<AuthPageLayout>
				<AuthCardFallback />
			</AuthPageLayout>
		);
	}
	// Only without a config: a later check that fails must not clear a form someone is filling in.
	if (configQuery.isLoadingError) {
		return (
			<AuthPageLayout>
				<AuthUnreachableCard
					title={t.signUp.title}
					retrying={configQuery.isFetching}
					onRetry={() => void configQuery.refetch()}
				/>
			</AuthPageLayout>
		);
	}

	const config = configQuery.data;
	const signInFooter = (
		<>
			{t.signUp.haveAccount}{" "}
			<ChakraLink asChild fontWeight="medium" color="fg">
				<Link to="/sign-in" search={{ redirect_url }}>
					{t.signInLink}
				</Link>
			</ChakraLink>
		</>
	);

	if (sentTo) {
		return (
			<AuthPageLayout>
				<AuthCard
					title={t.signUp.checkEmailTitle}
					description={t.signUp.checkEmailBody(sentTo)}
					footer={signInFooter}
				>
					{resend.isSuccess ? (
						<AuthAlert status="success">{t.signUp.resent}</AuthAlert>
					) : (
						<Button
							variant="outline"
							loading={resend.isPending}
							onClick={() => resend.mutate(sentTo)}
						>
							{t.signUp.resend}
						</Button>
					)}
				</AuthCard>
			</AuthPageLayout>
		);
	}

	const kind = signUpKind(config, invite !== null);
	const isRefused = kind === "closed" || kind === "inviteRequired";
	// Dev mode always shows the form, to work on it. The API still refuses the sign-up.
	if (isRefused && !import.meta.env.DEV) {
		return (
			<AuthPageLayout>
				<AuthCard
					title={
						kind === "closed"
							? t.signUp.closedTitle
							: t.signUp.inviteRequiredTitle
					}
					description={
						kind === "closed"
							? t.signUp.closedBody
							: t.signUp.inviteRequiredBody
					}
					footer={signInFooter}
				/>
			</AuthPageLayout>
		);
	}

	const heading = {
		owner: {
			title: t.signUp.ownerTitle,
			description: t.signUp.ownerDescription,
		},
		invite: {
			title: t.signUp.inviteTitle,
			description: t.signUp.inviteDescription,
		},
		open: { title: t.signUp.title, description: t.signUp.description },
	}[isRefused ? "open" : kind];

	return (
		<AuthPageLayout>
			<AuthCard
				title={heading.title}
				description={heading.description}
				footer={kind === "owner" ? null : signInFooter}
			>
				<SignUpForm
					config={config}
					invite={invite}
					onConfirmationRequired={setSentTo}
				/>
			</AuthCard>
		</AuthPageLayout>
	);
}

function SignUpForm({
	config,
	invite,
	onConfirmationRequired,
}: {
	config: AuthConfig;
	invite: ReturnType<typeof inviteInRedirect>;
	/** The account waits for the link sent to `email`; otherwise the page sees that the visitor is signed in. */
	onConfirmationRequired: (email: string) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;
	const profileT = translations[locale].settings.profile;
	const queryClient = useQueryClient();
	const [username, setUsername] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<AuthError | null>(null);
	const [usernameError, setUsernameError] = useState<string | null>(null);

	const signUp = useMutation({
		mutationFn: () =>
			register({
				email: email.trim(),
				password,
				username: username.trim(),
				language: locale,
				...invite,
			}),
		onMutate: () => {
			setError(null);
			setUsernameError(null);
		},
		onSuccess: async (result) => {
			void queryClient.invalidateQueries({
				queryKey: authConfigQuery.queryKey,
			});
			if (result.emailConfirmationRequired) {
				onConfirmationRequired(email.trim());
				return;
			}
			// Signed in: the page re-renders and goes on to `redirect_url`.
			await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
		},
		onError: async (mutationError) => {
			const authError = await readAuthError(mutationError);
			if (authError.code === USER_INFO_ERROR_CODES.USERNAME_TAKEN) {
				setUsernameError(profileT.usernameTaken);
				return;
			}
			if (authError.code === USER_INFO_ERROR_CODES.INVALID_USERNAME) {
				setUsernameError(profileT.usernameRequired);
				return;
			}
			setError(authError);
		},
	});
	const passwordTooShort = error !== null && isPasswordTooShort(error);

	return (
		<Stack
			as="form"
			gap="4"
			onSubmit={(event) => {
				event.preventDefault();
				if (username.trim().length === 0) {
					setUsernameError(profileT.usernameRequired);
					return;
				}
				signUp.mutate();
			}}
		>
			{error && !passwordTooShort ? (
				<AuthAlert status="error">{signUpErrorMessage(error, t)}</AuthAlert>
			) : null}

			<Field.Root required invalid={usernameError !== null}>
				<Field.Label>{profileT.usernameLabel}</Field.Label>
				{/* Password managers save the email as the login, so nothing here may say "username". */}
				<Input
					name="displayName"
					autoComplete="nickname"
					maxLength={USER_INFO_FIELD_MAX_LENGTH}
					value={username}
					onChange={(event) => {
						setUsername(event.currentTarget.value);
						if (usernameError) setUsernameError(null);
					}}
				/>
				{usernameError ? (
					<Field.ErrorText>{usernameError}</Field.ErrorText>
				) : (
					<Field.HelperText>{profileT.usernameHelper}</Field.HelperText>
				)}
			</Field.Root>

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

			<Field.Root required invalid={passwordTooShort}>
				<Field.Label>{t.password}</Field.Label>
				<PasswordInput
					name="password"
					autoComplete="new-password"
					minLength={config.minPasswordLength}
					maxLength={128}
					value={password}
					onChange={(event) => {
						setPassword(event.currentTarget.value);
						if (passwordTooShort) setError(null);
					}}
				/>
				<PasswordStrengthMeter
					password={password}
					requiredLength={config.minPasswordLength}
				>
					{passwordTooShort ? (
						<Field.ErrorText>
							{t.passwordTooShort(config.minPasswordLength)}
						</Field.ErrorText>
					) : (
						<Field.HelperText>
							{t.passwordHint(config.minPasswordLength)}
						</Field.HelperText>
					)}
				</PasswordStrengthMeter>
			</Field.Root>

			<Button type="submit" w="full" loading={signUp.isPending}>
				{t.signUp.submit}
			</Button>
		</Stack>
	);
}

function signUpErrorMessage(error: AuthError, t: IAuthPages): string {
	if (isEmailTaken(error)) return t.signUp.emailTaken;
	switch (error.code) {
		case "invite_invalid":
			return t.signUp.inviteInvalid;
		case "invite_required":
			return t.signUp.inviteRequiredBody;
		case "registration_closed":
			return t.signUp.closedBody;
		case "registration_failed":
			return t.checkFields;
		default:
			return authErrorMessage(error.code, t);
	}
}
