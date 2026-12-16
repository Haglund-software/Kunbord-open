import { absoluteSitePath } from "@/utils/siteUrl";

export const SITE_NAME = "Kunbord";

/** Fallback page description for the tab and link previews. */
export const SITE_DESCRIPTION =
	"Kunbord is an encrypted kanban board for you and your team: shared workspaces, real-time collaboration and optional AI suggestions.";

/** Social link preview image, in `public/`. Its size is fixed here, since nothing reads it from the file. */
const OG_IMAGE_PATH = "/og-image.png";
const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;
const OG_IMAGE_MIME = "image/png";

type HeadMeta =
	| { title: string }
	| { name: string; content: string }
	| { property: string; content: string };

/** Site-wide Open Graph / Twitter image and card defaults (root route). */
export function siteWideSocialMeta(): Array<HeadMeta> {
	const image = absoluteSitePath(OG_IMAGE_PATH);
	return [
		{ property: "og:type", content: "website" },
		{ property: "og:site_name", content: SITE_NAME },
		{ property: "og:image", content: image },
		{ property: "og:image:type", content: OG_IMAGE_MIME },
		{ property: "og:image:width", content: String(OG_IMAGE_WIDTH) },
		{ property: "og:image:height", content: String(OG_IMAGE_HEIGHT) },
		{ property: "og:image:alt", content: SITE_NAME },
		{ name: "twitter:card", content: "summary_large_image" },
		{ name: "twitter:image", content: image },
		{ name: "twitter:image:alt", content: SITE_NAME },
	];
}

/**
 * Sign-in and the other auth pages: titled for the tab and link previews, and kept out of search results.
 */
export function authPageMeta(
	title: string,
	description: string,
): Array<HeadMeta> {
	return [
		{ title },
		{ name: "description", content: description },
		{ property: "og:title", content: title },
		{ property: "og:description", content: description },
		{ name: "twitter:title", content: title },
		{ name: "twitter:description", content: description },
		{ name: "robots", content: "noindex, follow" },
	];
}
