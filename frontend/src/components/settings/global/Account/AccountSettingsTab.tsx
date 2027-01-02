import {
	Badge,
	Box,
	Button,
	Field,
	HStack,
	Input,
	Stack,
	Text,
} from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import {
	changeEmail,
	changePassword,
	resendOwnConfirmation,
	revealEmail,
} from "@/api/auth";
import { DeleteAccountSection } from "@/components/settings/global/Account/DeleteAccountSection";
import { closeSettingsMenu } from "@/components/settings/SettingsMenuOverlayViewport";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import { AuthAlert } from "@/components/ui/auth/AuthPageLayout";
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
import { sessionQuery, useAuth, useSignOut } from "@/lib/auth/session";
import { authConfigAtom, emailEnabledAtom } from "@/utils/jotai/AuthConfig";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** The email and password the user signs in with, sign out, and deleting the account. */
export function AccountSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.account;
	const signOut = useSignOut();
	const { userId } = useAuth();

	return (
		<SettingsWorkspacePage title={t.title} description={t.description}>
			<Stack gap="4">
				<HStack justify="flex-end">
					<Button
						size="sm"
						variant="outline"
						onClick={async () => {
							await closeSettingsMenu();
							await signOut();
						}}
					>
						<LogOut />
						{t.signOut}
					</Button>
				</HStack>
				{/* Per account, so a revealed address never stays on screen for the next one. */}
				<EmailSection key={userId} />
				<PasswordSection />
				<DeleteAccountSection />
			</Stack>
		</SettingsWorkspacePage>
	);
}

function AccountSection({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<Stack
			as="section"
			gap="3"
			borderWidth="1px"
			borderColor="border"
			rounded="md"
			p="4"
		>
			<Text fontWeight="semibold">{title}</Text>
			{children}
		</Stack>
	);
}

function EmailSection() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.account;
	const queryClient = useQueryClient();
	const { session } = useAuth();
	const emailEnabled = useAtomValue(emailEnabledAtom);
	const [newEmail, setNewEmail] = useState("");
	const [password, setPassword] = useState("");
	const [errorCode, setErrorCode] = useState<string | null>(null);
	const [done, setDone] = useState<string | null>(null);
	const [revealErrorCode, setRevealErrorCode] = useState<string | null>(null);

	// Only this component holds the whole address: `gcTime` 0 drops it from the cache once hidden or closed.
	const reveal = useMutation({
		mutationFn: (_maskedEmail: string | null | undefined) => revealEmail(),
		gcTime: 0,
		onMutate: () => setRevealErrorCode(null),
		onError: async (error) =>
			setRevealErrorCode((await readAuthError(error)).code),
	});
	const change = useMutation({
		mutationFn: (address: string) =>
			changeEmail({ newEmail: address, password, language: locale }),
		onMutate: () => {
			setErrorCode(null);
			setDone(null);
		},
		onSuccess: async ({ confirmationSent }, address) => {
			setDone(
				confirmationSent
					? t.email.confirmationSent(address)
					: t.email.changed(address),
			);
			setNewEmail("");
			setPassword("");
			if (!confirmationSent) {
				reveal.reset();
				await queryClient.invalidateQueries({
					queryKey: sessionQuery.queryKey,
				});
			}
		},
		onError: async (error) => setErrorCode((await readAuthError(error)).code),
	});
	const resend = useMutation({
		mutationFn: () => resendOwnConfirmation(locale),
	});

	const maskedEmail = session?.maskedEmail;
	// Only while the mask is the one it was revealed for: a change confirmed in another tab makes it the old address.
	const revealedEmail =
		reveal.variables === maskedEmail ? reveal.data : undefined;
	const unconfirmed = session?.signedIn === true && !session.emailConfirmed;

	return (
		<AccountSection title={t.email.title}>
			<Box>
				<Text fontSize="sm" color="fg.muted">
					{t.email.current}
				</Text>
				<HStack gap="2" wrap="wrap">
					<Text aria-live="polite" fontWeight="medium" wordBreak="break-all">
						{revealedEmail ?? maskedEmail}
					</Text>
					{unconfirmed ? (
						<Badge colorPalette="orange">{t.email.unconfirmed}</Badge>
					) : null}
					{/* Not `loading`: that disables the button, which drops keyboard focus from it. */}
					<Button
						variant="plain"
						size="xs"
						h="auto"
						px="0"
						textDecoration="underline"
						aria-disabled={reveal.isPending}
						onClick={() => {
							if (reveal.isPending) return;
							if (revealedEmail) reveal.reset();
							else reveal.mutate(maskedEmail);
						}}
					>
						{revealedEmail ? t.email.hide : t.email.reveal}
					</Button>
				</HStack>
				{revealErrorCode ? (
					<AuthAlert status="error">
						{authErrorMessage(revealErrorCode, translations[locale].authPages)}
					</AuthAlert>
				) : null}
				{unconfirmed && emailEnabled ? (
					resend.isSuccess ? (
						<Text fontSize="sm" color="fg.muted" mt="1">
							{t.email.confirmationResent}
						</Text>
					) : (
						<Button
							mt="2"
							size="xs"
							variant="outline"
							loading={resend.isPending}
							onClick={() => resend.mutate()}
						>
							{t.email.resendConfirmation}
						</Button>
					)
				) : null}
			</Box>

			<Stack
				as="form"
				gap="3"
				maxW={{ md: "sm" }}
				onSubmit={(event) => {
					event.preventDefault();
					change.mutate(newEmail.trim());
				}}
			>
				{errorCode ? (
					<AuthAlert status="error">
						{emailErrorMessage(errorCode, locale)}
					</AuthAlert>
				) : null}
				{done ? <AuthAlert status="success">{done}</AuthAlert> : null}
				<Field.Root required>
					<Field.Label>{t.email.newEmail}</Field.Label>
					<Input
						type="email"
						autoComplete="email"
						maxLength={256}
						value={newEmail}
						onChange={(event) => setNewEmail(event.currentTarget.value)}
					/>
				</Field.Root>
				<Field.Root required>
					<Field.Label>{t.email.password}</Field.Label>
					<PasswordInput
						autoComplete="current-password"
						maxLength={128}
						value={password}
						onChange={(event) => setPassword(event.currentTarget.value)}
					/>
				</Field.Root>
				<Button
					type="submit"
					size="sm"
					alignSelf="start"
					loading={change.isPending}
				>
					{t.email.submit}
				</Button>
			</Stack>
		</AccountSection>
	);
}

