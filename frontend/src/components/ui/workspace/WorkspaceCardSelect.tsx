import { HStack, Icon, SegmentGroup, Text, VStack } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { Info } from "lucide-react";
import { InfoTooltip } from "@/components/settings/UserPreferences";

export interface WorkspaceCardOption<T extends string> {
	value: T;
	label: string;
	description?: string;
	Icon: LucideIcon;
	disabled?: boolean;
	/** Why the option is disabled. Shown as text: tooltips fail on touch. */
	disabledTooltip?: string;
}

/**
 * Same pairs as the workspace badges: a `fg` token for the icon, and its
 * `subtle` token behind the selected segment, so contrast holds in both themes.
 */
function optionColors(value: string): { icon: string; indicator?: string } {
	switch (value) {
		case "free":
			return { icon: "fg.subtle" };
		case "premium":
			return { icon: "yellow.fg", indicator: "colors.yellow.subtle" };
		case "private":
			return { icon: "fg.muted" };
		case "shared":
			return { icon: "blue.fg", indicator: "colors.blue.subtle" };
		default:
			return { icon: "gray.fg" };
	}
}

/**
 * Compact segmented choice: label and segments on one row, and the selected
 * option's description underneath, so a list of workspaces stays short on
 * mobile.
 */
export function WorkspaceCardSelect<T extends string>({
	label,
	description,
	value,
	options,
	disabled = false,
	onRequestChange,
}: {
	label: string;
	description: string;
	value: T;
	options: Array<WorkspaceCardOption<T>>;
	disabled?: boolean;
	onRequestChange: (next: T) => void;
}) {
	const selected = options.find((opt) => opt.value === value);
	const indicatorBg = optionColors(value).indicator;
	// A fully disabled control has its own reason (e.g. owner only) elsewhere.
	const blockedHints = disabled
		? []
		: options
				.filter((opt) => opt.disabled && opt.disabledTooltip)
				.map((opt) => opt.disabledTooltip);

	return (
		<VStack align="stretch" gap="1.5">
			<HStack justify="space-between" align="center" gap="3" wrap="wrap">
				<HStack gap="1.5">
					<Text fontSize={{ base: "sm", md: "md" }} fontWeight="medium">
						{label}
					</Text>
					<InfoTooltip content={description} />
				</HStack>

				<SegmentGroup.Root
					size="sm"
					flex={{ base: "1", sm: "none" }}
					disabled={disabled}
					value={value}
					aria-label={label}
					onValueChange={(e) => {
						if (e.value == null || e.value === value) return;
						const next = options.find((opt) => opt.value === e.value);
						if (!next || next.disabled) return;
						onRequestChange(next.value);
					}}
					css={
						indicatorBg ? { "--segment-indicator-bg": indicatorBg } : undefined
					}
				>
					<SegmentGroup.Indicator />
					{options.map((opt) => {
						const OptIcon = opt.Icon;
						return (
							<SegmentGroup.Item
								key={opt.value}
								value={opt.value}
								disabled={opt.disabled}
								flex="1"
								justifyContent="center"
								gap="1.5"
								cursor={opt.disabled ? "not-allowed" : "pointer"}
							>
								<Icon size="sm" color={optionColors(opt.value).icon}>
									<OptIcon />
								</Icon>
								<SegmentGroup.ItemText>{opt.label}</SegmentGroup.ItemText>
								<SegmentGroup.ItemHiddenInput />
							</SegmentGroup.Item>
						);
					})}
				</SegmentGroup.Root>
			</HStack>

			{selected?.description ? (
				<Text fontSize="xs" color="fg.muted">
					{selected.description}
				</Text>
			) : null}
			{blockedHints.map((hint) => (
				<HStack key={hint} gap="1.5" align="flex-start">
					<Icon size="xs" color="fg.subtle" mt="0.5" flex="none">
						<Info />
					</Icon>
					<Text fontSize="xs" color="fg.subtle">
						{hint}
					</Text>
				</HStack>
			))}
		</VStack>
	);
}
