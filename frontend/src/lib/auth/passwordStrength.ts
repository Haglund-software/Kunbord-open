/** From weakest to strongest. */
export const PASSWORD_STRENGTHS = [
	"weak",
	"medium",
	"strong",
	"very-strong",
] as const;

export type PasswordStrength = (typeof PASSWORD_STRENGTHS)[number];

/**
 * What each strength takes, strongest first. Either `minDiversity` kinds of characters at `minLength`, or
 * `minLengthAlone`, so a long passphrase counts without digits and symbols. Anything else is weak.
 */
const REQUIREMENTS: {
	strength: PasswordStrength;
	minDiversity: number;
	minLength: number;
	minLengthAlone: number;
}[] = [
	{
		strength: "very-strong",
		minDiversity: 4,
		minLength: 16,
		minLengthAlone: 24,
	},
	{ strength: "strong", minDiversity: 3, minLength: 14, minLengthAlone: 20 },
	{ strength: "medium", minDiversity: 2, minLength: 12, minLengthAlone: 16 },
];

/** Lowercase, uppercase, digits, and everything else. */
const CHARACTER_KINDS = [
	/\p{Ll}/u,
	/\p{Lu}/u,
	/\p{Nd}/u,
	/[^\p{Ll}\p{Lu}\p{Nd}]/u,
];

/**
 * An estimate to guide someone choosing a password. It doesn't know common words or leaked passwords.
 * A password under `requiredLength`, which the API refuses, is always weak.
 */
export function passwordStrength(
	password: string,
	requiredLength: number,
): PasswordStrength {
	if (password.length < requiredLength) return "weak";

	const length = lengthWithoutRuns(password);
	const diversity = CHARACTER_KINDS.filter((kind) =>
		kind.test(password),
	).length;
	const reached = REQUIREMENTS.find(
		({ minDiversity, minLength, minLengthAlone }) =>
			(diversity >= minDiversity && length >= minLength) ||
			length >= minLengthAlone,
	);
	return reached?.strength ?? "weak";
}

/** The length, counting only the first two characters of a run such as "aaaa", "1234" or "dcba". */
function lengthWithoutRuns(password: string): number {
	const codes = Array.from(password, (char) => char.codePointAt(0) ?? 0);
	return codes.filter((code, index) => {
		if (index < 2) return true;
		const step = code - codes[index - 1];
		const previousStep = codes[index - 1] - codes[index - 2];
		return Math.abs(step) > 1 || step !== previousStep;
	}).length;
}
