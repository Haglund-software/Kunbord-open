// @vitest-environment jsdom

import { ChakraProvider, defaultSystem } from "@chakra-ui/react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { en } from "@/i18n/english";
import { AiTokenMeter } from "./AiTokenMeter";
import { UsageBreakdownList } from "./UsageBreakdownList";

const t = en.settings.aiUsage;

function renderMeter(limit: number | null) {
	render(
		<ChakraProvider value={defaultSystem}>
			<AiTokenMeter
				used={12_000}
				limit={limit}
				label={t.meterLabel}
				info={t.meterInfo}
				infoAriaLabel={t.meterInfoAriaLabel}
				primary="primary line"
				resetsOn="1 January 2027"
			/>
		</ChakraProvider>,
	);
}

function renderBreakdown(limit: number | null) {
	render(
		<ChakraProvider value={defaultSystem}>
			<UsageBreakdownList
				limit={limit}
				rows={[{ key: "a", label: "Board work", totalTokens: 12_000 }]}
			/>
		</ChakraProvider>,
	);
}

afterEach(() => {
	// Vitest runs without globals, so Testing Library does not clean up itself.
	cleanup();
});

describe("AiTokenMeter", () => {
	it("shows the share of a limited pool on a bar", () => {
		renderMeter(100_000);
		expect(screen.getByRole("progressbar")).toBeTruthy();
		expect(screen.queryByText(t.noMonthlyLimit)).toBeNull();
	});

	it("shows no bar, only the usage, for a pool with no limit", () => {
		renderMeter(null);
		expect(screen.queryByRole("progressbar")).toBeNull();
		expect(screen.getByText(t.noMonthlyLimit)).toBeTruthy();
		expect(screen.getByText("primary line")).toBeTruthy();
		expect(screen.getByText(t.resetsOn("1 January 2027"))).toBeTruthy();
	});
});

describe("UsageBreakdownList", () => {
	it("draws a bar for each row's share of a limited pool", () => {
		renderBreakdown(100_000);
		expect(screen.getByRole("progressbar")).toBeTruthy();
	});

	it("shows only the tokens when the pool has no limit", () => {
		renderBreakdown(null);
		expect(screen.queryByRole("progressbar")).toBeNull();
		expect(screen.getByText(t.memberUsage("12,000"))).toBeTruthy();
	});
});
