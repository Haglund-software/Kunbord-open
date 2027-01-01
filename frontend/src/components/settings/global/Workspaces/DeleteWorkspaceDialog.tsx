import {
	Box,
	Button,
	CloseButton,
	Dialog,
	HStack,
	Icon,
	Input,
	Kbd,
	Portal,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom, useAtomValue } from "jotai";
import { OctagonAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteWorkspace } from "@/api";
import {
	HotkeyLine,
	useDialogModEnter,
	useModKeyLabel,
} from "@/components/ui/common/HotkeyLine";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import type { Workspace } from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function DeleteWorkspaceDialog({
	workspace,
	disabled,
	onDeleted,
}: {
	workspace: Workspace;
	disabled: boolean;
	onDeleted: () => void;
}) {
	const [open, setOpen] = useState(false);
	const [input, setInput] = useState("");
	const queryClient = useQueryClient();
	const [selectedId, setSelectedId] = useAtom(SelectedWorkspaceIdAtom);
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager;
	const modKey = useModKeyLabel();

	const confirmed =
		input.trim().toLowerCase() === t.confirmWord.trim().toLowerCase();

	const mutation = useMutation({
		mutationFn: async () => {
			await deleteWorkspace(workspace.id);
		},
		onSuccess: () => {
			const current =
				queryClient.getQueryData<Array<Workspace>>(queryKeys.userWorkspaces) ??
				[];
			const remaining = current.filter((w) => w.id !== workspace.id);
			queryClient.setQueryData(queryKeys.userWorkspaces, remaining);
			if (selectedId === workspace.id) {
				setSelectedId(remaining[0]?.id ?? null);
			}
			successToast(t.toasts.deleted, t.toasts.deletedDesc(workspace.name));
			setOpen(false);
			setInput("");
			mutation.reset();
			onDeleted();
		},
		onError: () => {
			errorToast(t.toasts.deleteFailed, t.toasts.tryAgain);
			mutation.reset();
		},
	});

	const handleConfirm = () => {
		// The shortcut also works while the button is disabled.
		if (!confirmed || mutation.isPending) return;
		mutation.mutate();
	};

	useDialogModEnter(handleConfirm, { enabled: open, role: "row" });

	return (
		<Dialog.Root
			role="alertdialog"
			lazyMount
			open={open}
			onOpenChange={(e) => {
				if (!e.open) setInput("");
				setOpen(e.open);
			}}
		>
			<Dialog.Trigger asChild>
				<Button
					variant="outline"
					colorPalette="red"
					size="sm"
					disabled={disabled}
				>
					<Trash2 />
					{t.deleteBtn}
				</Button>
			</Dialog.Trigger>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="560px" mx="4" minW={0}>
						<Dialog.Header pb="0">
							<VStack align="start" gap="2" w="full">
								<HStack gap="1.5">
									<Icon color="red.500" size="sm" flexShrink={0}>
										<OctagonAlert />
									</Icon>
									<Text
										fontSize="xs"
										fontWeight="semibold"
										color="red.600"
										_dark={{ color: "red.400" }}
										letterSpacing="widest"
										textTransform="uppercase"
									>
										{t.destructiveLabel}
									</Text>
								</HStack>
								<Dialog.Title
									lineHeight="snug"
									textWrap="pretty"
									w="full"
									minW={0}
									overflowWrap="anywhere"
								>
									{t.deleteWorkspaceTitle.replace("{{name}}", workspace.name)}
								</Dialog.Title>
								<Dialog.Description
									color="fg.muted"
									textWrap="pretty"
									lineHeight="tall"
									w="full"
								>
									{t.deleteDescription}
								</Dialog.Description>
							</VStack>
						</Dialog.Header>
						<Dialog.Body display="grid" gap="4">
							<Box
								borderWidth="1px"
								borderColor="red.100"
								_dark={{ borderColor: "red.700", bg: "red.900/40" }}
								bg="red.50"
								rounded="md"
								px="3"
								py="2.5"
								display="flex"
								gap="3"
								alignItems="flex-start"
							>
								<Icon color="red.500" flexShrink={0} mt="0.5">
									<Trash2 />
								</Icon>
								<Box>
									<Box fontWeight="semibold">{t.deleteWarningTitle}</Box>
									<Box color="fg.muted" textWrap="pretty">
										{t.deleteWarningBody}
									</Box>
								</Box>
							</Box>
							<Box display="grid" gap="2">
								<Text fontWeight="medium">
									{t.confirmPrompt}{" "}
									<Text
										as="span"
										fontFamily="mono"
										bg="bg.subtle"
										px="1"
										py="0.5"
										rounded="sm"
										fontSize="sm"
									>
										{t.confirmWord}
									</Text>{" "}
									{t.confirmSuffix}
								</Text>
								<Input
									placeholder={t.confirmWord}
									value={input}
									onChange={(e) => setInput(e.target.value)}
									aria-label={`${t.confirmPrompt} ${t.confirmWord} ${t.confirmSuffix}`}
									autoFocus
								/>
								<Text fontSize="xs" color="fg.muted">
									{t.confirmHint}
								</Text>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center" flexWrap="wrap">
							<VStack align="start" gap="1" me="auto" hideBelow="sm">
								<HotkeyLine
									label={t.shortcutDelete}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine label={t.shortcutCancel} keys={<Kbd>Esc</Kbd>} />
							</VStack>
							<HStack
								gap="3"
								flexWrap="wrap"
								justify="flex-end"
								w={{ base: "full", sm: "auto" }}
							>
								<Dialog.ActionTrigger asChild>
									<Button variant="outline">{t.cancelBtn}</Button>
								</Dialog.ActionTrigger>
								<Button
									colorPalette="red"
									disabled={!confirmed || mutation.isPending}
									loading={mutation.isPending}
									onClick={handleConfirm}
								>
									<Trash2 />
									{t.deleteBtn}
								</Button>
							</HStack>
						</Dialog.Footer>
						<Dialog.CloseTrigger asChild>
							<CloseButton size="sm" />
						</Dialog.CloseTrigger>
					</Dialog.Content>
				</Dialog.Positioner>
			</Portal>
		</Dialog.Root>
	);
}
