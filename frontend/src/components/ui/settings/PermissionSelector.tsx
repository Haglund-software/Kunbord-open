import {
	Bleed,
	createListCollection,
	HStack,
	IconButton,
	Portal,
	Select,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Check } from "lucide-react";
import { WorkspacePermissionCard } from "@/components/settings/workspace-specific/workspace-access/WorkspacePermissionCard";
import { translations } from "@/i18n/translations";
import type { WorkspacePermission } from "@/lib/types/workspaceAccess";
import { LocaleAtom } from "@/utils/jotai/Locale";

export function PermissionSelector({
	value,
	savedPermission,
	assignablePermissions,
	isSaving,
	isRemoving,
	onValueChange,
	onSave,
}: {
	value: WorkspacePermission;
	savedPermission: WorkspacePermission;
	assignablePermissions: Array<WorkspacePermission>;
	isSaving: boolean;
	isRemoving: boolean;
	onValueChange: (permission: WorkspacePermission) => void;
	onSave: () => void;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.workspaceAccess;
	const isAssignablePermission = (next: string): next is WorkspacePermission =>
		assignablePermissions.some((permission) => permission === next);
	const hasChanges = value !== savedPermission;
	const isLocked = isSaving || isRemoving;
	const permissionCollection = createListCollection({
		items: assignablePermissions.map((permission) => ({
			label: t.permissions[permission],
			value: permission,
		})),
	});

	return (
		<HStack ps="0">
			<Select.Root
				variant="ghost"
				collection={permissionCollection}
				size="md"
				w="fit-content"
				disabled={isLocked}
				value={[value]}
				onValueChange={(details) => {
					const next = details.value[0];
					if (!next || !isAssignablePermission(next)) return;
					onValueChange(next);
				}}
			>
				<Select.HiddenSelect />
				<Select.Control>
					<Select.Trigger m="-3" me="3" aria-label={t.table.permission}>
						<Select.ValueText placeholder={t.permission}>
							<Select.Context>
								{(select) => {
									const selected = select.selectedItems[0] as
										| { value?: string }
										| undefined;
									if (
										!selected?.value ||
										!isAssignablePermission(selected.value)
									) {
										return null;
									}
									return (
										// Room for the longest permission next to the arrow.
										<Bleed minW="28" minH="6" p="0">
											<WorkspacePermissionCard permission={selected.value} />
										</Bleed>
									);
								}}
							</Select.Context>
						</Select.ValueText>
					</Select.Trigger>
					<Select.IndicatorGroup>
						<Select.Indicator />
					</Select.IndicatorGroup>
				</Select.Control>
				<Portal>
					<Select.Positioner>
						<Select.Content>
							{permissionCollection.items.map((permission) => (
								<Select.Item item={permission} key={permission.value}>
									<WorkspacePermissionCard permission={permission.value} />
									<Select.ItemIndicator />
								</Select.Item>
							))}
						</Select.Content>
					</Select.Positioner>
				</Portal>
			</Select.Root>

			<IconButton
				variant="outline"
				colorPalette="green"
				size="xs"
				aria-label={t.savePermissionAriaLabel}
				disabled={!hasChanges || isLocked}
				loading={isSaving}
				onClick={onSave}
			>
				<Check />
			</IconButton>
		</HStack>
	);
}
