import { Button, Field, HStack, Input, Span } from "@chakra-ui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { isHTTPError } from "ky";
import { useState } from "react";
import { renameWorkspace } from "@/api";
import { toaster } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import { WORKSPACE_NAME_MAX, type Workspace } from "@/lib/types/workspace";
import { mergeWorkspaceInCache } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { useUnsavedChanges } from "@/utils/jotai/UnsavedChanges";

/** You can't give two of your own workspaces the same name. */
const isNameTaken = (error: unknown) =>
	isHTTPError(error) && error.response.status === 409;

export function WorkspaceNameForm({ workspace }: { workspace: Workspace }) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspace.manager;
	const queryClient = useQueryClient();
	// Null until it is edited, so a name someone else saves meanwhile shows up here.
	const [draft, setDraft] = useState<string | null>(null);
	const value = draft ?? workspace.name;
	const newName = value.trim();

	const mutation = useMutation({
		mutationFn: (name: string) => renameWorkspace(workspace.id, name),
		onSuccess: (renamed, name) => {
			mergeWorkspaceInCache(queryClient, workspace.id, { name: renamed.name });
			// Keeps what was typed while it was being saved.
			setDraft((current) => (current?.trim() === name ? null : current));
			toaster.create({
				title: t.toasts.renamed,
				type: "success",
				closable: true,
			});
		},
		onError: (error) => {
			// Shown at the field instead.
			if (isNameTaken(error)) return;
			toaster.create({
				title: t.toasts.renameFailed,
				description: t.toasts.tryAgain,
				type: "error",
				closable: true,
			});
		},
	});

	// Until the name is changed to another one.
	const taken = isNameTaken(mutation.error) && mutation.variables === newName;
	const isChanged = newName !== "" && newName !== workspace.name;
	const canSave = isChanged && !mutation.isPending;
	// A name that is being saved is saved even if the page closes.
	const isBeingSaved = mutation.isPending && mutation.variables === newName;
	useUnsavedChanges(isChanged && !isBeingSaved);

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (canSave) mutation.mutate(newName);
			}}
		>
			<Field.Root invalid={taken}>
				<Field.Label>{t.nameLabel}</Field.Label>
				<HStack w="full" gap="2" wrap="wrap">
					<Input
						flex="1"
						minW="12rem"
						value={value}
						maxLength={WORKSPACE_NAME_MAX}
						autoComplete="off"
						onChange={(event) => setDraft(event.currentTarget.value)}
					/>
					<Button
						type="submit"
						variant="outline"
						disabled={!canSave}
						loading={mutation.isPending}
					>
						{t.saveNameBtn}
					</Button>
				</HStack>
				<Field.ErrorText>
					{translations[locale].boardTemplates.setup.nameTaken}
				</Field.ErrorText>
				<Field.HelperText>
					<Span color="fg.muted" textStyle="xs">
						{value.length} / {WORKSPACE_NAME_MAX}
					</Span>
				</Field.HelperText>
			</Field.Root>
		</form>
	);
}
