// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserLocale } from "@/i18n/browserLocale";
import { en } from "@/i18n/english";
import { no } from "@/i18n/norsk";
import { BoardTemplateId } from "@/lib/types/board";
import { SelectBoardTemplates } from "./SelectBoardTemplates";

vi.mock("@/i18n/browserLocale", () => ({ browserLocale: vi.fn() }));

const t = en.boardTemplates;
const tNo = no.boardTemplates;
const onSelect = vi.fn();

function renderScreen(
	props: Partial<ComponentProps<typeof SelectBoardTemplates>> = {},
) {
	render(
		<ChakraProvider value={defaultSystem}>
			<SelectBoardTemplates
				locale="en"
				canSelect
				showSetup
				showAiChoice
				workspaceName="Mine"
				aiEnabled={false}
				completedOnboarding={false}
				onSelect={onSelect}
				{...props}
			/>
		</ChakraProvider>,
	);
}

const nameField = () => screen.getByRole<HTMLInputElement>("textbox");
const useButtons = (label: string = t.useTemplate) =>
	screen.getAllByRole<HTMLButtonElement>("button", { name: label });
const pick = (label: string) =>
	act(async () => {
		fireEvent.click(screen.getByRole("radio", { name: label }));
	});
const apply = (button: HTMLElement) =>
	act(async () => {
		fireEvent.click(button);
	});

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(browserLocale).mockReturnValue(null);
	onSelect.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("SelectBoardTemplates", () => {
	it("leaves out the AI choice for someone who can't use AI, and keeps the setting", async () => {
		renderScreen({ showAiChoice: false, aiEnabled: true });

		expect(screen.queryByRole("radio", { name: t.setup.aiOn })).toBeNull();
		const [use] = useButtons();
		if (!use) throw new Error("There are no templates");
		await apply(use);

		expect(onSelect.mock.calls[0]?.[0].setup.aiEnabled).toBe(true);
	});

	it("shows each template's columns in order, in their board colours", () => {
		renderScreen({ showSetup: false });

		const names: Array<string> = [
			...t.threeColumn.boardNames,
			...t.fourColumn.boardNames,
		];
		const columns = screen
			.getAllByText((text) => names.includes(text))
			.map((name) => {
				const stripe = name.previousElementSibling;
				return [
					name.textContent,
					stripe && getComputedStyle(stripe).backgroundColor,
				];
			});
		const gray = "rgb(127, 140, 141)";
		const orange = "rgb(230, 126, 34)";
		const blue = "rgb(52, 152, 219)";
		const green = "rgb(46, 204, 113)";
		expect(columns).toEqual([
			["To do", gray],
			["In Progress", orange],
			["Completed", green],
			["Backlog", gray],
			["In Progress", orange],
			["Review", blue],
			["Completed", green],
		]);
	});

	it("applies a template with the choices made above it", async () => {
		renderScreen();
		fireEvent.change(nameField(), { target: { value: "  Home  " } });
		await pick("Norsk");
		await pick(tNo.setup.aiOn);
		await apply(useButtons(tNo.useTemplate)[1]);

		expect(onSelect).toHaveBeenCalledWith({
			templateId: BoardTemplateId.four,
			locale: "no",
			setup: { name: "Home", aiEnabled: true },
		});
	});

	it("leaves the setup out when it is hidden", async () => {
		renderScreen({ showSetup: false });
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(screen.getByText(t.subtitle)).toBeTruthy();

		await apply(useButtons()[0]);
		expect(onSelect.mock.calls[0][0].setup).toBeUndefined();
		expect(onSelect).toHaveBeenCalledWith(
			expect.objectContaining({
				templateId: BoardTemplateId.three,
				locale: "en",
			}),
		);
	});

	it("translates a default name with the language, but keeps a typed one", async () => {
		renderScreen({ workspaceName: t.setup.defaultWorkspaceName });
		expect(nameField().value).toBe(t.setup.defaultWorkspaceName);
		await pick("Norsk");
		expect(nameField().value).toBe(tNo.setup.defaultWorkspaceName);

		fireEvent.change(nameField(), { target: { value: "Hytta" } });
		await pick("English");
		expect(nameField().value).toBe("Hytta");
	});

	it("starts in the browser's language only for a new account's first workspace", () => {
		vi.mocked(browserLocale).mockReturnValue("no");
		const workspaceName = t.setup.defaultWorkspaceName;

		renderScreen({ workspaceName });
		expect(screen.getByText(tNo.title)).toBeTruthy();
		cleanup();

		renderScreen({ workspaceName, completedOnboarding: true });
		expect(screen.getByText(t.title)).toBeTruthy();
		cleanup();

		renderScreen({ workspaceName: "Mine" });
		expect(screen.getByText(t.title)).toBeTruthy();
	});

	it("needs a name", async () => {
		renderScreen();
		fireEvent.change(nameField(), { target: { value: "  " } });
		expect(screen.getByText(t.setup.nameRequired)).toBeTruthy();
		expect(useButtons().every((button) => button.disabled)).toBe(true);
	});

	it("shows collaborators the templates without letting them pick one", () => {
		renderScreen({ canSelect: false, showSetup: false });
		expect(screen.getByText(t.adminOnlySubtitle)).toBeTruthy();
		expect(useButtons().every((button) => button.disabled)).toBe(true);
	});

	it("applies one template at a time, and can try again after a failure", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		let fail = (_error: Error) => {};
		onSelect.mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					fail = reject;
				}),
		);
		renderScreen();
		const [classic, extended] = useButtons();
		act(() => {
			fireEvent.click(classic);
			fireEvent.click(extended);
		});
		expect(onSelect).toHaveBeenCalledTimes(1);
		expect(extended.disabled).toBe(true);
		expect(nameField().disabled).toBe(true);

		await act(async () => fail(new Error("down")));
		await apply(useButtons()[1]);
		expect(onSelect).toHaveBeenCalledTimes(2);
	});
});
