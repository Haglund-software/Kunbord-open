import { Button } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { LogOut } from "lucide-react";
import { useState } from "react";
import { ConfirmActionDialog } from "@/components/ui/common/ConfirmActionDialog";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

/**
 * "Leave workspace" with a confirm step, on the access tab and the
 * workspace-full screen.
 */
export function LeaveWorkspaceButton({
	workspaceName,
	pending,
	onLeave,
}: {
	workspaceName: string;
	pending: boolean;
	onLeave: () => Promise<unknown>;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;
	const [open, setOpen] = useState(false);

	async function handleConfirm() {
		try {
			await onLeave();
			setOpen(false);
		} catch {
			// The mutation shows the error toast; keep the dialog open to retry.
		}
	}

	return (
		<>
			<Button
				variant="outline"
				colorPalette="red"
				size="sm"
				disabled={pending}
				onClick={() => setOpen(true)}
			>
				<LogOut />
				{t.leave.button}
			</Button>
			<ConfirmActionDialog
				open={open}
				title={t.leave.confirmTitle(workspaceName)}
				body={t.leave.confirmBody}
				confirmLabel={t.leave.confirmAction}
				cancelLabel={t.cancel}
				pending={pending}
				onConfirm={() => {
					void handleConfirm();
				}}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}
