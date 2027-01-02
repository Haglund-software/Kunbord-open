// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getUserInfo } from "@/api/users";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import { en } from "@/i18n/english";
import { colorLabel } from "@/lib/colorLabel";
import type { BoardColor } from "@/lib/types/board";
import { ProfileSettingsTab } from "./ProfileSettingsTab";

vi.mock("@/api/users", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/users")>()),
	getUserInfo: vi.fn(),
}));

const t = en.settings.profile;
const [SAVED, OTHER] = STATIC_BOARD_COLORS as [BoardColor, BoardColor];

const swatchOf = (color: BoardColor) =>
	screen.findByRole<HTMLButtonElement>("button", {
		name: colorLabel(color.name, "en"),
	});

let queryClient: QueryClient;

beforeEach(() => {
	queryClient = new QueryClient();
	vi.mocked(getUserInfo).mockResolvedValue({
		id: "user-ada",
		username: "Ada",
		avatarColor: SAVED,
	} as Awaited<ReturnType<typeof getUserInfo>>);
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
});

it("marks the picked colour without calling it active before it is saved", async () => {
	render(
		<QueryClientProvider client={queryClient}>
			<ChakraProvider value={defaultSystem}>
				<ProfileSettingsTab />
			</ChakraProvider>
		</QueryClientProvider>,
	);

	const saved = await swatchOf(SAVED);
	const other = await swatchOf(OTHER);
	const save = screen.getByRole<HTMLButtonElement>("button", { name: t.save });
	expect(saved.getAttribute("aria-pressed")).toBe("true");
	expect(save.disabled).toBe(true);

	fireEvent.click(other);

	expect(other.getAttribute("aria-pressed")).toBe("true");
	expect(saved.getAttribute("aria-pressed")).toBe("false");
	expect(save.disabled).toBe(false);
	// Only its name: nothing that says it is in use.
	expect(other.textContent).toBe(colorLabel(OTHER.name, "en"));
});
