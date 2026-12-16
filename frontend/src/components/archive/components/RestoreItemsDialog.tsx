import {
	Box,
	Button,
	CloseButton,
	Dialog,
	Flex,
	Portal,
	RadioGroup,
	Skeleton,
	Stack,
	Text,
} from "@chakra-ui/react";
import { useState } from "react";
import type { Locale } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import type { BoardSummary } from "@/lib/types/board";

interface RestoreItemsDialogProps {
	open: boolean;
	locale: Locale;
	count: number;
	boards: Array<BoardSummary> | undefined;
	boardsPending: boolean;
	pending: boolean;
	onConfirm: (boardId: string) => void;
	onClose: () => void;
}

/** Pick the board to restore into. */
export function RestoreItemsDialog({
	open,
	locale,
	count,
	boards,
	boardsPending,
	pending,
	onConfirm,
	onClose,
}: RestoreItemsDialogProps) {
	const t = translations[locale].archive;
	const [picked, setPicked] = useState<string | null>(null);

	const options = boards ?? [];
	// Fall back to the first board when nothing (valid) is picked.
	const boardId =
		options.find((board) => board.id === picked)?.id ?? options[0]?.id ?? null;

	return (
		<Dialog.Root
			open={open}
			onOpenChange={(details) => {
				if (!details.open && !pending) onClose();
			}}
			onExitComplete={() => setPicked(null)}
			placement="center"
			size={{ base: "xs", sm: "sm" }}
			scrollBehavior="inside"
		>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content>
						<Dialog.Header>
							<Dialog.Title>{t.restoreTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body>
							<Stack gap="4">
								<Text color="fg.muted" fontSize="sm">
									{t.restoreBody(count)}
								</Text>
								{boardsPending ? (
									<Stack gap="2">
										<Skeleton h="10" rounded="md" />
										<Skeleton h="10" rounded="md" />
									</Stack>
								) : (
									<RadioGroup.Root
										size="sm"
										value={boardId}
										onValueChange={(details) => setPicked(details.value)}
										aria-label={t.restoreChooseBoard}
									>
										<Stack gap="1.5">
											{options.map((board) => {
												return (
													<RadioGroup.Item
														key={board.id}
														value={board.id}
														w="full"
														px="3"
														py="2.5"
														rounded="md"
														borderWidth="1px"
														borderColor={
															board.id === boardId
																? "border.emphasized"
																: "border.muted"
														}
														bg={board.id === boardId ? "bg.muted" : undefined}
														cursor="pointer"
													>
														<RadioGroup.ItemHiddenInput />
														<RadioGroup.ItemIndicator />
														<RadioGroup.ItemText flex="1" minW="0">
															<Flex align="center" gap="2">
																<Box
																	boxSize="2.5"
																	rounded="full"
																	flexShrink={0}
																	bg={board.boardColor?.hexCode ?? "fg.subtle"}
																/>
																<Text truncate flex="1">
																	{board.name}
																</Text>
																<Text
																	fontSize="xs"
																	color="fg.muted"
																	fontVariantNumeric="tabular-nums"
																>
																	{board.itemCount}
																</Text>
															</Flex>
														</RadioGroup.ItemText>
													</RadioGroup.Item>
												);
											})}
										</Stack>
									</RadioGroup.Root>
								)}
							</Stack>
						</Dialog.Body>
						<Dialog.Footer>
							<Button variant="outline" disabled={pending} onClick={onClose}>
								{t.cancel}
							</Button>
							<Button
								loading={pending}
								disabled={boardId == null}
								onClick={() => {
									if (boardId) onConfirm(boardId);
								}}
							>
								{t.restoreConfirm(count)}
							</Button>
						</Dialog.Footer>
						<Dialog.CloseTrigger asChild disabled={pending}>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
