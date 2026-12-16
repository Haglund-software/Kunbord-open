import {
	Badge,
	Circle,
	HStack,
	Icon,
	Stack,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Users } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import {
	AiTokenMeter,
	AiUsageCardFallback,
} from "@/components/settings/ai-usage/AiTokenMeter";
import type { UsageBreakdownRow } from "@/components/settings/ai-usage/UsageBreakdownList";
import { UsageBreakdownList } from "@/components/settings/ai-usage/UsageBreakdownList";
import { SettingsWorkspacePage } from "@/components/settings/SettingsWorkspacePage";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { AiLimitSelector } from "@/components/settings/workspace-specific/ai-usage/AiLimitSelector";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { toaster } from "@/components/ui/common/toaster";
import type { ISettingsAiUsage } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import {
	AI_DELETED_ACCOUNTS_USER_ID,
	aiUsageResetDate,
	formatAiResetDate,
	formatTokenCount,
} from "@/lib/aiUsage";
import type { AiMemberUsage, AiWorkspaceUsage } from "@/lib/types/aiUsage";
import {
	resolveUserDisplayName,
	resolveWorkspaceAccessDisplayName,
} from "@/lib/userDisplay";
import {
	SelectedWorkspaceIdAtom,
	useSelectedWorkspace,
} from "@/lib/workspace/selectedWorkspace";
import { isSharedWorkspace } from "@/lib/workspacePublicity";
import {
	setAiLimitMutation,
	userInfoQuery,
	workspaceAccessQuery,
	workspaceAiUsageQuery,
} from "@/queries";
import { useCurrentUserId } from "@/utils/hooks/useCurrentUserId";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * This month's AI tokens in the selected workspace. The owner and admins see who used them; everyone else sees
 * their own use and one total for the rest. A private workspace shows only the owner's use.
 */
export function WorkspaceAiUsageTab() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const usage = useQuery(workspaceAiUsageQuery(workspaceId));

	return (
		<SettingsWorkspacePage
			title={t.workspaceTitle}
			description={t.workspaceDescription}
		>
			<VStack align="stretch" gap="4">
				{usage.data ? (
					<>
						<WorkspaceTokensCard usage={usage.data} />
						<WorkspaceMembersCard usage={usage.data} />
					</>
				) : (
					<AiUsageCardFallback
						title={t.workspaceTokensTitle}
						isPending={usage.isPending}
						onRetry={() => void usage.refetch()}
					/>
				)}
			</VStack>
		</SettingsWorkspacePage>
	);
}

function WorkspaceTokensCard({ usage }: { usage: AiWorkspaceUsage }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const tokens = (count: number) => formatTokenCount(count, locale);
	const { used, poolLimit } = usage;

	return (
		<PreferenceCard title={t.workspaceTokensTitle}>
			<AiTokenMeter
				used={used}
				limit={poolLimit}
				label={t.workspaceMeterLabel}
				info={t.workspaceMeterInfo}
				infoAriaLabel={t.meterInfoAriaLabel}
				primary={
					poolLimit === null
						? t.usedThisMonth(tokens(used))
						: t.workspaceUsed(tokens(used), tokens(poolLimit))
				}
				resetsOn={formatAiResetDate(
					aiUsageResetDate(usage.periodStart),
					locale,
				)}
			/>
		</PreferenceCard>
	);
}

