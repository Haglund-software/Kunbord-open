import {
	Badge,
	Button,
	createListCollection,
	HStack,
	Portal,
	Select,
	Stack,
	Text,
} from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { requestSettingsTab } from "@/components/settings/settingsNavConfig";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import type {
	EmailInterval,
	WorkspaceEmailNotifications,
} from "@/lib/types/workspaceAccess";
import { EMAIL_INTERVALS } from "@/lib/types/workspaceAccess";
import { authConfigQuery, emailNotificationsQuery } from "@/queries";
import { useEmailNotificationsMutation } from "@/utils/hooks/useEmailNotificationsMutation";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Where the emails go. The address is changed, and its confirmation link sent again, in the Account tab. */
function EmailAddressLine() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings;
	const { session } = useAuth();

	if (!session?.signedIn) return null;

	return (
		<HStack gap="2" wrap="wrap" fontSize="sm">
			<Text>
				{t.userPreferences.emailNotifications.sentTo}{" "}
				<Text as="span" fontWeight="medium" wordBreak="break-all">
					{session.email}
				</Text>
			</Text>
			{session.emailConfirmed ? null : (
				<Badge colorPalette="orange">{t.account.email.unconfirmed}</Badge>
			)}
			<Button
				variant="plain"
				size="xs"
				h="auto"
				px="0"
				textDecoration="underline"
				onClick={() => requestSettingsTab("account")}
			>
				{t.account.email.submit}
			</Button>
		</HStack>
	);
}

/** One workspace and its select, which saves on change. */
function EmailIntervalRow({
	workspace,
}: {
	workspace: WorkspaceEmailNotifications;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences.emailNotifications;
	const mutation = useEmailNotificationsMutation(workspace.workspaceId);
	const collection = createListCollection<{
		value: EmailInterval;
		label: string;
	}>({
		items: EMAIL_INTERVALS.map((interval) => ({
			value: interval,
			label: t.intervals[interval],
		})),
	});

	return (
		<HStack justify="space-between" gap="4">
			<Text fontSize="sm" fontWeight="medium" minW="0" overflowWrap="anywhere">
				{workspace.workspaceName}
			</Text>
			<Select.Root
				collection={collection}
				size="sm"
				w="40"
				flexShrink={0}
				disabled={mutation.isPending}
				value={[workspace.interval]}
				onValueChange={(details) => {
					const next = details.items[0]?.value;
					if (next && next !== workspace.interval) mutation.mutate(next);
				}}
			>
				<Select.HiddenSelect />
				<Select.Control>
					<Select.Trigger
						aria-label={t.selectAriaLabel(workspace.workspaceName)}
					>
						<Select.ValueText />
					</Select.Trigger>
					<Select.IndicatorGroup>
						<Select.Indicator />
					</Select.IndicatorGroup>
				</Select.Control>
				<Portal>
					<Select.Positioner>
						<Select.Content>
							{collection.items.map((item) => (
								<Select.Item item={item} key={item.value}>
									{item.label}
									<Select.ItemIndicator />
								</Select.Item>
							))}
						</Select.Content>
					</Select.Positioner>
				</Portal>
			</Select.Root>
		</HStack>
	);
}

/**
 * How often the signed-in user is emailed about new notifications, per shared workspace. Hidden when this Kunbord
 * cannot send email.
 */
export function EmailNotificationsCard() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences.emailNotifications;
	const { data: config } = useQuery(authConfigQuery);
	const emailEnabled = config?.emailEnabled === true;
	const { data: workspaces, isError } = useQuery(
		emailNotificationsQuery(emailEnabled),
	);

	if (!emailEnabled) return null;

	return (
		<PreferenceCard title={t.title}>
			<Stack gap="4">
				<Text fontSize="sm" color="fg.muted">
					{t.description}
				</Text>
				{workspaces === undefined ? (
					<Text fontSize="sm" color="fg.muted">
						{isError ? t.loadFailed : t.loading}
					</Text>
				) : workspaces.length === 0 ? (
					<Text fontSize="sm" color="fg.muted">
						{t.empty}
					</Text>
				) : (
					<>
						<EmailAddressLine />
						<Stack gap="3">
							{workspaces.map((workspace) => (
								<EmailIntervalRow
									key={workspace.workspaceId}
									workspace={workspace}
								/>
							))}
						</Stack>
					</>
				)}
			</Stack>
		</PreferenceCard>
	);
}
