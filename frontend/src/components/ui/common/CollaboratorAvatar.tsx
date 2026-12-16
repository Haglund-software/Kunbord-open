import { Avatar } from "@chakra-ui/react";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";

export function CollaboratorAvatar({
	name,
	avatarUrl,
	hexCode,
	size,
}: {
	name: string;
	avatarUrl: string | undefined;
	hexCode?: string;
	size?: "xs" | "sm" | "md" | "lg";
}) {
	const normalizedHex = hexCode?.toLowerCase();
	const fontColor = STATIC_BOARD_COLORS.find(
		(color) => color.hexCode.toLowerCase() === normalizedHex,
	)?.fontColor;

	const customH = (passSize: string) => {
		switch (passSize) {
			case "xs":
				return 5;
			case "sm":
				return 6;
			case "md":
				return 8;
			case "lg":
				return 10;
			default:
				return 8;
		}
	};

	return (
		<Avatar.Root
			maxH={customH(size || "md")}
			bg={hexCode}
			color={fontColor}
			size={size || "md"}
		>
			<Avatar.Fallback name={name || undefined} />
			{avatarUrl ? <Avatar.Image src={avatarUrl} /> : null}
		</Avatar.Root>
	);
}
