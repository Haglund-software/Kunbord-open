import { Box, HStack, Icon, Tag, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { translations } from "@/i18n/translations";
import { PRIORITY_PRESENTATION } from "@/lib/priorityPresentation";
import type { Priorities } from "@/lib/types/item";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";
import { resolveWorkspaceAccessDisplayName } from "@/lib/userDisplay";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Name plus a color dot. Used for category tags and board-color chips. */
export function ColorDotChip({
	name,
	hexCode,
}: {
	name: string;
	hexCode?: string | null;
}) {
	return (
		<Tag.Root
			size="sm"
			variant="subtle"
			bg={`${hexCode ?? ""}18`}
			borderWidth="1px"
			borderColor={`${hexCode ?? ""}40`}
		>
			<Box
				w="8px"
				h="8px"
				rounded="full"
				bg={hexCode ?? "fg.muted"}
				flexShrink={0}
			/>
			<Tag.Label p="1px">{name}</Tag.Label>
		</Tag.Root>
	);
}

export function ItemPriorityChip({
	itemPriority,
}: {
	itemPriority: Priorities;
}) {
	const locale = useAtomValue(LocaleAtom);
	const config = PRIORITY_PRESENTATION[itemPriority];
	const IconComponent = config.icon;
	const label = translations[locale].item.priorities[config.labelKey];

	return (
		<Tag.Root
			size="sm"
			variant="subtle"
			bg={config.bg}
			borderWidth="1px"
			borderColor={config.border}
		>
			<Icon size="xs" asChild>
				<IconComponent />
			</Icon>
			<Tag.Label>{label}</Tag.Label>
		</Tag.Root>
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
