import {
	Badge,
	Box,
	Button,
	Float,
	HStack,
	SimpleGrid,
	Text,
} from "@chakra-ui/react";
import { CustomColorSwatch } from "@/components/ui/settings/CustomColorSwatch";
import type { BoardColor } from "@/lib/types/board";

export function CategoryTagColorPicker({
	colorsArray,
	selectedColor,
	onSelectColor,
	tagColorLabel,
	noColorLabel,
	activeColorLabel,
}: {
	colorsArray: Array<BoardColor>;
	selectedColor: string;
	onSelectColor: (colorId: string) => void;
	tagColorLabel: string;
	noColorLabel: string;
	activeColorLabel: string;
}) {
	return (
		<Box>
			<Text fontSize="sm" fontWeight="medium" mb="3">
				{tagColorLabel}
			</Text>
			<SimpleGrid gap={2} columns={{ base: 2, sm: 3 }}>
				<Button
					size="sm"
					h="10"
					variant="outline"
					bg={selectedColor === "" ? "bg.subtle" : "transparent"}
					_hover={{ bg: "bg.subtle" }}
					onClick={() => onSelectColor("")}
					justifyContent="flex-start"
					position="relative"
				>
					<HStack align="center">
						<Box
							ms="-2"
							w="0.9rem"
							h="0.9rem"
							rounded="full"
							borderWidth="1.5px"
							borderStyle="dashed"
							borderColor="border.muted"
							flexShrink={0}
						/>
						<Text fontSize="sm" color="fg.muted">
							{noColorLabel}
						</Text>
						{selectedColor === "" && (
							<Float offsetX="5" offsetY="1">
								<Badge colorPalette="green">{activeColorLabel}</Badge>
							</Float>
						)}
					</HStack>
				</Button>
				{colorsArray.map((color) => (
					<CustomColorSwatch
						key={color.id}
						color={color}
						isActive={selectedColor === color.id}
						onSelect={() => onSelectColor(color.id)}
					/>
				))}
			</SimpleGrid>
		</Box>
	);
}
