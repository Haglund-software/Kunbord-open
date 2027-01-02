import {
	Button,
	Center,
	Collapsible,
	HStack,
	Icon,
	Stack,
	StackSeparator,
	Switch,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQueries, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, ChevronDown, Layers, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect } from "react";
import {
	AiTokenMeter,
	AiUsageCardFallback,
	LoadFailed,
} from "@/components/settings/ai-usage/AiTokenMeter";
import { UsageShare } from "@/components/settings/ai-usage/UsageBreakdownList";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import {
	InfoTooltip,
	PreferenceCard,
} from "@/components/settings/UserPreferences";
import { errorToast } from "@/components/ui/common/toaster";
import { WorkspaceIdentity } from "@/components/ui/workspace/WorkspaceIdentity";
import { WorkspacePublicityBadge } from "@/components/ui/workspace/WorkspaceStatusBadges";
import { intlLocale } from "@/i18n/intlLocale";
import { translations } from "@/i18n/translations";
import {
	aiUsageLevel,
	aiUsageResetDate,
	formatAiResetDate,
	formatTokenCount,
} from "@/lib/aiUsage";
import { useAuth } from "@/lib/auth/session";
import type { AiSharedPoolUsage, AiUsageSummary } from "@/lib/types/aiUsage";
import type { Workspace } from "@/lib/types/workspace";
import type { WorkspacePreferences } from "@/lib/types/workspaceSettings";
import { resolveUserDisplayName } from "@/lib/userDisplay";
import { isWorkspaceAccountOwner } from "@/lib/workspaceAccess";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import {
	aiUsageQuery,
	setInstanceAiMutation,
	userInfoQuery,
	userWorkspacesQuery,
} from "@/queries";
import { useWorkspacePreferences } from "@/utils/hooks/useWorkspacePreferences";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * AI tokens are the owner's, shared by every workspace they own, so this page is account-wide: the month's tokens
 * and when they reset, how much each of their workspaces used and whether it shows AI suggestions at all, and what the
 * user drew from other owners' pools. Who used them is on each workspace's AI usage tab.
 * Above that, whether AI is on for the whole Kunbord, which the Owner and Admins decide.
 */
export function AiUsageSettingsTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const usage = useQuery(aiUsageQuery(true));

	return (
		<SettingsWorkspacePage title={t.title} description={t.description}>
			<VStack align="stretch" gap="4">
				<InstanceAi />
				{usage.data ? (
					<TokenUsageCard usage={usage.data} />
				) : (
					<AiUsageCardFallback
						title={t.tokensTitle}
						isPending={usage.isPending}
						onRetry={() => void usage.refetch()}
					/>
				)}
				<OwnedWorkspacesCard
					pool={usage.data?.pool}
					isUsagePending={usage.isPending}
				/>
				{usage.data && usage.data.sharedPools.length > 0 ? (
					<SharedPoolsCard pools={usage.data.sharedPools} />
				) : null}
			</VStack>
		</SettingsWorkspacePage>
	);
}

/** The switch for everyone, for the Owner and Admins; for anyone else, why they see no AI, if they don't. */
function InstanceAi() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const { session } = useAuth();
	if (!session?.signedIn) return null;

	const canManage = session.role === "Owner" || session.role === "Admin";
	return (
		<>
			{canManage ? <InstanceAiCard aiEnabled={session.aiEnabled} /> : null}
			{!session.aiEnabled && !canManage ? (
				<Notice>{t.instanceOff}</Notice>
			) : null}
			{session.aiEnabled && !session.canUseAi ? (
				<Notice>{t.notPermitted}</Notice>
			) : null}
		</>
	);
}

function InstanceAiCard({ aiEnabled }: { aiEnabled: boolean }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const mutation = useMutation({
		...setInstanceAiMutation,
		onError: () => errorToast(t.instanceSaveFailed, undefined, locale),
	});

	return (
		<PreferenceCard title={t.instanceTitle}>
			<HStack justify="space-between" gap="4">
				<Stack gap="0.5" minW={0}>
					<Text fontSize="sm" fontWeight="medium">
						{t.instanceToggle}
					</Text>
					<Text fontSize="sm" color="fg.muted">
						{t.instanceToggleDescription}
					</Text>
				</Stack>
				<Switch.Root
					size="md"
					flexShrink={0}
					// What is being saved shows at once.
					checked={mutation.isPending ? mutation.variables : aiEnabled}
					disabled={mutation.isPending}
					onCheckedChange={(e) => mutation.mutate(e.checked)}
				>
					<Switch.HiddenInput aria-label={t.instanceToggle} />
					<Switch.Control>
						<Switch.Thumb />
					</Switch.Control>
				</Switch.Root>
			</HStack>
		</PreferenceCard>
	);
}

