import {
	Box,
	Flex,
	HStack,
	RadioGroup,
	type SystemStyleObject,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { WorkspaceIconTile } from "@/components/ui/workspace/WorkspaceIconTile";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { translations } from "@/i18n/translations";
import { colorLabel } from "@/lib/colorLabel";
import type { WorkspaceAppearance } from "@/lib/types/workspace";
import {
	defaultWorkspaceColor,
	isWorkspaceIcon,
	WORKSPACE_ICON_NAMES,
} from "@/lib/workspace/workspaceAppearance";
import { LocaleAtom } from "@/utils/jotai/Locale";

const NO_ICON = "none";
const DEFAULT_COLOR = "default";

/** An outline, not a shadow: shadows disappear in forced colours mode. */
const optionStyles: SystemStyleObject = {
	cursor: "pointer",
	outline: "2px solid transparent",
	outlineOffset: "2px",
	_hover: { outlineColor: "border.emphasized" },
	_checked: { outlineColor: "fg" },
	_focusVisible: { outlineColor: "blue.focusRing" },
};

/** `title` names the option for the mouse, the hidden text for screen readers. */
function Option({
	value,
	label,
	rounded,
	children,
}: {
	value: string;
	label: string;
	rounded: string;
	children: ReactNode;
}) {
	return (
		<RadioGroup.Item
			value={value}
			title={label}
			rounded={rounded}
			css={optionStyles}
		>
			<RadioGroup.ItemHiddenInput />
			{children}
			<RadioGroup.ItemText srOnly>{label}</RadioGroup.ItemText>
		</RadioGroup.Item>
	);
}

/** What is selected, in words: some colours are hard to tell apart. */
function GroupHeading({ label, value }: { label: string; value: string }) {
	return (
		<HStack gap="2" mb="2">
			<RadioGroup.Label>{label}</RadioGroup.Label>
			<Text fontSize="sm" color="fg.muted">
				{value}
			</Text>
		</HStack>
	);
}

function ColorDot({ hexCode }: { hexCode: string }) {
	return (
		<Box
			as="span"
			aria-hidden="true"
			boxSize="6"
			rounded="full"
			bg={hexCode}
			css={{ forcedColorAdjust: "none" }}
		/>
	);
}

/** The icons show in the chosen colour, so they are also the preview. */
export function WorkspaceAppearancePicker({
	name,
	value,
	onChange,
}: {
	/** The workspace's name, for the letter that stands in for an icon. */
	name: string;
	value: WorkspaceAppearance;
	onChange: (value: WorkspaceAppearance) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager.appearance;
	const { icon, colorId } = value;

	const defaultColor = defaultWorkspaceColor(icon);
	const defaultColorText = t.defaultColor(
		colorLabel(defaultColor.name, locale),
	);
	const chosenColor = STATIC_BOARD_COLORS.find((c) => c.id === colorId);

	return (
		<VStack align="stretch" gap="5">
			<RadioGroup.Root
				value={icon ?? NO_ICON}
				onValueChange={(e) =>
					onChange({ colorId, icon: isWorkspaceIcon(e.value) ? e.value : null })
				}
			>
				<GroupHeading
					label={t.iconLabel}
					value={icon ? t.iconNames[icon] : t.noIcon}
				/>
				<Flex wrap="wrap" gap="2.5">
					<Option value={NO_ICON} label={t.noIcon} rounded="md">
						<WorkspaceIconTile
							workspace={{ name: name.trim() || "A", colorId }}
						/>
					</Option>
					{WORKSPACE_ICON_NAMES.map((option) => (
						<Option
							key={option}
							value={option}
							label={t.iconNames[option]}
							rounded="md"
						>
							<WorkspaceIconTile workspace={{ name, icon: option, colorId }} />
						</Option>
					))}
				</Flex>
			</RadioGroup.Root>

			<RadioGroup.Root
				value={chosenColor?.id ?? DEFAULT_COLOR}
				onValueChange={(e) =>
					onChange({
						icon,
						colorId: e.value === DEFAULT_COLOR ? null : e.value,
					})
				}
			>
				<GroupHeading
					label={t.colorLabel}
					value={
						chosenColor
							? colorLabel(chosenColor.name, locale)
							: defaultColorText
					}
				/>
				<Flex wrap="wrap" gap="2.5" align="center">
					<Option value={DEFAULT_COLOR} label={defaultColorText} rounded="full">
						<HStack
							as="span"
							aria-hidden="true"
							gap="1.5"
							pe="2.5"
							rounded="full"
							bg="bg.emphasized"
							fontSize="sm"
						>
							<ColorDot hexCode={defaultColor.hexCode} />
							{t.defaultColorShort}
						</HStack>
					</Option>
					{STATIC_BOARD_COLORS.map((color) => (
						<Option
							key={color.id}
							value={color.id}
							label={colorLabel(color.name, locale)}
							rounded="full"
						>
							<ColorDot hexCode={color.hexCode} />
						</Option>
					))}
				</Flex>
			</RadioGroup.Root>
		</VStack>
	);
}
