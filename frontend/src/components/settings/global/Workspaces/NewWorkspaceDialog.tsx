import {
	Box,
	Button,
	CloseButton,
	Dialog,
	Field,
	Input,
	Kbd,
	Portal,
	Span,
	VStack,
} from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { isHTTPError } from "ky";
import { PlusCircle } from "lucide-react";
import { useState } from "react";
import { createWorkspace } from "@/api";
import {
	HotkeyLine,
	useDialogModEnter,
	useModKeyLabel,
} from "@/components/ui/common/HotkeyLine";
import { errorToast, successToast } from "@/components/ui/common/toaster";
import { Tooltip } from "@/components/ui/common/tooltip";
import { WorkspaceAppearancePicker } from "@/components/ui/workspace/WorkspaceAppearancePicker";
import { translations } from "@/i18n/translations";
import {
	WORKSPACE_NAME_MAX,
	type Workspace,
	type WorkspaceAppearance,
} from "@/lib/types/workspace";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { queryKeys, removeWorkspaceBoardCaches } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

const NO_APPEARANCE: WorkspaceAppearance = { icon: null, colorId: null };

export function NewWorkspaceDialog({ canCreate }: { canCreate: boolean }) {
	const [open, setOpen] = useState(false);
	const [name, setName] = useState("");
	const [appearance, setAppearance] = useState(NO_APPEARANCE);
	const queryClient = useQueryClient();
	const setSelectedId = useSetAtom(SelectedWorkspaceIdAtom);
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager;
	const modKey = useModKeyLabel();

	const mutation = useMutation({
		mutationFn: createWorkspace,
		onSuccess: (result) => {
			queryClient.setQueryData(
				queryKeys.userWorkspaces,
				(old: Array<Workspace> = []) => [...old, result],
			);
			removeWorkspaceBoardCaches(queryClient, result.id);
			void queryClient.invalidateQueries({
				queryKey: queryKeys.workspaceSettings(result.id),
			});
			setSelectedId(result.id);
			successToast(t.toasts.created, result.name);
			handleClose();
			mutation.reset();
		},
		onError: (error) => {
			if (isHTTPError(error) && error.response.status === 403) {
				// No longer allowed since the session was loaded; the new one disables the button.
				errorToast(t.toasts.createFailed, t.createNotAllowed);
				handleClose();
				void queryClient.invalidateQueries({ queryKey: queryKeys.session });
			} else {
				errorToast(t.toasts.createFailed, t.toasts.tryAgain);
			}
			mutation.reset();
		},
	});

	const handleClose = () => {
		setOpen(false);
		setName("");
		setAppearance(NO_APPEARANCE);
	};

	const handleCreate = () => {
		const trimmed = name.trim();
		// The shortcut also works while the button is disabled.
		if (!trimmed || mutation.isPending) return;
		mutation.mutate({ name: trimmed, ...appearance });
	};

	useDialogModEnter(handleCreate, { enabled: open, role: "create" });

	return (
		<Dialog.Root
			lazyMount
			open={open}
			onOpenChange={(e) => {
				if (!e.open) handleClose();
				else setOpen(true);
			}}
		>
			<Tooltip content={t.createTooltip} disabled={!canCreate}>
				<Box as="span" display="inline-flex">
					<Dialog.Trigger asChild>
						<Button
							disabled={!canCreate}
							placeSelf={"end"}
							justifyContent="flex-end"
							color={"fg/85"}
							size={{ mdDown: "sm", base: "md" }}
							variant="outline"
						>
							<PlusCircle />
							{t.newWorkspace}
						</Button>
					</Dialog.Trigger>
				</Box>
			</Tooltip>
			<Portal>
				<Dialog.Backdrop />
				<Dialog.Positioner>
					<Dialog.Content maxW="lg" mx="4" minW={0}>
						<Dialog.Header>
							<Dialog.Title>{t.newWorkspaceTitle}</Dialog.Title>
						</Dialog.Header>
						<Dialog.Body pb="6">
							<Field.Root>
								<Field.Label>{t.nameLabel}</Field.Label>
								<Input
									placeholder={t.namePlaceholder}
									value={name}
									autoFocus
									maxLength={WORKSPACE_NAME_MAX}
									onChange={(e) =>
										setName(e.currentTarget.value.slice(0, WORKSPACE_NAME_MAX))
									}
								/>
								<Field.HelperText>
									<Span color="fg.muted" textStyle="xs">
										{name.length} / {WORKSPACE_NAME_MAX}
									</Span>
								</Field.HelperText>
							</Field.Root>
							<Box mt="5">
								<WorkspaceAppearancePicker
									name={name}
									value={appearance}
									onChange={setAppearance}
								/>
							</Box>
						</Dialog.Body>
						<Dialog.Footer gap="3" alignItems="center" flexWrap="wrap">
							<VStack align="start" gap="1" me="auto" hideBelow="sm">
								<HotkeyLine
									label={t.shortcutCreate}
									keys={
										<>
											<Kbd>{modKey}</Kbd>+<Kbd>Enter</Kbd>
										</>
									}
								/>
								<HotkeyLine label={t.shortcutCancel} keys={<Kbd>Esc</Kbd>} />
							</VStack>
							<Dialog.ActionTrigger asChild>
								<Button variant="outline">{t.cancelBtn}</Button>
							</Dialog.ActionTrigger>
							<Button
								onClick={handleCreate}
								disabled={!name.trim() || mutation.isPending}
								loading={mutation.isPending}
							>
								{t.createBtn}
							</Button>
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
