/// <reference types="vitest/config" />

import babel from "@rolldown/plugin-babel";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import type { UserConfig } from "vite";
import { defineConfig } from "vite";

/** No prerendering: pages are rendered per request, and the signed-in app (`_app`) is `ssr: false`. */
function tanstackStartPlugin() {
	return tanstackStart({
		prerender: { enabled: false },
		router: {
			codeSplittingOptions: {},
		},
	});
}

function webConfig(): UserConfig {
	return {
		resolve: {
			tsconfigPaths: true,
		},
		test: {
			// Node 25+ turns on its own `localStorage` global. Without
			// --localstorage-file it is undefined, and it hides jsdom's, so every
			// test that touches storage fails. The flag works on Node 22 and up.
			execArgv: ["--no-experimental-webstorage"],
		},
		build: {
			rolldownOptions: {
				output: {
					codeSplitting: {
						groups: [
							{
								// Every lazy import goes through Vite's preload helper. Groups
								// pull in their modules' dependencies, so without claiming it
								// first, the first lazy vendor chunk absorbs it and every page
								// then statically imports that chunk.
								name: "preload-helper",
								test: /vite\/preload-helper/,
								priority: 1,
							},
							{
								name(vendorId) {
									if (vendorId.includes("node_modules")) {
										const parts = vendorId.split("node_modules/")[1].split("/");
										const vendor = parts[0].startsWith("@")
											? `${parts[0]}/${parts[1]}`
											: parts[0];
										return vendor;
									}
								},
							},
						],
					},
				},
			},
		},
		plugins: [
			devtools(),
			tanstackStartPlugin(),
			nitro({
				preset: "bun",
				rollupConfig: { logLevel: "silent" },
			}),
			viteReact({}),
			babel({
				presets: [reactCompilerPreset()],
			}),
		],
	};
}

export default defineConfig(webConfig());
