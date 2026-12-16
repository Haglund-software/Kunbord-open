import { Box, Button, Heading, HStack, Text, VStack } from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import { Check, X } from "lucide-react";
import { createCategory } from "@/api";
import { toaster } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import type { BoardColor } from "@/lib/types/board";
import type { Category, SuggestedCategory } from "@/lib/types/category";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

const TALL_CATEGORY_NAME_LENGTH = 30;

function errorToast(title: string, description?: string) {
	toaster.create({ title, description, type: "error", closable: true });
}

function successToast(title: string, description?: string) {
	toaster.create({ title, description, type: "success", closable: true });
}

function SuggestedCategoryRow({
	suggestion,
	colorsArray,
	onAccepted,
	onDecline,
}: {
	suggestion: SuggestedCategory;
	colorsArray: Array<BoardColor>;
	onAccepted: (clientId: string) => void;
	onDecline: (clientId: string) => void;
}) {
	const queryClient = useQueryClient();
	const selectedWorkspaceId =
		useAtomValue(SelectedWorkspaceIdAtom) ?? undefined;
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;
	const colorHex = colorsArray.find(
		(c) => c.id === suggestion.colorTagId,
	)?.hexCode;
	const isTallName = suggestion.name.length > TALL_CATEGORY_NAME_LENGTH;

	const mutation = useMutation({
		mutationFn: async () => {
			if (!selectedWorkspaceId) throw new Error("No workspace selected");
			return createCategory(
				suggestion.name,
				suggestion.colorTagId,
				selectedWorkspaceId,
			);
		},
		onSuccess: (result) => {
			queryClient.setQueryData(
				queryKeys.categories(selectedWorkspaceId),
				(prev: Array<Category> = []) => [...prev, result],
			);
			successToast(t.toasts.created, result.name);
			onAccepted(suggestion.clientId);
		},
		onError: (error) => {
			if (isHTTPError(error) && error.response.status === 409) {
				errorToast(t.toasts.alreadyExists);
				return;
			}
			errorToast(t.toasts.acceptFailed, t.toasts.tryAgain);
		},
	});

	return (
		<HStack py={"1"}>
			<Box
				px="2.5"
				py={isTallName ? "2" : "0.5"}
				minH={isTallName ? "14" : "10"}
				rounded="md"
				bg={colorHex ? `${colorHex}18` : "bg.subtle"}
				borderWidth="1px"
				borderColor={colorHex ? `${colorHex}40` : "border"}
				flex="1"
				minW="0"
				display="flex"
				alignItems="center"
				gap="1.5"
			>
				<Box
					w="8px"
					h="8px"
					rounded="full"
					bg={colorHex ?? "fg.muted"}
					flexShrink={0}
				/>
				<Text
					flex="1"
					minW="0"
					fontSize="sm"
					fontWeight="medium"
					color="fg"
					lineClamp={2}
					lineHeight="short"
					overflowWrap="anywhere"
					textAlign="left"
					whiteSpace="normal"
				>
					{suggestion.name}
				</Text>
			</Box>
			<HStack gap="1" ms="auto">
				<Button
					size="xs"
					variant="outline"
					colorPalette="teal"
					aria-label={t.acceptAriaLabel}
					loading={mutation.isPending}
					disabled={mutation.isPending}
					onClick={() => mutation.mutate()}
				>
					<Check />
					{t.acceptBtn}
				</Button>
				<Button
					size="xs"
					variant="ghost"
					aria-label={t.declineAriaLabel}
					disabled={mutation.isPending}
					onClick={() => onDecline(suggestion.clientId)}
				>
					<X />
					{t.declineBtn}
				</Button>
			</HStack>
		</HStack>
	);
}

export function GeneratedCategorySuggestions({
	suggestions,
	colorsArray,
	onAccepted,
	onDecline,
}: {
	suggestions: Array<SuggestedCategory>;
	colorsArray: Array<BoardColor>;
	onAccepted: (clientId: string) => void;
	onDecline: (clientId: string) => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.categories.manager;

	if (suggestions.length === 0) return null;

	return (
		<Box mb="6" w="full">
			<Heading size="sm" mb="3">
				{t.suggestionsHeading}
			</Heading>
			<VStack
				border={"solid 2px"}
				borderColor={"bg.emphasized"}
				rounded={"md"}
				p="3"
				align="stretch"
				gap="2"
			>
				{suggestions.map((suggestion) => (
					<SuggestedCategoryRow
						key={suggestion.clientId}
						suggestion={suggestion}
						colorsArray={colorsArray}
						onAccepted={onAccepted}
						onDecline={onDecline}
					/>
				))}
			</VStack>
		</Box>
	);
}