function Notice({ children }: { children: ReactNode }) {
	return (
		<HStack
			align="flex-start"
			gap="2"
			borderLeftWidth="3px"
			borderLeftColor="orange.400"
			bg="orange.subtle"
			rounded="sm"
			px="3"
			py="2"
			role="status"
		>
			<Icon color="orange.fg" size="sm" mt="0.5" flexShrink={0}>
				<AlertTriangle />
			</Icon>
			<Text fontSize="sm" color="fg">
				{children}
			</Text>
		</HStack>
	);
}

function TokenUsageCard({ usage }: { usage: AiUsageSummary }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	const { used, limit } = usage.pool;
	const tokens = (count: number) => formatTokenCount(count, locale);
	const level = aiUsageLevel(used, limit);
	const resetsOn = formatAiResetDate(
		aiUsageResetDate(usage.periodStart),
		locale,
	);

	return (
		<PreferenceCard title={t.tokensTitle}>
			<AiTokenMeter
				used={used}
				limit={limit}
				label={t.meterLabel}
				info={t.meterInfo}
				infoAriaLabel={t.meterInfoAriaLabel}
				primary={
					limit === null
						? t.usedThisMonth(tokens(used))
						: t.remaining(tokens(Math.max(0, limit - used)), tokens(limit))
				}
				secondary={limit === null ? undefined : t.used(tokens(used))}
				resetsOn={resetsOn}
			>
				{level === "exhausted" ? (
					<Notice>{t.exhausted(resetsOn)}</Notice>
				) : level === "low" ? (
					<Text fontSize="sm" color="fg.muted" role="status">
						{t.low}
					</Text>
				) : null}
			</AiTokenMeter>
		</PreferenceCard>
	);
}

/** Tokens the user drew from other owners' pools, in workspaces shared with them. */
function SharedPoolsCard({ pools }: { pools: Array<AiSharedPoolUsage> }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const owners = useQueries({
		queries: pools.map((pool) => userInfoQuery(true, pool.ownerUserId)),
	});
	const tokens = (count: number) => formatTokenCount(count, locale);

	return (
		<PreferenceCard title={t.sharedTitle}>
			<Stack gap="3">
				<Text fontSize="sm" color="fg.muted">
					{t.sharedExplainer}
				</Text>
				<Stack gap="0" separator={<StackSeparator />}>
					{pools.map((pool, index) => {
						const info = owners[index]?.data;
						// An owner the user no longer shares a workspace with can't be looked up.
						const owner =
							(info && resolveUserDisplayName(info)) || t.unknownOwner;
						// Limits are per workspace, so they show on each workspace's AI usage tab.
						return (
							<Text key={pool.ownerUserId} fontSize="sm" py="2.5">
								{t.sharedUsage(owner, tokens(pool.totalTokens))}
							</Text>
						);
					})}
				</Stack>
			</Stack>
		</PreferenceCard>
	);
}

/**
 * Each workspace the user owns: how much of their tokens it used, AI on or off, and what item drafts may see. Owners
 * pay for the tokens, so only they can change it. While AI is off for everyone the choices show, but wait.
 */
