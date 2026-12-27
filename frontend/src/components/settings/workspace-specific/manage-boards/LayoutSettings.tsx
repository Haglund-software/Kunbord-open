import { Flex, SegmentGroup, Switch, Text } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { ControlRow } from "@/components/settings/UserPreferences";
import { translations } from "@/i18n/translations";
import type { WorkspacePreferences } from "@/lib/types/workspaceSettings";
import { BoardColumnLayout, CardDensity } from "@/lib/types/workspaceSettings";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** How the board page shows the workspace's boards. Only the owner can change it. */
export function LayoutSettings({
	preferences,
	readOnly,
	onChange,
}: {
	preferences: WorkspacePreferences;
	readOnly: boolean;
	onChange: (change: Partial<WorkspacePreferences>) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.userPreferences;

	return (
		<>
			<Flex columnGap="8" flexWrap="wrap">
				<ControlRow
					label={t.controls.columnLayout}
					description={t.controls.columnLayoutDescription}
				>
					<NumberSegments
						label={t.controls.columnLayout}
						disabled={readOnly}
						value={preferences.columnLayout}
						options={[
							{ value: BoardColumnLayout.Auto, label: t.options.auto },
							{ value: BoardColumnLayout.Two, label: "2" },
							{ value: BoardColumnLayout.Three, label: "3" },
							{ value: BoardColumnLayout.Four, label: "4" },
						]}
						onChange={(columnLayout) => onChange({ columnLayout })}
					/>
				</ControlRow>
				<ControlRow
					label={t.controls.cardDensity}
					description={t.controls.cardDensityDescription}
				>
					<NumberSegments
						label={t.controls.cardDensity}
						disabled={readOnly}
						value={preferences.cardDensity}
						options={[
							{ value: CardDensity.Compact, label: t.options.compact },
							{ value: CardDensity.Default, label: t.options.default },
							{ value: CardDensity.Comfortable, label: t.options.comfortable },
						]}
						onChange={(cardDensity) => onChange({ cardDensity })}
					/>
				</ControlRow>
				<ControlRow
					label={t.controls.wrapColumns}
					description={t.controls.wrapColumnsDescription}
				>
					<Switch.Root
						size="md"
						// As tall as the segments beside it.
						h="9"
						disabled={readOnly}
						checked={preferences.wrapColumns}
						onCheckedChange={(e) => onChange({ wrapColumns: e.checked })}
					>
						<Switch.HiddenInput aria-label={t.controls.wrapColumns} />
						<Switch.Control>
							<Switch.Thumb />
						</Switch.Control>
					</Switch.Root>
				</ControlRow>
			</Flex>
			{readOnly && (
				<Text color="fg.muted" fontSize="sm">
					{translations[locale].settings.board.layout.ownerOnlyHint}
				</Text>
			)}
		</>
	);
}

function NumberSegments<T extends number>({
	label,
	value,
	options,
	disabled,
	onChange,
}: {
	label: string;
	value: T;
	options: Array<{ value: T; label: string }>;
	disabled: boolean;
	onChange: (value: T) => void;
}) {
	return (
		<SegmentGroup.Root
			size="md"
			aria-label={label}
			disabled={disabled}
			value={String(value)}
			onValueChange={(e) => {
				const picked = options.find(
					(option) => String(option.value) === e.value,
				);
				if (picked && picked.value !== value) onChange(picked.value);
			}}
		>
			<SegmentGroup.Indicator />
			{options.map((option) => (
				<SegmentGroup.Item key={option.value} value={String(option.value)}>
					<SegmentGroup.ItemText>{option.label}</SegmentGroup.ItemText>
					<SegmentGroup.ItemHiddenInput />
				</SegmentGroup.Item>
			))}
		</SegmentGroup.Root>
	);
}
