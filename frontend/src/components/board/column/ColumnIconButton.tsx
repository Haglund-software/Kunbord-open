import type { IconButtonProps } from "@chakra-ui/react";
import { IconButton } from "@chakra-ui/react";
import { activeButtonTint, COLUMN_BUTTON_SIZE } from "./columnButtonStyles";

interface ColumnIconButtonProps extends IconButtonProps {
	boardColor: string;
	/** What the button turns on is on. */
	isActive?: boolean;
}

/** An icon button above a column's cards. */
export function ColumnIconButton({
	boardColor,
	isActive = false,
	...props
}: ColumnIconButtonProps) {
	return (
		<IconButton
			variant="outline"
			size={COLUMN_BUTTON_SIZE}
			{...activeButtonTint(isActive, boardColor)}
			{...props}
		/>
	);
}
