import {
	createListCollection,
	HStack,
	IconButton,
	Portal,
	Select,
} from "@chakra-ui/react";
import { useMutation } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Check } from "lucide-react";
import { useState } from "react";
import { errorToast } from "@/components/ui/common/toaster";
import { translations } from "@/i18n/translations";
import type { AssignableInstanceRole } from "@/lib/types/instance";
import { setInstanceRoleMutation } from "@/queries";
import { LocaleAtom } from "@/utils/jotai/Locale";

const ASSIGNABLE_ROLES: ReadonlyArray<AssignableInstanceRole> = [
	"Member",
	"Admin",
];

/**
 * Makes someone Admin or a User again, for the Owner. Works as the permission select does: pick a role, then confirm
 * with the check, which is enabled only once the role changed.
 */
export function InstanceRoleSelector({
	userId,
	name,
	savedRole,
}: {
	userId: string;
	/** The person's name, for the select's and the button's accessible names. */
	name: string;
	savedRole: AssignableInstanceRole;
}) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].settings.users;
	const [picked, setPicked] = useState<AssignableInstanceRole | null>(null);
	const role = picked ?? savedRole;

	const mutation = useMutation({
		...setInstanceRoleMutation,
		onError: () => errorToast(t.saveFailed, t.saveFailedDescription, locale),
	});
	const save = () =>
		// After the lists are refetched, so the old role doesn't show in between. A refused choice is dropped too.
		mutation.mutate({ userId, role }, { onSettled: () => setPicked(null) });

	const collection = createListCollection({
		items: ASSIGNABLE_ROLES.map((value) => ({ value, label: t.roles[value] })),
	});

	return (
		<HStack gap="2" flexShrink={0}>
			<Select.Root
				variant="ghost"
				collection={collection}
				size="sm"
				// Wide enough for the longest role ("Administrator") beside the arrow.
				minW="44"
				w="fit-content"
				disabled={mutation.isPending}
				value={[role]}
				onValueChange={(details) => {
					const next = ASSIGNABLE_ROLES.find((r) => r === details.value[0]);
					if (next) setPicked(next);
				}}
				positioning={{ sameWidth: false }}
			>
				<Select.HiddenSelect />
				<Select.Control>
					<Select.Trigger aria-label={t.roleSelectAriaLabel(name)}>
						<Select.ValueText />
					</Select.Trigger>
					<Select.IndicatorGroup>
						<Select.Indicator />
					</Select.IndicatorGroup>
				</Select.Control>
				<Portal>
					<Select.Positioner>
						<Select.Content minW="40">
							{collection.items.map((item) => (
								<Select.Item item={item} key={item.value}>
									{item.label}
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
				aria-label={t.saveRoleAriaLabel(name)}
				disabled={role === savedRole || mutation.isPending}
				loading={mutation.isPending}
				onClick={save}
			>
				<Check />
			</IconButton>
		</HStack>
	);
}
