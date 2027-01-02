import { Button, Field, Stack } from "@chakra-ui/react";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useState } from "react";
import { resetPassword } from "@/api/auth";
import {
	AuthAlert,
	AuthCard,
	AuthPageLayout,
} from "@/components/ui/auth/AuthPageLayout";
import {
	PasswordInput,
	PasswordStrengthMeter,
} from "@/components/ui/password-input";
import { translations } from "@/i18n/translations";
import type { AuthError } from "@/lib/auth/authErrors";
import {
	authErrorMessage,
	isPasswordTooShort,
	readAuthError,
} from "@/lib/auth/authErrors";
import { validateEmailLinkSearch } from "@/lib/auth/authSearch";
import { applyEmailLinkLanguage } from "@/lib/auth/emailLinkLanguage";
import { authConfigAtom } from "@/utils/jotai/AuthConfig";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { authPageMeta } from "@/utils/siteSeo";

export const Route = createFileRoute("/reset-password")({
	ssr: false,
	validateSearch: validateEmailLinkSearch,
	beforeLoad: ({ context, search }) => applyEmailLinkLanguage(context, search),
	head: () => {
		const t = translations.en;
		return {
			meta: authPageMeta(
				t.common.auth.resetPasswordTitle,
				t.authPages.resetPassword.description,
			),
		};
	},
	component: ResetPasswordPage,
});

function ResetPasswordPage() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;
	const { userId, code } = Route.useSearch();
	// Only for the length hint; the API checks the password either way.
	const config = useAtomValue(authConfigAtom);
	const [password, setPassword] = useState("");
	const [error, setError] = useState<AuthError | null>(null);

	const reset = useMutation({
		mutationFn: () =>
			resetPassword({ userId: userId ?? "", code: code ?? "" }, password),
		onMutate: () => setError(null),
		onError: async (mutationError) =>
			setError(await readAuthError(mutationError)),
	});

	const signInButton = (
		<Button asChild w="full">
			<Link to="/sign-in">{t.signInLink}</Link>
		</Button>
	);

	if (!userId || !code || error?.code === "invalid_link") {
		return (
			<AuthPageLayout>
				<AuthCard
					title={t.resetPassword.invalidLinkTitle}
					description={t.resetPassword.invalidLinkBody}
				>
					<Button asChild w="full">
						<Link to="/forgot-password">{t.resetPassword.requestNewLink}</Link>
					</Button>
				</AuthCard>
			</AuthPageLayout>
		);
	}

	if (reset.isSuccess) {
		return (
			<AuthPageLayout>
				<AuthCard
					title={t.resetPassword.doneTitle}
					description={t.resetPassword.doneBody}
				>
					{signInButton}
				</AuthCard>
			</AuthPageLayout>
		);
	}

	const minLength = config?.minPasswordLength;
	const passwordTooShort =
		error !== null && isPasswordTooShort(error) && minLength !== undefined;

	return (
		<AuthPageLayout>
			<AuthCard
				title={t.resetPassword.title}
				description={t.resetPassword.description}
			>
				<Stack
					as="form"
					gap="4"
					onSubmit={(event) => {
						event.preventDefault();
						reset.mutate();
					}}
				>
					{error && !passwordTooShort ? (
						<AuthAlert status="error">
							{authErrorMessage(error.code, t)}
						</AuthAlert>
					) : null}
					<Field.Root required invalid={passwordTooShort}>
						<Field.Label>{t.newPassword}</Field.Label>
						<PasswordInput
							autoComplete="new-password"
							minLength={minLength}
							maxLength={128}
							value={password}
							onChange={(event) => {
								setPassword(event.currentTarget.value);
								if (passwordTooShort) setError(null);
							}}
						/>
						<PasswordStrengthMeter
							password={password}
							requiredLength={minLength}
						>
							{passwordTooShort ? (
								<Field.ErrorText>
									{t.passwordTooShort(minLength)}
								</Field.ErrorText>
							) : minLength ? (
								<Field.HelperText>{t.passwordHint(minLength)}</Field.HelperText>
							) : null}
						</PasswordStrengthMeter>
					</Field.Root>
					<Button type="submit" w="full" loading={reset.isPending}>
						{t.resetPassword.submit}
					</Button>
				</Stack>
			</AuthCard>
		</AuthPageLayout>
	);
}
