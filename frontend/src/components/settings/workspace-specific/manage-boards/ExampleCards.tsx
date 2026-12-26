import { Text } from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import {
	CARD_DENSITY_STYLES,
	LIST_DENSITY_STYLES,
	restingCardBg,
} from "@/components/board/card/cardStyles";
import { ItemPriorityChip } from "@/components/item/ItemChips";
import { translations } from "@/i18n/translations";
import { useAuth } from "@/lib/auth/session";
import { Priorities } from "@/lib/types/item";
import { DEFAULT_USER_PREFERENCES } from "@/lib/types/userPreferences";
import type { CardDensity } from "@/lib/types/workspaceSettings";
import { userPreferencesQuery } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Two made-up cards, looking like the real ones on a board (ColumnItems,
 * KanbanCardFrame) so the card density shows. Only a picture: screen readers
 * skip them.
 */
export function ExampleCards({
	color,
	density,
}: {
	color: string;
	density: CardDensity;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board.layout.example;
	const { userId } = useAuth();
	const { data: preferences } = useQuery(userPreferencesQuery(userId, true));
	const striped =
		preferences?.stripedBoards ?? DEFAULT_USER_PREFERENCES.stripedBoards;

	return (
		<Box aria-hidden {...LIST_DENSITY_STYLES[density]}>
			<ExampleCard
				bg={restingCardBg(color, false)}
				density={density}
				name={t.name}
			/>
			<ExampleCard
				bg={restingCardBg(color, striped)}
				density={density}
				name={t.otherName}
			>
				<Text color="fg/85" fontSize="xs" mt="1" lineHeight="tall">
					{t.description}
				</Text>
				<Box pt="2" mt="2">
					<ItemPriorityChip itemPriority={Priorities.High} />
				</Box>
			</ExampleCard>
		</Box>
	);
}

function ExampleCard({
	bg,
	density,
	name,
	children,
}: {
	bg: string;
	density: CardDensity;
	name: string;
	children?: ReactNode;
}) {
	return (
		<Box {...CARD_DENSITY_STYLES[density]} minH="14" rounded="md" bg={bg}>
			<Text fontSize="sm" fontWeight="medium" lineHeight="tall">
				{name}
			</Text>
			{children}
		</Box>
	);
}
