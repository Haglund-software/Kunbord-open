import {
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
import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";
import {
	AiTokenMeter,
	AiUsageCardFallback,
} from "@/components/settings/ai-usage/AiTokenMeter";
import { UsageBreakdownList } from "@/components/settings/ai-usage/UsageBreakdownList";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import {
	InfoTooltip,
	PreferenceCard,
} from "@/components/settings/UserPreferences";
import { errorToast } from "@/components/ui/common/toaster";
import { WorkspaceIdentity } from "@/components/ui/workspace/WorkspaceIdentity";
import { WorkspacePublicityBadge } from "@/components/ui/workspace/WorkspaceStatusBadges";
import { translations } from "@/i18n/translations";
import {
	aiUsageLevel,
	aiUsageResetDate,
	formatAiResetDate,
	formatTokenCount,
} from "@/lib/aiUsage";
import { useAuth } from "@/lib/auth/session";
import type {
	AiSharedPoolUsage,
	AiUsageSummary,
	AiWorkspaceTotal,
} from "@/lib/types/aiUsage";
import type { Workspace } from "@/lib/types/workspace";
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
 * and when they reset, how much each of their workspaces used, what the user drew from other owners' pools, and
 * which of their workspaces show AI suggestions at all. Who used them is on each workspace's AI usage tab.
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
				{usage.data && usage.data.pool.workspaces.length > 0 ? (
					<WorkspaceBreakdownCard
						workspaces={usage.data.pool.workspaces}
						limit={usage.data.pool.limit}
					/>
				) : null}
				{usage.data && usage.data.sharedPools.length > 0 ? (
					<SharedPoolsCard pools={usage.data.sharedPools} />
				) : null}
				<WorkspaceSuggestionsCard />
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

/** How much of the signed-in owner's pool each of their workspaces used. */
function WorkspaceBreakdownCard({
	workspaces,
	limit,
}: {
	workspaces: Array<AiWorkspaceTotal>;
	limit: number | null;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const userWorkspaces = useQuery(userWorkspacesQuery(true));
	const names = new Map(
		(userWorkspaces.data ?? []).map((workspace) => [
			workspace.id,
			workspace.name,
		]),
	);

	const nameOf = (workspaceId: string | null) => {
		// The server combines the owner's deleted workspaces into one row without an id.
		if (workspaceId === null) return t.deletedWorkspaces;
		return names.get(workspaceId) ?? "…";
	};

	return (
		<PreferenceCard title={t.byWorkspaceTitle}>
			<Stack gap="3">
				<Text fontSize="sm" color="fg.muted">
					{t.byWorkspaceNote}
				</Text>
				<UsageBreakdownList
					limit={limit}
					rows={workspaces.map((workspace) => ({
						key: workspace.workspaceId ?? "deleted",
						label: nameOf(workspace.workspaceId),
						totalTokens: workspace.totalTokens,
					}))}
				/>
			</Stack>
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
 * AI on or off, and what item drafts may see, for each workspace the user owns: owners pay for the tokens, so
 * only they can change it. While AI is off for everyone the choices show, but wait.
 */
function WorkspaceSuggestionsCard() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const { session } = useAuth();
	const instanceOff = session?.aiEnabled === false;
	const workspaces = useQuery(userWorkspacesQuery(true));
	const owned = (workspaces.data ?? []).filter((workspace) =>
		isWorkspaceAccountOwner(workspace),
	);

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
				) : owned.length === 0 ? (
					<Text fontSize="sm" color="fg.muted">
						{t.workspacesEmpty}
					</Text>
				) : (
					<Stack gap="0" separator={<StackSeparator />}>
						{owned.map((workspace) => (
							<WorkspaceAiSettings
								key={workspace.id}
								workspace={workspace}
								disabled={instanceOff}
							/>
						))}
					</Stack>
				)}
			</Stack>
		</PreferenceCard>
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

/** One owned workspace: AI suggestions on or off, and while on, what item drafts may see. */
function WorkspaceAiSettings({
	workspace,
	disabled,
}: {
	workspace: Workspace;
	disabled: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const { data, isPending, isError, mutation } = useWorkspacePreferences(
		workspace.id,
	);
	const preferences = data?.preferences;
	const contextDisabled = disabled || mutation.isPending;

	return (
		<Stack gap="1" py="3">
			<HStack justify="space-between" gap="3">
				<WorkspaceIdentity
					workspace={workspace}
					badge={<WorkspaceAudience workspace={workspace} />}
				>
					{isError ? (
						<Text fontSize="xs" color="fg.muted">
							{t.workspacesLoadFailed}
						</Text>
					) : null}
				</WorkspaceIdentity>
				<Switch.Root
					size="md"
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
				<Stack
					gap="0"
					mt="1"
					ps="3"
					borderStartWidth="2px"
					borderColor="border.muted"
				>
					<Text fontSize="xs" fontWeight="medium" color="fg.muted" py="1">
						{t.contextTitle}
					</Text>
					{/* The switches read as "include"; two are stored as "exclude" so their default is false. */}
					<ContextToggle
						label={t.contextBoards}
						description={t.contextBoardsDescription}
						ariaLabel={t.contextToggleAriaLabel(
							t.contextBoards,
							workspace.name,
						)}
						checked={!preferences.aiContextExcludeBoards}
						disabled={contextDisabled}
						onCheckedChange={(checked) =>
							mutation.mutate({ aiContextExcludeBoards: !checked })
						}
					/>
					<ContextToggle
						label={t.contextCategories}
						description={t.contextCategoriesDescription}
						ariaLabel={t.contextToggleAriaLabel(
							t.contextCategories,
							workspace.name,
						)}
						checked={!preferences.aiContextExcludeCategories}
						disabled={contextDisabled}
						onCheckedChange={(checked) =>
							mutation.mutate({ aiContextExcludeCategories: !checked })
						}
					/>
					<ContextToggle
						label={t.contextRecentItems}
						description={t.contextRecentItemsDescription}
						ariaLabel={t.contextToggleAriaLabel(
							t.contextRecentItems,
							workspace.name,
						)}
						checked={preferences.aiContextIncludeRecentItems}
						disabled={contextDisabled}
						onCheckedChange={(checked) =>
							mutation.mutate({ aiContextIncludeRecentItems: checked })
						}
					/>
				</Stack>
			) : null}
		</Stack>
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
