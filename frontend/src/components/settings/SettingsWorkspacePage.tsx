import {
	Box,
	Heading,
	HStack,
	Separator,
	Text,
	VStack,
} from "@chakra-ui/react";
import type { ReactNode } from "react";

export function SettingsWorkspacePage({
	title,
	description,
	children,
}: {
	title: string;
	description: string;
	children: ReactNode;
}) {
	return (
		<>
			<VStack align="start" gap="1" mb="2">
				<HStack
					gap="2.5"
					align="center"
					flexWrap="wrap"
					w="full"
					justifyContent={"space-between"}
				>
					<Heading size="xl" fontWeight="semibold" letterSpacing="tight">
						{title}
					</Heading>
				</HStack>
				<Text color="fg.muted" fontSize="sm">
					{description}
				</Text>
			</VStack>
			<Separator mt="4" />
			<Box w="full" py="4">
				{children}
			</Box>
		</>
	);
}
