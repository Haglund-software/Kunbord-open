/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
	configFromDocument,
	configFromEnv,
	RUNTIME_CONFIG_META_NAME,
} from "./runtime";

function addMeta(content: string) {
	const meta = document.createElement("meta");
	meta.name = RUNTIME_CONFIG_META_NAME;
	meta.content = content;
	document.head.append(meta);
}

afterEach(() => {
	document.head.replaceChildren();
});

describe("runtime config", () => {
	it("reaches the browser as the server read it", () => {
		const config = configFromEnv({
			VITE_SITE_ORIGIN: "https://kunbord.example.com",
			VITE_UMAMI_URL: "https://umami.example.com",
			VITE_UMAMI_WEBSITE_ID: "a4ad836a-0477-4a28-a768-018a564154d7",
		});
		addMeta(JSON.stringify(config));
		expect(configFromDocument(document)).toEqual(config);
	});

	it("sends nothing from the environment but its own settings", () => {
		const config = configFromEnv({ DATABASE_URL: "secret" });
		expect(JSON.stringify(config)).not.toContain("secret");
	});

	it("is empty without the variables or the tag", () => {
		const empty = { siteOrigin: "", umamiUrl: "", umamiWebsiteId: "" };
		expect(configFromEnv({})).toEqual(empty);
		expect(configFromDocument(document)).toEqual(empty);
	});
});
