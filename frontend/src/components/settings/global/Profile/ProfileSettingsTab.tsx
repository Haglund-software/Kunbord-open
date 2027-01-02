import {
	Box,
	Button,
	Field,
	HStack,
	Icon,
	Input,
	SimpleGrid,
	Span,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { AtSign, Eye, Palette } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { toaster } from "@/components/ui/common/toaster";
import { CustomColorSwatch } from "@/components/ui/settings/CustomColorSwatch";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import type { UserInfo } from "@/lib/types/userInfo";
import { USER_INFO_FIELD_MAX_LENGTH } from "@/lib/types/userInfo";
import { getUserInfoSaveErrorKind } from "@/lib/userInfoError";
import { updateUserInfoMutation, userInfoQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

function ProfileCharCount({ value }: { value: string }) {
	return (
		<Field.HelperText>
			<Span color="fg.muted" textStyle="xs">
				{value.length} / {USER_INFO_FIELD_MAX_LENGTH}
			</Span>
		</Field.HelperText>
	);
}

function ProfileFieldLabel({
	icon,
	children,
	required,
}: {
	icon: ReactNode;
	children: ReactNode;
	required?: boolean;
}) {
	return (
		<Field.Label>
			<Icon size="sm" color="fg.muted">
				{icon}
			</Icon>
			{children}
			{required ? <Field.RequiredIndicator /> : null}
		</Field.Label>
	);
}

function ProfileForm({ userInfo }: { userInfo: UserInfo | undefined }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.profile;
	const queryClient = useQueryClient();
	const [username, setUsername] = useState(
		(userInfo?.username ?? "").slice(0, USER_INFO_FIELD_MAX_LENGTH),
	);

	const boardColors = STATIC_BOARD_COLORS;
	const savedColorId = userInfo?.avatarColor?.id ?? "";
	const [selectedColor, setSelectedColor] = useState(savedColorId);

	const [usernameError, setUsernameError] = useState<string | null>(null);
	const userInfoMutation = updateUserInfoMutation(queryClient);
	const mutation = useMutation({
		...userInfoMutation,
		onSuccess: async (...args) => {
			await userInfoMutation.onSuccess?.(...args);
			toaster.create({
				title: t.saved,
				type: "success",
				closable: true,
			});
		},
		onError: async (mutationError) => {
			const kind = await getUserInfoSaveErrorKind(mutationError);

			if (kind === "invalid_username") {
				setUsernameError(t.usernameRequired);
				return;
			}

			if (kind === "username_taken") {
				setUsernameError(t.usernameTaken);
				return;
			}

			toaster.create({
				title: t.saveFailed,
				description: t.tryAgain,
				type: "error",
				closable: true,
			});
		},
		retry: 0,
	});

	const trimmedUsername = username.trim();

	const hasChanges =
		trimmedUsername !== (userInfo?.username ?? "").trim() ||
		selectedColor !== savedColorId;
	const usernameEmpty = trimmedUsername.length === 0;
	const usernameInvalid = Boolean(usernameError);
	const usernameTaken = usernameError === t.usernameTaken;
	const canSave = !mutation.isPending && hasChanges;

	function handleSave() {
		if (!hasChanges) return;
		if (usernameEmpty) {
			setUsernameError(t.usernameRequired);
			return;
		}
		setUsernameError(null);
		mutation.mutate({
			username: trimmedUsername,
			avatarColorId: selectedColor || null,
		});
	}

	return (
		<PreferenceCard title={t.sectionTitle}>
			<Box
				as="form"
				w="full"
				onSubmit={(e) => {
					e.preventDefault();
					handleSave();
				}}
			>
				<VStack align="stretch" gap="4" maxW={{ md: "sm" }} w="full">
					<Field.Root required invalid={usernameInvalid}>
						<ProfileFieldLabel icon={<AtSign />} required>
							{t.usernameLabel}
						</ProfileFieldLabel>
						<Input
							value={username}
							maxLength={USER_INFO_FIELD_MAX_LENGTH}
							name="displayName"
							autoComplete="nickname"
							disabled={mutation.isPending}
							onChange={(e) => {
								setUsername(e.currentTarget.value);
								if (usernameError) setUsernameError(null);
							}}
						/>
						<ProfileCharCount value={username} />
						{usernameInvalid ? (
							<>
								<Field.ErrorText>{usernameError}</Field.ErrorText>
								{usernameTaken ? (
									<Field.HelperText color="fg.muted">
										{t.usernameTakenDescription}
									</Field.HelperText>
								) : null}
							</>
						) : (
							<Field.HelperText color="fg.muted">
								{t.usernameHelper}
							</Field.HelperText>
						)}
					</Field.Root>

					<Field.Root disabled={mutation.isPending}>
						<ProfileFieldLabel icon={<Palette />}>
							{t.colorLabel}
						</ProfileFieldLabel>
						<SimpleGrid gap={2} columns={{ base: 2, sm: 3 }}>
							{boardColors.map((color) => (
								<CustomColorSwatch
									isActive={color.id === selectedColor}
									// The picked colour isn't in use until it is saved, and the save button shows whether it is.
									showActiveBadge={false}
									key={color.id}
									color={color}
									onSelect={() => setSelectedColor(color.id)}
								/>
							))}
						</SimpleGrid>

						<Field.HelperText color="fg.muted">
							{t.colorHelper}
						</Field.HelperText>
					</Field.Root>

					<VStack align="start" gap="1">
						<Text
							fontSize="sm"
							color="fg.muted"
							display="inline-flex"
							alignItems="center"
							gap="1.5"
						>
							<Icon size="sm" color="fg.muted">
								<Eye />
							</Icon>
							{t.previewLabel}
						</Text>
						<HStack my="3">
							<CollaboratorAvatar
								hexCode={
									selectedColor
										? boardColors.find((c) => c.id === selectedColor)?.hexCode
										: undefined
								}
								name={trimmedUsername || t.previewEmpty}
								avatarUrl={undefined}
								size="sm"
							/>
							<Text fontSize="md" fontWeight="medium" lineClamp={1} minW={0}>
								{trimmedUsername || t.previewEmpty}
							</Text>
						</HStack>
					</VStack>

					<Button
						type="submit"
						w={{ base: "full", sm: "auto" }}
						alignSelf={{ sm: "flex-start" }}
						disabled={!canSave}
						loading={mutation.isPending}
					>
						{t.save}
					</Button>
				</VStack>
			</Box>
		</PreferenceCard>
	);
}

export function ProfileSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.profile;
	const { data: userInfo, isPending, isError } = useQuery(userInfoQuery(true));

	return (
		<SettingsWorkspacePage title={t.title} description={t.description}>
			{isPending ? (
				<Text color="fg.muted">{t.loading}</Text>
			) : isError ? (
				<Text color="fg.muted">{t.loadFailed}</Text>
			) : (
				<ProfileForm userInfo={userInfo} />
			)}
		</SettingsWorkspacePage>
	);
}
