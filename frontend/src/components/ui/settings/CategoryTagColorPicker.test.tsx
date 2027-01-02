// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { en } from "@/i18n/english";
import { colorLabel } from "@/lib/colorLabel";
import type { BoardColor } from "@/lib/types/board";
import { CategoryTagColorPicker } from "./CategoryTagColorPicker";

const t = en.settings.categories.manager;
const [COLOR] = STATIC_BOARD_COLORS as [BoardColor];

function Form() {
	const [color, setColor] = useState("");
	return (
		<ChakraProvider value={defaultSystem}>
			<CategoryTagColorPicker
				colorsArray={STATIC_BOARD_COLORS}
				selectedColor={color}
				onSelectColor={setColor}
				tagColorLabel={t.tagColor}
				noColorLabel={t.noColor}
			/>
		</ChakraProvider>
	);
}

// Vitest runs without globals, so Testing Library does not clean up itself.
afterEach(cleanup);

it("marks the picked color, or that there is none, without calling it active", () => {
	render(<Form />);
	const pressed = () =>
		screen
			.getAllByRole("button", { pressed: true })
			.map((button) => button.textContent);
	// Only the name: nothing that says it is in use before the form is saved.
	expect(pressed()).toEqual([t.noColor]);

	const name = colorLabel(COLOR.name, "en");
	fireEvent.click(screen.getByRole("button", { name }));
	expect(pressed()).toEqual([name]);
});
