import { Text } from "@chakra-ui/react/text";
import type { ReactNode } from "react";

interface DragPausedHintProps {
	children: ReactNode;
}

/** Tells why a column's cards can't be dragged right now. */
export function DragPausedHint({ children }: DragPausedHintProps) {
	return (
		<Text
			border="solid"
			borderWidth="thin"
			rounded="lg"
			p="1"
			borderColor="border.warning/80"
			fontSize="xs"
			color="fg.muted"
			lineHeight="moderate"
		>
			{children}
		</Text>
	);
}