function OwnedWorkspacesCard({
	pool,
	isUsagePending,
}: {
	/** Undefined while it loads and when it can't be loaded; the switches work without it. */
	pool: AiUsageSummary["pool"] | undefined;
	isUsagePending: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const { session } = useAuth();
	const instanceOff = session?.aiEnabled === false;
	const workspaces = useQuery(userWorkspacesQuery(true));
	// In the order of the workspace menu. By tokens, as the usage comes, a switch would move once the usage has loaded.
	const owned = (workspaces.data ?? []).filter((workspace) =>
		isWorkspaceAccountOwner(workspace),
	);
	// The server combines the owner's deleted workspaces into one row without an id.
	const deleted = pool?.workspaces.find((total) => total.workspaceId === null);
	// The list can be older than the usage: a workspace made on another device is missing from it until it is refetched.
	const unlistedTokens = workspaces.data
		? (pool?.workspaces ?? [])
				.filter(
					({ workspaceId }) =>
						workspaceId !== null &&
						!owned.some((workspace) => workspace.id === workspaceId),
				)
				.reduce((sum, total) => sum + total.totalTokens, 0)
		: 0;
	const isListOutdated = unlistedTokens > 0;
	const { refetch } = workspaces;
	useEffect(() => {
		if (isListOutdated) void refetch({ cancelRefetch: false });
	}, [isListOutdated, refetch]);

	const usageOf = (workspace: Workspace) => {
		if (!pool) return isUsagePending ? <UsageLoading /> : null;
		const total = pool.workspaces.find(
			({ workspaceId }) => workspaceId === workspace.id,
		);
		return (
			<UsageShare
				label={workspace.name}
				totalTokens={total?.totalTokens ?? 0}
				limit={pool.limit}
			/>
		);
	};

	return (
		<PreferenceCard title={t.workspacesTitle}>
			<Stack gap="2">
				<Text fontSize="sm" color="fg.muted">
					{t.workspacesExplainer}
				</Text>
				{instanceOff ? (
					<Text fontSize="sm">{t.workspacesInstanceOff}</Text>
				) : null}
				{workspaces.isPending ? (
					<Text fontSize="sm" color="fg.muted">
						{t.loading}
					</Text>
				) : workspaces.data === undefined ? (
					<LoadFailed
						message={t.workspacesListLoadFailed}
						onRetry={() => void refetch()}
					/>
				) : owned.length === 0 && !isListOutdated ? (
					<Text fontSize="sm" color="fg.muted">
						{t.workspacesEmpty}
					</Text>
				) : null}
				<Stack gap="0" separator={<StackSeparator />}>
					{owned.map((workspace) => (
						<OwnedWorkspaceRow
							key={workspace.id}
							workspace={workspace}
							usage={usageOf(workspace)}
							disabled={instanceOff}
						/>
					))}
					{pool && isListOutdated ? (
						<CombinedWorkspacesRow
							icon={Layers}
							label={t.otherWorkspaces}
							note={t.otherWorkspacesNote}
							totalTokens={unlistedTokens}
							limit={pool.limit}
						/>
					) : null}
					{pool && deleted ? (
						<CombinedWorkspacesRow
							icon={Trash2}
							label={t.deletedWorkspaces}
							note={t.deletedWorkspacesNote}
							totalTokens={deleted.totalTokens}
							limit={pool.limit}
						/>
					) : null}
				</Stack>
			</Stack>
		</PreferenceCard>
	);
}

/** As tall as the usage, so the rows stay where they are when it has loaded. */
function UsageLoading() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	return (
		<Text fontSize="xs" color="fg.muted">
			{t.memberUsage("…")}
		</Text>
	);
}

/** The tokens of workspaces that have no row of their own, such as the deleted ones. Nothing to switch. */
function CombinedWorkspacesRow({
	icon: RowIcon,
	label,
	note,
	totalTokens,
	limit,
}: {
	icon: LucideIcon;
	label: string;
	/** Why they are here. */
	note: string;
	totalTokens: number;
	limit: number | null;
}) {
	return (
		// The end padding is the room the switch takes in the other rows, so the bars line up.
		<HStack gap="3" py="3" pe={{ base: "3.25rem", sm: "14" }} align="start">
			<Center
				aria-hidden="true"
				boxSize="9"
				rounded="md"
				bg="bg.muted"
				color="fg.muted"
				flexShrink={0}
			>
				<Icon size="md">
					<RowIcon />
				</Icon>
			</Center>
			<Stack gap="1" flex="1" minW="0">
				<Text fontSize="sm" fontWeight="medium" lineHeight="short">
					{label}
				</Text>
				<Text fontSize="xs" color="fg.muted">
					{note}
				</Text>
				<UsageShare label={label} totalTokens={totalTokens} limit={limit} />
			</Stack>
		</HStack>
	);
}

/** Who can use AI in an owned workspace, on the owner's tokens: only them, or its collaborators too. */
function WorkspaceAudience({ workspace }: { workspace: Workspace }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	return (
		<>
			<WorkspacePublicityBadge workspace={workspace} showLabel />
			{isSharedWorkspace(workspace.publicity) ? (
				<Text fontSize="xs" color="fg.muted">
					{t.collaborators(workspace.numberOfMembers)}
				</Text>
			) : null}
		</>
	);
}

