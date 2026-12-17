// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAllUsers } from "@/api/users";
import { en } from "@/i18n/english";
import type { InstanceUser } from "@/lib/types/userInfo";
import { queryKeys } from "@/queries/keys";
import { UserSettingsTab } from "./UserSettingsTab";

vi.mock("@/api/users", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/api/users")>()),
	getAllUsers: vi.fn(),
}));

vi.mock("@/utils/hooks/useCurrentUserId", () => ({
	useCurrentUserId: () => ({ userId: "user-bo", isLoaded: true }),
}));

const t = en.settings.users;

const USERS: Array<InstanceUser> = [
	{ id: "user-ada", username: "Ada", avatarColor: null, role: "Owner" },
	{ id: "user-bo", username: "Bo", avatarColor: null, role: "Member" },
];

let queryClient: QueryClient;

function renderTab() {
	render(
		<QueryClientProvider client={queryClient}>
			<ChakraProvider value={defaultSystem}>
				<UserSettingsTab />
			</ChakraProvider>
		</QueryClientProvider>,
	);
}

const rowOf = async (name: string) => {
	const row = (await screen.findByText(name)).closest("tr");
	if (!row) throw new Error(`${name} is not in the table`);
	return within(row);
};

beforeEach(() => {
	queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	vi.mocked(getAllUsers).mockReset();
});

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
	queryClient.clear();
});

describe("UserSettingsTab", () => {
	it("shows each user's role, and marks the signed-in user", async () => {
		vi.mocked(getAllUsers).mockResolvedValue(USERS);
		renderTab();

		const ada = await rowOf("Ada");
		expect(ada.getByText(t.roles.Owner)).toBeTruthy();
		expect(ada.queryByText(en.settings.workspaceAccess.you)).toBeNull();

		const bo = await rowOf("Bo");
		expect(bo.getByText(t.roles.Member)).toBeTruthy();
		expect(bo.getByText(en.settings.workspaceAccess.you)).toBeTruthy();
	});

	it("shows a loader until the list arrives", () => {
		vi.mocked(getAllUsers).mockReturnValue(new Promise(() => {}));
		renderTab();

		expect(screen.getByText(t.loading)).toBeTruthy();
		expect(screen.queryByRole("table")).toBeNull();
	});

	it("offers to try again when the list cannot be loaded", async () => {
		vi.mocked(getAllUsers).mockRejectedValueOnce(new Error("down"));
		vi.mocked(getAllUsers).mockResolvedValueOnce(USERS);
		renderTab();

		expect(await screen.findByText(t.loadFailed)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: t.tryAgain }));

		expect(await screen.findByText("Ada")).toBeTruthy();
		expect(screen.queryByText(t.loadFailed)).toBeNull();
	});

	it("keeps the list on screen when a refresh fails", async () => {
		queryClient.setQueryData(queryKeys.allUsers, USERS);
		vi.mocked(getAllUsers).mockRejectedValue(new Error("down"));
		renderTab();

		await queryClient.refetchQueries({ queryKey: queryKeys.allUsers });

		expect(queryClient.getQueryState(queryKeys.allUsers)?.status).toBe("error");
		expect(screen.getByText("Ada")).toBeTruthy();
		expect(screen.queryByText(t.loadFailed)).toBeNull();
	});
});
