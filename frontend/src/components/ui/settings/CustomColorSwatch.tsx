import { Badge } from "@chakra-ui/react/badge";
import { Box } from "@chakra-ui/react/box";
import { Button } from "@chakra-ui/react/button";
import { Float } from "@chakra-ui/react/float";
import { HStack } from "@chakra-ui/react/stack";
import { Text } from "@chakra-ui/react/text";
import { useAtomValue } from "jotai";
import { translations } from "@/i18n/translations";
import { colorLabel } from "@/lib/colorLabel";
import type { BoardColor } from "@/lib/types/board";
import { LocaleAtom } from "@/utils/jotai/Locale";

interface ColorSwatchProps {
	color: BoardColor;
	isActive: boolean;
	/** Without the "Active" badge a border marks the colour, for a form that says itself whether it is saved. */
	showActiveBadge?: boolean;
	onSelect: () => void;
}

export function CustomColorSwatch({
	color,
	isActive,
	showActiveBadge = true,
	onSelect,
}: ColorSwatchProps) {
	const locale = useAtomValue(LocaleAtom);

	return (
		<Button
			size="sm"
			h="10"
			variant="outline"
			color={color.hexCode}
			aria-pressed={isActive}
			borderColor={isActive && !showActiveBadge ? color.hexCode : undefined}
			bg={isActive ? `${color.hexCode}25` : "transparent"}
			_hover={{
				bg: `${color.hexCode}25`,
				borderColor: color.hexCode,
			}}
			_focusVisible={{
				boxShadow: `0 0 0 2px ${color.hexCode}55`,
			}}
			onClick={onSelect}
			justifyContent="flex-start"
		>
			<HStack align="center">
				<Box
					ms={"-2"}
					w="0.9rem"
					h="0.9rem"
					rounded="full"
					bg={color.hexCode}
				/>
				<Text fontSize="sm" color="fg">
					{colorLabel(color.name, locale)}
				</Text>
				{isActive && showActiveBadge && (
					<Float offsetX="5" offsetY="1">
						<Badge colorPalette="green">
							{translations[locale].common.activeColorBadge}
						</Badge>
					</Float>
				)}
			</HStack>
		</Button>
	);
}
