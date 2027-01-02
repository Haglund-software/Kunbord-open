/**
 * The luminance where black and white text contrast equally with the background
 * (WCAG 2). The CSS `contrast-color()` function would do the same, but is too
 * new to rely on.
 */
const EQUAL_CONTRAST_LUMINANCE = 0.179;

function relativeLuminance(hexCode: string) {
	const channel = (start: number) => {
		const value = Number.parseInt(hexCode.slice(start, start + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/**
 * The Chakra colour for text or an icon on top of a `#rrggbb` colour. Not `fg`
 * or `fg.inverted`: those swap in dark mode, while the colour below stays the
 * same.
 */
export function readableTextColor(hexCode: string) {
	return relativeLuminance(hexCode) > EQUAL_CONTRAST_LUMINANCE
		? "black"
		: "gray.50";
}
