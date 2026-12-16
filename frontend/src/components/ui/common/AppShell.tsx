import { Box } from "@chakra-ui/react/box";
import { Flex } from "@chakra-ui/react/flex";
import type { ReactNode } from "react";
import { useBoardsMirror } from "@/lib/hooks/boardsStore";
import { AppHeader } from "./AppHeader";
import { MobileAppHeader } from "./MobileAppHeader";
import { MobileTopBar } from "./MobileTopBar";

/**
 * Signed-in app frame: desktop header, mobile top bar and mobile dock around the page.
 * The bars are imported statically (route chunks are already split), so they are on
 * screen from the first paint and never shift the content in late.
 */
export function AppShell({ children }: { children: ReactNode }) {
	// Pages in this frame read boards (the dock's new-item button, at least).
	useBoardsMirror();

	return (
		<Flex direction="column" minH="100dvh">
			<AppHeader />
			<MobileTopBar />
			{/* The dock is sticky and in the flow, so it needs no padding reserved here. */}
			<Box flex="1" display="flex" flexDirection="column" minH="0" maxW="dvw">
				{children}
			</Box>
			<MobileAppHeader />
		</Flex>
	);
}
