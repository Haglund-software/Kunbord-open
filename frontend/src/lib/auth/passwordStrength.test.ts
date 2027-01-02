import { describe, expect, it } from "vitest";
import { passwordStrength } from "@/lib/auth/passwordStrength";

describe("passwordStrength", () => {
	it.each([
		["", "weak"],
		["tjqmzkwvxrlp", "weak"],
		["tjqmzk7wvxrl", "medium"],
		["Tjqmzk7wvxrlpf", "strong"],
		["Tjqmzk7wvxrlpf!d", "very-strong"],
	] as const)("rates %j as %s", (password, strength) => {
		expect(passwordStrength(password, 12)).toBe(strength);
	});

	it("is weak when the API would refuse the length, whatever is in it", () => {
		expect(passwordStrength("Tj7!qmZ#4xR", 12)).toBe("weak");
		expect(passwordStrength("Tjqmzk7wvxrlpf!d", 20)).toBe("weak");
	});

	it("rates a long passphrase without digits or uppercase", () => {
		expect(passwordStrength("correct horse battery staple", 12)).toBe(
			"very-strong",
		);
	});

	it.each(["aaaaaaaaaaaaaaaaaaaaaaaa", "Password1234", "abcdefghijkl123456"])(
		"doesn't count repeated or consecutive characters, as in %s",
		(password) => {
			expect(passwordStrength(password, 12)).toBe("weak");
		},
	);

	it("knows letters outside English", () => {
		expect(passwordStrength("blåbærsyltetøy på brødskiva", 12)).toBe(
			"very-strong",
		);
		expect(passwordStrength("ÆØÅæøåæøåæøå", 12)).toBe("medium");
	});
});
