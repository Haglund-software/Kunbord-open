import { Box } from "@chakra-ui/react/box";
import { Button } from "@chakra-ui/react/button";
import { HStack } from "@chakra-ui/react/stack";
import { Text } from "@chakra-ui/react/text";
import { useAtomValue } from "jotai";
import { colorLabel } from "@/lib/colorLabel";
import type { BoardColor } from "@/lib/types/board";
import { LocaleAtom } from "@/utils/jotai/Locale";

interface ColorSwatchProps {
	color: BoardColor;
	/** Picked in the form, which may not be saved yet. */
	isActive: boolean;
	onSelect: () => void;
}

export function CustomColorSwatch({
	color,
	isActive,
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
			// Not the colour itself: a yellow or lime border barely shows on white.
			borderColor={isActive ? "fg" : undefined}
			bg={isActive ? `${color.hexCode}25` : "transparent"}
			_hover={{
				bg: `${color.hexCode}25`,
				borderColor: isActive ? "fg" : color.hexCode,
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
			</HStack>
		</Button>
	);
}