/** One owned workspace: its tokens, AI suggestions on or off, and while on, what item drafts may see. */
function OwnedWorkspaceRow({
	workspace,
	usage,
	disabled,
}: {
	workspace: Workspace;
	usage: ReactNode;
	disabled: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const { data, isPending, isError, mutation } = useWorkspacePreferences(
		workspace.id,
	);
	const preferences = data?.preferences;

	return (
		<Stack gap="2" py="3">
			<HStack justify="space-between" gap={{ base: "3", sm: "4" }}>
				<WorkspaceIdentity
					workspace={workspace}
					badge={<WorkspaceAudience workspace={workspace} />}
				>
					{usage}
					{isError ? (
						<Text fontSize="xs" color="fg.muted">
							{t.workspacesLoadFailed}
						</Text>
					) : null}
				</WorkspaceIdentity>
				<Switch.Root
					size="md"
					flexShrink={0}
					checked={preferences?.isAiTextSuggestionsEnabled ?? false}
					disabled={disabled || isPending || isError || mutation.isPending}
					onCheckedChange={(e) =>
						mutation.mutate({ isAiTextSuggestionsEnabled: e.checked })
					}
				>
					<Switch.HiddenInput aria-label={t.toggleAriaLabel(workspace.name)} />
					<Switch.Control>
						<Switch.Thumb />
					</Switch.Control>
				</Switch.Root>
			</HStack>

			{/* Off, nothing is sent at all, so what drafts may see only matters while on. */}
			{preferences?.isAiTextSuggestionsEnabled ? (
				<DraftContext
					workspaceName={workspace.name}
					preferences={preferences}
					disabled={disabled || mutation.isPending}
					onChange={mutation.mutate}
				/>
			) : null}
		</Stack>
	);
}

/** What item drafts may see in one workspace: in a sentence, which opens the switches that change it. */
function DraftContext({
	workspaceName,
	preferences,
	disabled,
	onChange,
}: {
	workspaceName: string;
	preferences: WorkspacePreferences;
	disabled: boolean;
	onChange: (change: Partial<WorkspacePreferences>) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;

	// The switches read as "include"; two are stored as "exclude" so their default is false.
	const choices = [
		{
			label: t.contextBoards,
			description: t.contextBoardsDescription,
			checked: !preferences.aiContextExcludeBoards,
			change: (checked: boolean) => ({ aiContextExcludeBoards: !checked }),
		},
		{
			label: t.contextCategories,
			description: t.contextCategoriesDescription,
			checked: !preferences.aiContextExcludeCategories,
			change: (checked: boolean) => ({ aiContextExcludeCategories: !checked }),
		},
		{
			label: t.contextRecentItems,
			description: t.contextRecentItemsDescription,
			checked: preferences.aiContextIncludeRecentItems,
			change: (checked: boolean) => ({ aiContextIncludeRecentItems: checked }),
		},
	];
	const seen = choices
		.filter((choice) => choice.checked)
		.map((choice) => choice.label.toLocaleLowerCase(intlLocale(locale)));
	const summary =
		seen.length === 0
			? t.contextSummaryNone
			: t.contextSummary(
					new Intl.ListFormat(intlLocale(locale), {
						type: "conjunction",
					}).format(seen),
				);

	return (
		// In line with the name, where there is room for it.
		<Collapsible.Root lazyMount unmountOnExit ps={{ base: "0", sm: "12" }}>
			<Collapsible.Trigger asChild>
				<Button
					variant="plain"
					size="xs"
					h="auto"
					minH="6"
					px="0"
					color="fg.muted"
					fontWeight="normal"
					textAlign="start"
					whiteSpace="normal"
					// Every workspace has one, so the label names the workspace too.
					aria-label={`${summary} (${workspaceName})`}
					css={{
						"& svg": { transition: "transform 0.15s ease" },
						"&[data-state=open] svg": { transform: "rotate(180deg)" },
					}}
				>
					{summary}
					<ChevronDown />
				</Button>
			</Collapsible.Trigger>
			<Collapsible.Content>
				<Stack
					gap="0"
					mt="1"
					ps="3"
					borderStartWidth="2px"
					borderColor="border.muted"
				>
					{choices.map(({ label, description, checked, change }) => (
						<ContextToggle
							key={label}
							label={label}
							description={description}
							ariaLabel={t.contextToggleAriaLabel(label, workspaceName)}
							checked={checked}
							disabled={disabled}
							onCheckedChange={(next) => onChange(change(next))}
						/>
					))}
				</Stack>
			</Collapsible.Content>
		</Collapsible.Root>
	);
}

function ContextToggle({
	label,
	description,
	ariaLabel,
	checked,
	disabled,
	onCheckedChange,
}: {
	label: string;
	description: string;
	/** Every workspace has the same switches, so the label names the workspace too. */
	ariaLabel: string;
	checked: boolean;
	disabled: boolean;
	onCheckedChange: (checked: boolean) => void;
}) {
	return (
		<HStack justify="space-between" gap="3" py="1.5">
			<HStack gap="1.5" minW={0}>
				<Text fontSize="sm">{label}</Text>
				<InfoTooltip content={description} />
			</HStack>
			<Switch.Root
				size="sm"
				checked={checked}
				disabled={disabled}
				onCheckedChange={(e) => onCheckedChange(e.checked)}
			>
				<Switch.HiddenInput aria-label={ariaLabel} />
				<Switch.Control>
					<Switch.Thumb />
				</Switch.Control>
			</Switch.Root>
		</HStack>
	);
}
