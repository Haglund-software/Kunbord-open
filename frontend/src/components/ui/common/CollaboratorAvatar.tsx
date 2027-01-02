import { Avatar } from "@chakra-ui/react";
import { readableTextColor } from "@/lib/readableTextColor";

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
			color={hexCode ? readableTextColor(hexCode) : undefined}
			size={size || "md"}
		>
			<Avatar.Fallback name={name || undefined} />
			{avatarUrl ? <Avatar.Image src={avatarUrl} /> : null}
		</Avatar.Root>
	);
}
