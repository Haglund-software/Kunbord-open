import {
	Box,
	Button,
	CloseButton,
	Dialog,
	HStack,
	Icon,
	Input,
	Portal,
	Stack,
	Text,
	VStack,
} from "@chakra-ui/react";
import { useMutation } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { OctagonAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteCurrentUser } from "@/api";
import { closeSettingsMenu } from "@/components/settings/SettingsMenuOverlayViewport";
import { toaster } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { readAuthError } from "@/lib/auth/authErrors";
import { useSignOut } from "@/lib/auth/session";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * Deletes the account through Kunbord's API, which removes the user's data and their sign-in account, then signs
 * this browser out.
 */
export function DeleteAccountSection() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.account.deleteAccount;
	const signOut = useSignOut();
	const [open, setOpen] = useState(false);
	const [input, setInput] = useState("");

	const confirmed =
		input.trim().toLowerCase() === t.confirmWord.trim().toLowerCase();

	const mutation = useMutation({
		mutationFn: deleteCurrentUser,
		onSuccess: async () => {
			await closeSettingsMenu();
			await signOut();
		},
		onError: async (error) => {
			const { code } = await readAuthError(error);
			toaster.create({
				title: t.failedTitle,
				description:
					code === "transfer_ownership_first"
						? t.ownerHasMembers
						: t.failedBody,
				type: "error",
				closable: true,
			});
		},
	});

	return (
		<Stack
			gap="3"
			borderWidth="1px"
			borderColor="red.200"
			_dark={{ borderColor: "red.800" }}
			rounded="md"
			p="4"
		>
			<Box>
				<Text fontWeight="semibold">{t.sectionTitle}</Text>
				<Text color="fg.muted" fontSize="sm" textWrap="pretty">
					{t.sectionBody}
				</Text>
			</Box>
			<Dialog.Root
				role="alertdialog"
				lazyMount
				open={open}
				onOpenChange={(e) => {
					if (mutation.isPending) return;
					if (!e.open) setInput("");
					setOpen(e.open);
				}}
			>
				<Dialog.Trigger asChild>
					<Button
						size="sm"
						colorPalette="red"
						variant="outline"
						alignSelf="start"
					>
						<Trash2 />
						{t.button}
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
									<Dialog.Title lineHeight="snug" textWrap="pretty">
										{t.dialogTitle}
									</Dialog.Title>
									<Dialog.Description
										color="fg.muted"
										textWrap="pretty"
										lineHeight="tall"
									>
										{t.dialogDescription}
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
								>
									<Box fontWeight="semibold">{t.warningTitle}</Box>
									<Box color="fg.muted" textWrap="pretty">
										{t.warningBody}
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
								</Box>
							</Dialog.Body>
							<Dialog.Footer gap="3">
								<Dialog.ActionTrigger asChild>
									<Button variant="outline" disabled={mutation.isPending}>
										{t.cancelBtn}
									</Button>
								</Dialog.ActionTrigger>
								<Button
									colorPalette="red"
									disabled={!confirmed || mutation.isPending}
									loading={mutation.isPending}
									onClick={() => {
										if (confirmed) mutation.mutate();
									}}
								>
									<Trash2 />
									{t.button}
								</Button>
							</Dialog.Footer>
							<Dialog.CloseTrigger asChild>
								<CloseButton size="sm" disabled={mutation.isPending} />
							</Dialog.CloseTrigger>
						</Dialog.Content>
					</Dialog.Positioner>
				</Portal>
			</Dialog.Root>
		</Stack>
	);
}
