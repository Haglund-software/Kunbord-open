import { Box, Icon, Tag } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import { PRIORITY_PRESENTATION } from "@/lib/priorityPresentation";
import type { Priorities } from "@/lib/types/item";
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
