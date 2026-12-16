import { Alert, Button, Flex, Text, VStack } from "@chakra-ui/react";
import type {
	EditableField,
	ItemEditConflict,
} from "@/components/item/useItemEditDraft";
import type { ITranslations } from "@/i18n/ITranslations";

interface ItemEditConflictsProps {
	conflicts: Array<ItemEditConflict>;
	t: ITranslations["item"]["edit"]["conflict"];
	onUseTheirs: (field: EditableField) => void;
	onKeepMine: (field: EditableField) => void;
}

/** Shown when someone else changed a field the user is also editing. */
export function ItemEditConflicts({
	conflicts,
	t,
	onUseTheirs,
	onKeepMine,
}: ItemEditConflictsProps) {
	if (conflicts.length === 0) return null;

	return (
		<Alert.Root status="warning" borderRadius="md" role="alert">
			<Alert.Indicator />
			<Alert.Content gap="2">
				<Alert.Title>{t.title}</Alert.Title>
				<Alert.Description>{t.body}</Alert.Description>
				<VStack align="stretch" gap="2" mt="1">
					{conflicts.map(({ field, theirs }) => (
						<Flex
							key={field}
							align="center"
							justify="space-between"
							gap="3"
							wrap="wrap"
						>
							<Text fontSize="sm" minW={0} flex="1" truncate>
								<Text as="span" fontWeight="medium">
									{t.fields[field]}
								</Text>
								{(field === "name" || field === "description") &&
								typeof theirs === "string" &&
								theirs !== ""
									? `: ${theirs}`
									: null}
							</Text>
							<Flex gap="2" flex="none">
								<Button
									size="xs"
									variant="outline"
									onClick={() => onUseTheirs(field)}
								>
									{t.useTheirs}
								</Button>
								<Button
									size="xs"
									variant="outline"
									onClick={() => onKeepMine(field)}
								>
									{t.keepMine}
								</Button>
							</Flex>
						</Flex>
					))}
				</VStack>
			</Alert.Content>
		</Alert.Root>
	);
}
