import {
	ChakraProvider,
	createSystem,
	defaultConfig,
	defineSlotRecipe,
} from "@chakra-ui/react";
import { switchAnatomy } from "@chakra-ui/react/anatomy";
import type { ColorModeProviderProps } from "./color-mode";
import { ColorModeProvider } from "./color-mode";

/**
 * Chakra's `bg.emphasized` off track is 1.3:1 against the page in both modes.
 * gray.500 meets WCAG's 3:1 for controls (4.8:1 on white, about 4:1 on the
 * dark panel), and the white thumb stays visible on it. Merged into Chakra's
 * own switch recipe, so only this colour changes.
 */
const switchRecipe = defineSlotRecipe({
	slots: switchAnatomy.keys(),
	variants: {
		variant: {
			solid: { control: { bg: "gray.500" } },
		},
	},
});

const system = createSystem(defaultConfig, {
	theme: {
		tokens: {
			fonts: {
				body: { value: "'Sora', 'Sora Fallback', sans-serif" },
				heading: { value: "'Sora', 'Sora Fallback', sans-serif" },
			},
		},
		slotRecipes: { switch: switchRecipe },
	},
});

export function Provider(props: ColorModeProviderProps) {
	return (
		<ChakraProvider value={system}>
			<ColorModeProvider {...props}></ColorModeProvider>
		</ChakraProvider>
	);
}
