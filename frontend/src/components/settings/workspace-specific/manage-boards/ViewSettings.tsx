import { Flex, Heading, Stack, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { SwitchRow } from "@/components/settings/UserPreferences";
import { translations } from "@/i18n/translations";
import type { UserWorkspaceSettings } from "@/lib/types/userWorkspaceSettings";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** What the workspace's boards show the user. Everyone chooses their own, whatever their access. */
export function ViewSettings({
	settings,
	onChange,
}: {
	settings: UserWorkspaceSettings;
	onChange: (change: Partial<UserWorkspaceSettings>) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.board.layout;
	const { controls } = translations[locale].settings.userPreferences;

	return (
		<Stack gap="1">
			<Heading as="h3" size="sm">
				{t.viewHeading}
			</Heading>
			<Text color="fg.muted" fontSize="sm">
				{t.viewSubheading}
			</Text>
			<Flex columnGap="8" flexWrap="wrap">
				<SwitchRow
					label={controls.itemCount}
					description={controls.itemCountDescription}
					checked={settings.showItemCount}
					onChange={(showItemCount) => onChange({ showItemCount })}
				/>
				<SwitchRow
					label={controls.boardDescriptions}
					description={controls.boardDescriptionsDescription}
					checked={settings.showBoardDescriptions}
					onChange={(showBoardDescriptions) =>
						onChange({ showBoardDescriptions })
					}
				/>
				<SwitchRow
					label={controls.stripedBoards}
					description={controls.stripedBoardsDescription}
					checked={settings.stripedBoards}
					onChange={(stripedBoards) => onChange({ stripedBoards })}
				/>
				<SwitchRow
					label={controls.boardTableSwitch}
					description={controls.boardTableSwitchDescription}
					checked={settings.showBoardTableSwitch}
					onChange={(showBoardTableSwitch) =>
						onChange({ showBoardTableSwitch })
					}
				/>
			</Flex>
		</Stack>
	);
}
