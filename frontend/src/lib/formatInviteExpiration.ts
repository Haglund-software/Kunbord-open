export type InviteExpirationLabels = {
	expiresInMinutes: (count: number) => string;
	expiresInHours: (count: number) => string;
	expiredAgoMinutes: (count: number) => string;
	expiredAgoHours: (count: number) => string;
	invalidExpiration: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function isInviteVisible(
	expirationIso: string,
	now = Date.now(),
): boolean {
	const expirationMs = Date.parse(expirationIso);
	if (Number.isNaN(expirationMs)) {
		return true;
	}
	return now - expirationMs <= DAY_MS;
}

export function formatInviteExpiration(
	expirationIso: string,
	labels: InviteExpirationLabels,
	now = Date.now(),
): { expirationText: string; isExpired: boolean; error?: string } {
	const expirationMs = Date.parse(expirationIso);
	if (Number.isNaN(expirationMs)) {
		return {
			expirationText: labels.invalidExpiration,
			isExpired: false,
			error: "Invalid expiration date",
		};
	}

	const remainingMs = expirationMs - now;
	if (remainingMs <= 0) {
		const expiredMs = -remainingMs;
		const expiredMinutes = Math.max(1, Math.ceil(expiredMs / 60_000));
		if (expiredMinutes < 60) {
			return {
				expirationText: labels.expiredAgoMinutes(expiredMinutes),
				isExpired: true,
			};
		}
		const expiredHours = Math.ceil(expiredMinutes / 60);
		return {
			expirationText: labels.expiredAgoHours(expiredHours),
			isExpired: true,
		};
	}

	const remainingMinutes = Math.ceil(remainingMs / 60_000);
	if (remainingMinutes < 60) {
		return {
			expirationText: labels.expiresInMinutes(remainingMinutes),
			isExpired: false,
		};
	}

	const remainingHours = Math.ceil(remainingMinutes / 60);
	return {
		expirationText: labels.expiresInHours(remainingHours),
		isExpired: false,
	};
}
