import { Icon, VStack } from "@chakra-ui/react";
import { Text } from "@chakra-ui/react/text";
import { Archive } from "lucide-react";

interface ColumnMessageProps {
	heading: string;
	body: string;
}

/** Shown in place of a column's cards when it has none to show. */
export function ColumnMessage({ heading, body }: ColumnMessageProps) {
	return (
		<VStack
			h="sm"
			py={10}
			px={4}
			gap={4}
			align="center"
			borderWidth="2px"
			borderStyle="dashed"
			borderColor="border.emphasized"
			rounded="lg"
			mx={2}
			mt={2}
		>
			<Icon size="xl" color="fg/65">
				<Archive />
			</Icon>
			<VStack gap={1} textAlign="center">
				<Text fontWeight="semibold" fontSize="lg" color="fg/80">
					{heading}
				</Text>
				<Text fontSize="md" color="fg/75">
					{body}
				</Text>
			</VStack>
		</VStack>
	);
}
