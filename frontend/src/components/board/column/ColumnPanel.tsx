import { Presence } from "@chakra-ui/react";
import { Box } from "@chakra-ui/react/box";
import type { ReactNode } from "react";

interface ColumnPanelProps {
	isOpen: boolean;
	children: ReactNode;
}

/** A strip that fades in between a column's buttons and its cards. */
export function ColumnPanel({ isOpen, children }: ColumnPanelProps) {
	return (
		<Presence
			animationName={{ _open: "fade-in", _closed: "fade-out" }}
			animationDuration="moderate"
			present={isOpen}
			lazyMount
			unmountOnExit
		>
			<Box px={1} mb={2} transformOrigin="top center">
				{children}
			</Box>
		</Presence>
	);
}
