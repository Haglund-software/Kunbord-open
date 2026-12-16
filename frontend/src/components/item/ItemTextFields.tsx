import {
	Box,
	Field,
	HStack,
	Input,
	InputGroup,
	SkeletonText,
	Span,
	Textarea,
} from "@chakra-ui/react";
import type { ReactNode, Ref } from "react";
import {
	ITEM_DESCRIPTION_MAX_CHARS,
	ITEM_NAME_MAX_CHARS,
} from "@/components/item/itemFieldLimits";

/**
 * Name and description inputs shared by the new and edit item dialogs.
 * The optional slots let a dialog add its own controls (for example the
 * AI suggestion helpers) without forking the markup.
 */
export function ItemTextFields({
	name,
	onNameChange,
	description,
	onDescriptionChange,
	nameLabel,
	namePlaceholder,
	descriptionLabel,
	descriptionPlaceholder,
	descriptionRows,
	readOnly,
	autoFocusName,
	nameInputRef,
	nameEndElement,
	nameFooter,
	descriptionAction,
	descriptionFooter,
	descriptionLoading,
}: {
	name: string;
	onNameChange: (name: string) => void;
	description: string;
	onDescriptionChange: (description: string) => void;
	nameLabel: string;
	namePlaceholder: string;
	descriptionLabel: string;
	descriptionPlaceholder: string;
	descriptionRows?: number;
	readOnly?: boolean;
	autoFocusName?: boolean;
	nameInputRef?: Ref<HTMLInputElement>;
	/** Rendered inside the name input, on its trailing edge. */
	nameEndElement?: ReactNode;
	nameFooter?: ReactNode;
	/** Rendered next to the description label. */
	descriptionAction?: ReactNode;
	descriptionFooter?: ReactNode;
	/** Covers the description with a placeholder while text is generated into it. */
	descriptionLoading?: boolean;
}) {
	const nameInput = (
		<Input
			ref={nameInputRef}
			placeholder={namePlaceholder}
			value={name}
			readOnly={readOnly}
			autoFocus={autoFocusName}
			maxLength={ITEM_NAME_MAX_CHARS}
			onChange={(e) => {
				onNameChange(e.currentTarget.value.slice(0, ITEM_NAME_MAX_CHARS));
			}}
		/>
	);

	return (
		<>
			<Field.Root required>
				<Field.Label>
					{nameLabel}
					<Field.RequiredIndicator />
				</Field.Label>
				{nameEndElement ? (
					<InputGroup endElement={nameEndElement}>{nameInput}</InputGroup>
				) : (
					nameInput
				)}
				<Field.HelperText>
					<Span color="fg.muted" textStyle="xs">
						{name.length} / {ITEM_NAME_MAX_CHARS}
					</Span>
				</Field.HelperText>
				{nameFooter}
			</Field.Root>

			<Box w="full" minW={0}>
				<Field.Root>
					{descriptionAction ? (
						<HStack justify="space-between" align="center" w="full">
							<Field.Label mb="0">{descriptionLabel}</Field.Label>
							{descriptionAction}
						</HStack>
					) : (
						<Field.Label>{descriptionLabel}</Field.Label>
					)}
					<Box position="relative" w="full">
						<Textarea
							placeholder={descriptionPlaceholder}
							value={description}
							aria-label={descriptionLabel}
							aria-busy={descriptionLoading}
							readOnly={readOnly || descriptionLoading}
							rows={descriptionRows}
							maxLength={ITEM_DESCRIPTION_MAX_CHARS}
							onChange={(e) => {
								onDescriptionChange(
									e.currentTarget.value.slice(0, ITEM_DESCRIPTION_MAX_CHARS),
								);
							}}
						/>
						{descriptionLoading && (
							<Box
								position="absolute"
								inset="0"
								px="3"
								py="2.5"
								rounded="l2"
								borderWidth="1px"
								bg="bg"
							>
								<SkeletonText noOfLines={3} gap="2" />
							</Box>
						)}
					</Box>
					<Field.HelperText>
						<Span color="fg.muted" textStyle="xs">
							{description.length} / {ITEM_DESCRIPTION_MAX_CHARS}
						</Span>
					</Field.HelperText>
					{descriptionFooter}
				</Field.Root>
			</Box>
		</>
	);
}
