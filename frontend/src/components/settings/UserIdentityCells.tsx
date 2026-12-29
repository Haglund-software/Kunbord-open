import type { SystemStyleObject, TableCellProps } from "@chakra-ui/react";
import { Badge, HStack, Table, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { CollaboratorAvatar } from "@/components/ui/common/CollaboratorAvatar";
import { Tooltip } from "@/components/ui/common/tooltip";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Keeps a column in view while the table scrolls sideways, for the names: otherwise nothing says whose row it is.
 * It takes the row's background, which must be opaque, or what scrolls under it shows through.
 */
export const stickyColumn: SystemStyleObject = {
	position: "sticky",
	insetInlineStart: 0,
	zIndex: 1,
	bg: "inherit",
};

/** The first two cells of a row about a person: their avatar, and their name with "You" on the viewer's own row. */
export function UserIdentityCells({
	name,
	hexCode,
	isActiveUser,
	nameMaxW = "16rem",
	stickyName = false,
}: {
	name: string;
	hexCode: string | undefined;
	isActiveUser: boolean;
	/** Longer names are cut off, and shown in full in the tooltip. */
	nameMaxW?: TableCellProps["maxW"];
	/** With `stickyColumn` on the name's header too. */
	stickyName?: boolean;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;

	return (
		<>
			<Table.Cell w="12">
				<CollaboratorAvatar
					avatarUrl={undefined}
					name={name}
					hexCode={hexCode}
				/>
			</Table.Cell>
			<Table.Cell
				maxW={nameMaxW}
				overflow="hidden"
				css={stickyName ? stickyColumn : undefined}
			>
				<HStack gap="2" minW="0">
					<Tooltip
						content={name}
						disabled={!name}
						openDelay={300}
						showArrow
						contentProps={{ maxW: "20rem" }}
					>
						<Text fontSize="sm" fontWeight="medium" truncate>
							{name}
						</Text>
					</Tooltip>
					{isActiveUser && (
						<Badge
							colorPalette={"green"}
							size="sm"
							variant="subtle"
							flexShrink={0}
						>
							{t.you}
						</Badge>
					)}
				</HStack>
			</Table.Cell>
		</>
	);
}
