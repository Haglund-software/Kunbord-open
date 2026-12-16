import { Button, Flex, HStack, Text, VStack } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Eraser } from "lucide-react";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { translations } from "@/i18n/translations";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { resolveWorkspaceAccessDisplayName } from "@/lib/userDisplay";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function AssigneePicker({
	collaborators,
	assigneeUserId,
	disabled,
	isPending,
	onSelect,
}: {
	collaborators: Array<WorkspaceAccess>;
	assigneeUserId: string | null;
	disabled?: boolean;
	isPending?: boolean;
	onSelect: (assigneeUserId: string | null) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.assignee;
	const assignee = collaborators.find((row) => row.userId === assigneeUserId);
	const currentLabel = assignee
		? resolveWorkspaceAccessDisplayName(assignee)
		: assigneeUserId && isPending
			? t.loading
			: assigneeUserId
				? t.formerCollaborator
				: t.unassigned;

	return (
		<VStack align="stretch" gap={2} w="full">
			<Flex align="center" gap={2} minW={0}>
				{assignee ? (
					<CollaboratorAvatar
						size="xs"
						name={currentLabel}
						avatarUrl={undefined}
						hexCode={assignee.avatarColor?.hexCode}
					/>
				) : null}
				<Text fontSize="sm" truncate>
					{currentLabel}
				</Text>
			</Flex>

			{assigneeUserId ? (
				<Button
					type="button"
					w="full"
					size="sm"
					variant="outline"
					color="fg"
					disabled={disabled}
					aria-label={t.unassign}
					onClick={() => onSelect(null)}
				>
					<Eraser />
					{t.unassign}
				</Button>
			) : null}

			{isPending ? (
				<Text fontSize="sm" color="fg.muted">
					{t.loading}
				</Text>
			) : collaborators.length === 0 ? (
				<Text fontSize="sm" color="fg.muted">
					{t.empty}
				</Text>
			) : (
				<VStack align="stretch" gap={1} role="listbox" aria-label={t.listAria}>
					{collaborators.map((access) => {
						const name = resolveWorkspaceAccessDisplayName(access);
						const isActive = access.userId === assigneeUserId;
						return (
							<Button
								key={access.userId}
								type="button"
								role="option"
								aria-selected={isActive}
								w="full"
								size="sm"
								variant={isActive ? "subtle" : "ghost"}
								justifyContent="flex-start"
								disabled={disabled}
								onClick={() => {
									if (isActive) return;
									onSelect(access.userId);
								}}
							>
								<Flex align="center" gap={2} minW={0} w="full">
									<CollaboratorAvatar
										size="xs"
										name={name}
										avatarUrl={undefined}
										hexCode={access.avatarColor?.hexCode}
									/>
									<Text truncate flex="1" textAlign="start">
										{name}
									</Text>
									<WorkspacePermissionCard permission={access.permission} />
								</Flex>
							</Button>
						);
					})}
				</VStack>
			)}
		</VStack>
	);
}

export function ItemAssigneeChip({
	assigneeUserId,
	isFormer = false,
	collaborators,
	accessPending,
	color,
}: {
	/** Null with isFormer: the person left, and the server withholds their id. */
	assigneeUserId: string | null;
	isFormer?: boolean;
	collaborators: Array<WorkspaceAccess>;
	accessPending: boolean;
	color?: string;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].item.assignee;
	const access = assigneeUserId
		? collaborators.find((row) => row.userId === assigneeUserId)
		: undefined;
	const knownFormer = isFormer && !assigneeUserId;

	if (accessPending && !access && !knownFormer) {
		return (
			<Text fontSize="xs" color="fg.muted">
				{t.loading}
			</Text>
		);
	}

	const name = access
		? resolveWorkspaceAccessDisplayName(access)
		: t.formerCollaborator;
	const bg = color ? `${color}33` : "bg.subtle";
	return (
		<HStack
			bg={bg}
			w="fit-content"
			rounded="2xl"
			pe="2"
			borderColor="fg.muted"
			gap={1}
			minW={0}
		>
			<CollaboratorAvatar
				size="xs"
				name={name}
				avatarUrl={undefined}
				hexCode={access?.avatarColor?.hexCode}
			/>
			<Text fontSize="xs" truncate maxW="8rem">
				{name}
			</Text>
		</HStack>
	);
}
