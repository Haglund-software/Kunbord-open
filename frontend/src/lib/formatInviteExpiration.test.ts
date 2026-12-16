import { describe, expect, it } from "vitest";
import {
	formatInviteExpiration,
	isInviteVisible,
} from "@/lib/formatInviteExpiration";

const labels = {
	expiresInMinutes: (n: number) => `in ${n}m`,
	expiresInHours: (n: number) => `in ${n}hrs`,
	expiredAgoMinutes: (n: number) => `${n}m ago`,
	expiredAgoHours: (n: number) => `${n}hrs ago`,
	invalidExpiration: "Invalid expiration",
};

const now = Date.parse("2026-09-11T12:00:00.000Z");

describe("formatInviteExpiration", () => {
	it("formats remaining minutes when under 60 minutes", () => {
		expect(
			formatInviteExpiration("2026-09-11T12:30:00.000Z", labels, now),
		).toEqual({
			expirationText: "in 30m",
			isExpired: false,
		});
	});

	it("formats 59 minutes as minutes", () => {
		expect(
			formatInviteExpiration("2026-09-11T12:59:00.000Z", labels, now),
		).toEqual({
			expirationText: "in 59m",
			isExpired: false,
		});
	});

	it("formats 60 minutes as 1 hour", () => {
		expect(
			formatInviteExpiration("2026-09-11T13:00:00.000Z", labels, now),
		).toEqual({
			expirationText: "in 1hrs",
			isExpired: false,
		});
	});

	it("formats 90 minutes as 2 hours", () => {
		expect(
			formatInviteExpiration("2026-09-11T13:30:00.000Z", labels, now),
		).toEqual({
			expirationText: "in 2hrs",
			isExpired: false,
		});
	});

	it("formats 10 minutes ago", () => {
		expect(
			formatInviteExpiration("2026-09-11T11:50:00.000Z", labels, now),
		).toEqual({
			expirationText: "10m ago",
			isExpired: true,
		});
	});

	it("formats 59 minutes ago as minutes", () => {
		expect(
			formatInviteExpiration("2026-09-11T11:01:00.000Z", labels, now),
		).toEqual({
			expirationText: "59m ago",
			isExpired: true,
		});
	});

	it("formats 1 hour ago", () => {
		expect(
			formatInviteExpiration("2026-09-11T11:00:00.000Z", labels, now),
		).toEqual({
			expirationText: "1hrs ago",
			isExpired: true,
		});
	});

	it("formats 24 hours ago", () => {
		expect(
			formatInviteExpiration("2026-09-10T12:00:00.000Z", labels, now),
		).toEqual({
			expirationText: "24hrs ago",
			isExpired: true,
		});
	});

	it("returns invalid for unparseable dates", () => {
		expect(formatInviteExpiration("not-a-date", labels, now)).toEqual({
			expirationText: "Invalid expiration",
			isExpired: false,
			error: "Invalid expiration date",
		});
	});
});

describe("isInviteVisible", () => {
	it("keeps invites that expired exactly 24 hours ago", () => {
		expect(isInviteVisible("2026-09-10T12:00:00.000Z", now)).toBe(true);
	});

	it("hides invites that expired more than 24 hours ago", () => {
		expect(isInviteVisible("2026-09-10T11:59:59.999Z", now)).toBe(false);
	});

	it("keeps unparseable dates so they can show an invalid label", () => {
		expect(isInviteVisible("not-a-date", now)).toBe(true);
	});

	it("keeps future invites", () => {
		expect(isInviteVisible("2026-09-11T12:30:00.000Z", now)).toBe(true);
	});
});
