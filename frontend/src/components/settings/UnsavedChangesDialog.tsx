import { useAtom, useAtomValue } from "jotai";
import { useState } from "react";
import { ConfirmActionDialog } from "@/components/ui/common/ConfirmActionDialog";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";
import { waitingToLeaveAtom } from "@/utils/jotai/UnsavedChanges";

/** Asks before the user leaves a settings page with changes that aren't saved. */
export function UnsavedChangesDialog() {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.unsavedChanges;
	const [waiting, setWaiting] = useAtom(waitingToLeaveAtom);
	const [agreed, setAgreed] = useState(false);

	return (
		<ConfirmActionDialog
			open={waiting.length > 0 && !agreed}
			title={t.title}
			body={t.body}
			confirmLabel={t.discardBtn}
			cancelLabel={t.stayBtn}
			pending={false}
			onConfirm={() => setAgreed(true)}
			onClose={() => setWaiting([])}
			// Not before: an open dialog takes the focus back from the page that comes next.
			onExitComplete={() => {
				if (!agreed) return;
				setAgreed(false);
				setWaiting([]);
				for (const leave of waiting) leave();
			}}
		/>
	);
}
