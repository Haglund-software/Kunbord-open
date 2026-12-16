import {
	Badge,
	Box,
	Button,
	Clipboard,
	CloseButton,
	Dialog,
	EmptyState,
	IconButton,
	Input,
	InputGroup,
	Portal,
	Table,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useAtomValue } from "jotai";
import { Check, Copy, Trash2, Unlink } from "lucide-react";
import { useEffect, useState } from "react";
import { PreferenceCard } from "@/components/settings/UserPreferences";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { SimpleLoader } from "@/components/ui/common/SimpleLoader";
import { successToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { buildWorkspaceInviteUrl } from "@/lib/buildWorkspaceInviteUrl";
import { formatInviteExpiration } from "@/lib/formatInviteExpiration";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import type {
	WorkspaceInvite,
	WorkspaceInviteCreated,
} from "@/lib/types/workspaceInvite";
import { resolveWorkspaceAccessDisplayName } from "@/lib/userDisplay";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { useCanManageWorkspaceInvites } from "@/lib/workspaceAccess";
import {
	userWorkspacesQuery,
	workspaceAccessQuery,
	workspaceInvitesQuery,
} from "@/queries";
import { useCurrentUserId } from "@/utils/hooks/useCurrentUserId";
import { useWorkspaceInviteMutations } from "@/utils/hooks/useWorkspaceInviteMutations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { WorkspaceAccessAtom } from "@/utils/jotai/WorkspaceAccessAtom";

function InviteExpirationCell({ expiration }: { expiration: string }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceInvites;
	const formattedExpiration = formatInviteExpiration(expiration, t);
	const expirationColor = formattedExpiration.error
		? "fg.muted"
		: formattedExpiration.isExpired
			? "red.500"
			: "green.600";

	return (
		<Text fontSize="sm" color={expirationColor} whiteSpace="nowrap">
			{formattedExpiration.expirationText}
		</Text>
	);
}

function CreatedInviteDialog({
	created,
	onClose,
}: {
	created: WorkspaceInviteCreated | null;
	onClose: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceInvites;
	const inviteUrl = created
		? buildWorkspaceInviteUrl(created.id, created.hash)
		: "";

	return (
		<Dialog.Root
			open={created != null}
			onOpenChange={(e) => {
				if (!e.open) onClose();
			}}
			lazyMount
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.createdDialog.title}</Dialog.Title>
							<Dialog.Description color="fg.muted">
								{t.createdDialog.warning}
							</Dialog.Description>
						</Dialog.Header>
						<Dialog.Body display="grid" gap="3">
							<Clipboard.Root
								value={inviteUrl}
								onStatusChange={(details) => {
									if (details.copied) successToast(t.toasts.linkCopied);
								}}
							>
								<Text fontSize="sm" fontWeight="medium">
									{t.createdDialog.urlLabel}
								</Text>
								<InputGroup
									endElement={
										<Clipboard.Trigger asChild>
											<IconButton
												size="sm"
												variant="ghost"
												aria-label={t.createdDialog.copyAriaLabel}
											>
												<Clipboard.Indicator copied={<Check />}>
													<Copy />
												</Clipboard.Indicator>
											</IconButton>
										</Clipboard.Trigger>
									}
								>
									<Clipboard.Input asChild>
										<Input readOnly />
									</Clipboard.Input>
								</InputGroup>
							</Clipboard.Root>
						</Dialog.Body>
						<Dialog.Footer>
							<Dialog.ActionTrigger asChild>
								<Button onClick={onClose}>{t.createdDialog.close}</Button>
							</Dialog.ActionTrigger>
						</Dialog.Footer>
						<Dialog.CloseTrigger asChild>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}

function InviteTableRow({
	invite,
	creator,
	isDeleting,
	onDelete,
}: {
	invite: WorkspaceInvite;
	/** The creator's access row; undefined once they are no longer a member. */
	creator: WorkspaceAccess | undefined;
	isDeleting: boolean;
	onDelete: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceInvites;
	const displayName = creator
		? resolveWorkspaceAccessDisplayName(creator)
		: translations[locale].item.assignee.formerCollaborator;

	return (
		<Table.Row>
			<Table.Cell w="12">
				<CollaboratorAvatar
					name={displayName}
					avatarUrl={undefined}
					hexCode={creator?.avatarColor?.hexCode}
					size="xs"
				/>
			</Table.Cell>
			<Table.Cell maxW="16rem" overflow="hidden">
				<Text
					fontSize="sm"
					fontWeight="medium"
					color={creator ? undefined : "fg.muted"}
					truncate
					title={displayName}
				>
					{displayName}
				</Text>
			</Table.Cell>
			<Table.Cell>
				<WorkspacePermissionCard permission={invite.defaultPermission} />
			</Table.Cell>
			<Table.Cell>
				<InviteExpirationCell expiration={invite.expiration} />
			</Table.Cell>
			<Table.Cell>
				{invite.redeemedAt ? (
					<Badge size="sm" colorPalette="green">
						{t.redeemedYes}
					</Badge>
				) : (
					<Badge size="sm" colorPalette="red">
						{t.redeemedNo}
					</Badge>
				)}
			</Table.Cell>
			<Table.Cell textAlign="end">
				<IconButton
					aria-label={t.deleteAriaLabel}
					variant="ghost"
					size="xs"
					colorPalette="red"
					disabled={isDeleting}
					onClick={onDelete}
				>
					<Trash2 />
				</IconButton>
			</Table.Cell>
		</Table.Row>
	);
}

function InvitesTable({
	invites,
	collaborators,
	deletingInviteId,
	onDelete,
}: {
	invites: Array<WorkspaceInvite>;
	collaborators: Array<WorkspaceAccess>;
	deletingInviteId: string | undefined;
	onDelete: (inviteId: string) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceInvites;

	const sortedInvites = invites.sort((a, b) => {
		const currentTime = Date.now();
		const aExpiration = new Date(a.expiration).getTime();
		const bExpiration = new Date(b.expiration).getTime();
		return aExpiration > currentTime ? (aExpiration < bExpiration ? 0 : 1) : 1;
	});

	return (
		<Table.ScrollArea w="full" maxW="100%">
			<Table.Root rounded="sm" variant="outline" size="sm" w="full">
				<Table.Header>
					<Table.Row>
						<Table.ColumnHeader w="12" />
						<Table.ColumnHeader>{t.owner}</Table.ColumnHeader>
						<Table.ColumnHeader>{t.permission}</Table.ColumnHeader>
						<Table.ColumnHeader>{t.expiration}</Table.ColumnHeader>
						<Table.ColumnHeader>{t.redeemed}</Table.ColumnHeader>
						<Table.ColumnHeader textAlign="end">{t.actions}</Table.ColumnHeader>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{sortedInvites.map((invite) => (
						<InviteTableRow
							key={invite.id}
							invite={invite}
							creator={collaborators.find((c) => c.userId === invite.ownerId)}
							isDeleting={deletingInviteId === invite.id}
							onDelete={() => onDelete(invite.id)}
						/>
					))}
				</Table.Body>
			</Table.Root>
		</Table.ScrollArea>
	);
}

function EmptyInvites({
	onCreateClick,
	isPending,
}: {
	onCreateClick: () => void;
	isPending: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceInvites;

	return (
		<EmptyState.Root
			justifyContent="center"
			alignItems="center"
			w="full"
			size="md"
		>
			<EmptyState.Content>
				<EmptyState.Indicator>
					<Unlink />
				</EmptyState.Indicator>
				<VStack textAlign="center">
					<EmptyState.Title>{t.emptyTitle}</EmptyState.Title>
					<EmptyState.Description>{t.emptyDescription}</EmptyState.Description>
				</VStack>
				<Button onClick={onCreateClick} loading={isPending}>
					{t.createFirst}
				</Button>
			</EmptyState.Content>
		</EmptyState.Root>
	);
}

/** Invite links for the selected workspace; a section of the Members page, which handles private workspaces. */
export function WorkspaceInvitesSection() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceInvites;
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const { userId: currentUserId, isLoaded } = useCurrentUserId();
	const [, setWorkspaceAccessAtom] = useAtom(WorkspaceAccessAtom);
	const [createdInvite, setCreatedInvite] =
		useState<WorkspaceInviteCreated | null>(null);

	const { isPending: workspacePending, isError: workspaceError } = useQuery(
		userWorkspacesQuery(true),
	);

	const {
		data: accessList,
		isPending: accessPending,
		isError: accessError,
	} = useQuery(workspaceAccessQuery(workspaceId, !!workspaceId));

	useEffect(() => {
		setWorkspaceAccessAtom([...(accessList ?? [])]);
	}, [accessList, setWorkspaceAccessAtom]);

	const canManageInvites = useCanManageWorkspaceInvites(currentUserId);

	const invitesQuery = useQuery(
		workspaceInvitesQuery(workspaceId, canManageInvites),
	);

	const { createMutation, deleteMutation } = useWorkspaceInviteMutations({
		workspaceId,
		toasts: t.toasts,
		locale,
		onCreateSuccess: (created) => setCreatedInvite(created),
	});

	const handleCreateLink = () => {
		createMutation.mutate();
	};

	if (!workspaceId)
		return <Text color="fg.muted">{"No workspace selected"}</Text>;

	if (
		!isLoaded ||
		workspacePending ||
		accessPending ||
		(canManageInvites && invitesQuery.isPending)
	) {
		return <SimpleLoader text={t.loading} />;
	}

	if (workspaceError || accessError || invitesQuery.isError) {
		return <Text color="fg.muted">{t.loadFailed}</Text>;
	}

	const invites = invitesQuery.data ?? [];

	return (
		<PreferenceCard title={t.title}>
			<VStack align="stretch" gap="4">
				<Text color="fg.muted" fontSize="sm">
					{t.description}
				</Text>
				{!canManageInvites ? (
					<Text color="fg.muted" fontSize="sm">
						{t.memberHint}
					</Text>
				) : invites.length === 0 ? (
					<EmptyInvites
						onCreateClick={handleCreateLink}
						isPending={createMutation.isPending}
					/>
				) : (
					<>
						<Box>
							<Button
								my="2"
								size="md"
								w="fit-content"
								float="inline-end"
								onClick={handleCreateLink}
								loading={createMutation.isPending}
							>
								{t.createNew}
							</Button>
						</Box>
						<InvitesTable
							invites={invites}
							collaborators={accessList}
							deletingInviteId={
								deleteMutation.isPending ? deleteMutation.variables : undefined
							}
							onDelete={(inviteId) => deleteMutation.mutate(inviteId)}
						/>
					</>
				)}
			</VStack>
			<CreatedInviteDialog
				created={createdInvite}
				onClose={() => setCreatedInvite(null)}
			/>
		</PreferenceCard>
	);
}