function emailErrorMessage(
	code: string,
	locale: keyof typeof translations,
): string {
	const t = translations[locale].settings.account;
	switch (code) {
		case "wrong_password":
			return t.wrongPassword;
		case "email_unchanged":
			return t.email.unchanged;
		case "email_taken":
			return t.email.taken;
		case "email_change_failed":
		case "invalid_request":
			return t.email.invalid;
		default:
			return authErrorMessage(code, translations[locale].authPages);
	}
}

function PasswordSection() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.account;
	const tPages = translations[locale].authPages;
	const config = useAtomValue(authConfigAtom);
	const [current, setCurrent] = useState("");
	const [next, setNext] = useState("");
	const [error, setError] = useState<AuthError | null>(null);

	const change = useMutation({
		mutationFn: () => changePassword(current, next),
		onMutate: () => setError(null),
		onSuccess: () => {
			setCurrent("");
			setNext("");
		},
		onError: async (mutationError) =>
			setError(await readAuthError(mutationError)),
	});

	const minLength = config?.minPasswordLength;
	const tooShort =
		error !== null && isPasswordTooShort(error) && minLength !== undefined;

	return (
		<AccountSection title={t.password.title}>
			<Stack
				as="form"
				gap="3"
				maxW={{ md: "sm" }}
				onSubmit={(event) => {
					event.preventDefault();
					change.mutate();
				}}
			>
				{error && !tooShort ? (
					<AuthAlert status="error">
						{error.code === "wrong_password"
							? t.wrongPassword
							: authErrorMessage(error.code, tPages)}
					</AuthAlert>
				) : null}
				{change.isSuccess ? (
					<AuthAlert status="success">{t.password.changed}</AuthAlert>
				) : null}
				<Field.Root required>
					<Field.Label>{t.password.current}</Field.Label>
					<PasswordInput
						autoComplete="current-password"
						maxLength={128}
						value={current}
						onChange={(event) => setCurrent(event.currentTarget.value)}
					/>
				</Field.Root>
				<Field.Root required invalid={tooShort}>
					<Field.Label>{t.password.new}</Field.Label>
					<PasswordInput
						autoComplete="new-password"
						minLength={minLength}
						maxLength={128}
						value={next}
						onChange={(event) => {
							setNext(event.currentTarget.value);
							if (tooShort) setError(null);
						}}
					/>
					<PasswordStrengthMeter password={next} requiredLength={minLength}>
						{tooShort ? (
							<Field.ErrorText>
								{tPages.passwordTooShort(minLength)}
							</Field.ErrorText>
						) : minLength ? (
							<Field.HelperText>
								{tPages.passwordHint(minLength)}
							</Field.HelperText>
						) : null}
					</PasswordStrengthMeter>
				</Field.Root>
				<Button
					type="submit"
					size="sm"
					alignSelf="start"
					loading={change.isPending}
				>
					{t.password.submit}
				</Button>
			</Stack>
		</AccountSection>
	);
}
