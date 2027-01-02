// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { en } from "@/i18n/english";
import type { WorkspaceAppearance } from "@/lib/types/workspace";
import { WorkspaceAppearancePicker } from "./WorkspaceAppearancePicker";

const t = en.settings.workspace.manager.appearance;
const onChange = vi.fn();

function Picker({ initial }: { initial: WorkspaceAppearance }) {
	const [value, setValue] = useState(initial);
	return (
		<WorkspaceAppearancePicker
			name="Garden"
			value={value}
			onChange={(next) => {
				onChange(next);
				setValue(next);
			}}
		/>
	);
}

const renderPicker = (
	initial: WorkspaceAppearance = { icon: null, colorId: null },
) =>
	render(
		<ChakraProvider value={defaultSystem}>
			<Picker initial={initial} />
		</ChakraProvider>,
	);

const radio = (group: string, name: string) =>
	within(
		screen.getByRole("radiogroup", { name: group }),
	).getByRole<HTMLInputElement>("radio", { name });
const pick = (group: string, name: string) =>
	act(async () => {
		fireEvent.click(radio(group, name));
	});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("WorkspaceAppearancePicker", () => {
	it("starts without an icon, in the default colour", () => {
		renderPicker();

		expect(radio(t.iconLabel, t.noIcon).checked).toBe(true);
		expect(radio(t.colorLabel, t.defaultColor("Gray")).checked).toBe(true);
	});

	it("follows the icon's colour until one is chosen, and keeps that one", async () => {
		const blue = STATIC_BOARD_COLORS.find((c) => c.name === "Blue");
		renderPicker();

		await pick(t.iconLabel, t.iconNames.duck);
		expect(onChange).toHaveBeenLastCalledWith({ icon: "duck", colorId: null });
		expect(radio(t.colorLabel, t.defaultColor("Yellow")).checked).toBe(true);

		await pick(t.colorLabel, "Blue");
		await pick(t.iconLabel, t.iconNames.rose);
		expect(onChange).toHaveBeenLastCalledWith({
			icon: "rose",
			colorId: blue?.id,
		});
		expect(radio(t.colorLabel, "Blue").checked).toBe(true);
	});

	it("can go back to no icon and the default colour", async () => {
		const red = STATIC_BOARD_COLORS.find((c) => c.name === "Red");
		renderPicker({ icon: "bird", colorId: red?.id ?? null });

		await pick(t.colorLabel, t.defaultColor("Blue"));
		expect(onChange).toHaveBeenLastCalledWith({ icon: "bird", colorId: null });
		await pick(t.iconLabel, t.noIcon);
		expect(onChange).toHaveBeenLastCalledWith({ icon: null, colorId: null });
	});
});