/** Owner and admins: everyone who used AI here. Anyone else: themselves, and everyone else combined. */
function WorkspaceMembersCard({ usage }: { usage: AiWorkspaceUsage }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const workspace = useSelectedWorkspace();
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const isShared = workspace ? isSharedWorkspace(workspace.publicity) : false;
	const { userId: currentUserId } = useCurrentUserId();
	// The signed-in user's own profile, which a private workspace has no access row for.
	const self = useQuery(userInfoQuery(true));
	// Other people's profiles only matter when the breakdown lists them.
	const access = useQuery(
		workspaceAccessQuery(workspaceId, usage.canSeeMembers && isShared),
	);
	const profiles = new Map(
		(access.data ?? []).map((row) => [
			row.userId,
			{
				name: resolveWorkspaceAccessDisplayName(row),
				hexCode: row.avatarColor?.hexCode,
			},
		]),
	);
	const tokens = (count: number) => formatTokenCount(count, locale);

	const ownProfile = (
		<PersonProfile
			name={(self.data && resolveUserDisplayName(self.data)) || t.you}
			hexCode={self.data?.avatarColor?.hexCode}
			youLabel={t.you}
		/>
	);

	const memberRow = (member: AiMemberUsage): UsageBreakdownRow => {
		const note =
			member.monthlyTokenLimit != null
				? t.limitUsage(
						tokens(member.totalTokens),
						tokens(member.monthlyTokenLimit),
					)
				: undefined;
		const row = { key: member.userId ?? "former", note };
		// The server combines everyone no longer in the workspace into one row without an id.
		if (member.userId === null)
			return {
				...row,
				label: t.formerCollaborators,
				identity: <GroupProfile label={t.formerCollaborators} />,
				totalTokens: member.totalTokens,
			};
		if (member.userId === currentUserId)
			return {
				...row,
				label: t.you,
				identity: ownProfile,
				totalTokens: member.totalTokens,
			};
		if (member.userId === AI_DELETED_ACCOUNTS_USER_ID)
			return {
				...row,
				label: t.deletedAccounts,
				identity: <GroupProfile label={t.deletedAccounts} />,
				totalTokens: member.totalTokens,
			};
		const profile = profiles.get(member.userId);
		const name =
			profile?.name ?? (access.isPending ? "…" : t.formerCollaborators);
		return {
			...row,
			label: name,
			identity: <PersonProfile name={name} hexCode={profile?.hexCode} />,
			totalTokens: member.totalTokens,
			action: member.canSetLimit ? (
				// Remounts when the saved limit changes, so the select starts from it.
				<MemberLimitControl
					key={`${member.userId}-${member.monthlyTokenLimit}`}
					userId={member.userId}
					name={name}
					savedLimit={member.monthlyTokenLimit}
				/>
			) : undefined,
		};
	};

	const rows: Array<UsageBreakdownRow> = usage.canSeeMembers
		? // The signed-in user first, then everyone else by tokens, as the server sorts them.
			[
				...usage.members.filter((m) => m.userId === currentUserId),
				...usage.members.filter((m) => m.userId !== currentUserId),
			].map(memberRow)
		: collaboratorRows(usage, t, tokens, ownProfile);

	return (
		<PreferenceCard title={t.membersTitle}>
			<Stack gap="3">
				{usage.canSeeMembers ? (
					// Owners and admins always get the list, so members can be limited before they use AI.
					<>
						<Text fontSize="sm" color="fg.muted">
							{usage.used === 0 ? t.membersEmpty : t.membersNote}
						</Text>
						<UsageBreakdownList rows={rows} limit={usage.poolLimit} />
					</>
				) : usage.used === 0 && usage.members[0]?.monthlyTokenLimit == null ? (
					<Text fontSize="sm" color="fg.muted">
						{t.membersEmpty}
					</Text>
				) : (
					<UsageBreakdownList rows={rows} limit={usage.poolLimit} />
				)}
				{isShared ? (
					<Text fontSize="xs" color="fg.muted">
						{t.visibilityNote}
					</Text>
				) : null}
			</Stack>
		</PreferenceCard>
	);
}

/** A member's limit select and its confirm button, saving through the AI limit endpoint. */
function MemberLimitControl({
	userId,
	name,
	savedLimit,
}: {
	userId: string;
	name: string;
	savedLimit: number | null;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.aiUsage;
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const [value, setValue] = useState(savedLimit);
	const mutation = useMutation({
		...setAiLimitMutation(workspaceId),
		onError: () => {
			setValue(savedLimit);
			toaster.create({
				title: t.limitSaveFailed,
				type: "error",
				closable: true,
			});
		},
	});

	return (
		<AiLimitSelector
			name={name}
			value={value}
			savedLimit={savedLimit}
			isSaving={mutation.isPending}
			onValueChange={setValue}
			onSave={() => mutation.mutate({ userId, monthlyTokenLimit: value })}
		/>
	);
}

/** The signed-in collaborator's own row, with their limit if they have one, then everyone else combined. */
function collaboratorRows(
	usage: AiWorkspaceUsage,
	t: ISettingsAiUsage,
	tokens: (count: number) => string,
	ownProfile: ReactNode,
): Array<UsageBreakdownRow> {
	const own = usage.members[0];
	const limit = own?.monthlyTokenLimit;
	const used = own?.totalTokens ?? 0;
	return [
		{
			key: "you",
			label: t.you,
			identity: ownProfile,
			totalTokens: used,
			note:
				limit != null ? t.limitUsage(tokens(used), tokens(limit)) : undefined,
		},
		{
			key: "others",
			label: t.otherCollaborators,
			identity: <GroupProfile label={t.otherCollaborators} asBadge />,
			totalTokens: usage.othersTokens ?? 0,
		},
	];
}

/** A person's public profile, as in the members list: avatar in their colour, name, and a badge for the viewer. */
function PersonProfile({
	name,
	hexCode,
	youLabel,
}: {
	name: string;
	hexCode: string | undefined;
	/** Set on the signed-in user's own row. */
	youLabel?: string;
}) {
	return (
		<HStack gap="2" minW="0">
			<CollaboratorAvatar
				name={name}
				avatarUrl={undefined}
				hexCode={hexCode}
				size="xs"
			/>
			<Text fontSize="sm" fontWeight="medium" truncate title={name}>
				{name}
			</Text>
			{youLabel ? (
				<Badge colorPalette="green" size="sm" variant="subtle" flexShrink={0}>
					{youLabel}
				</Badge>
			) : null}
		</HStack>
	);
}

/** A row that stands for several people, so it has no profile of its own. */
function GroupProfile({
	label,
	asBadge = false,
}: {
	label: string;
	asBadge?: boolean;
}) {
	return (
		<HStack gap="2" minW="0">
			<Circle size="5" bg="bg.muted" color="fg.muted" flexShrink={0}>
				<Icon size="xs">
					<Users />
				</Icon>
			</Circle>
			{asBadge ? (
				<Badge colorPalette="gray" size="sm" variant="subtle" truncate>
					{label}
				</Badge>
			) : (
				<Text fontSize="sm" fontWeight="medium" color="fg.muted" truncate>
					{label}
				</Text>
			)}
		</HStack>
	);
}
