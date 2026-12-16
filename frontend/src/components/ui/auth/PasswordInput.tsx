import type { InputProps } from "@chakra-ui/react";
import { IconButton, Input, InputGroup } from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { translations } from "@/i18n/translations";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** A password field with a button that shows what was typed. */
export function PasswordInput(props: Omit<InputProps, "type">) {
	const locale = useAtomValue(LocaleAtom);
	const t = translations[locale].authPages;
	const [visible, setVisible] = useState(false);

	return (
		<InputGroup
			endElement={
				<IconButton
					size="xs"
					variant="ghost"
					me="-2"
					aria-label={visible ? t.hidePassword : t.showPassword}
					aria-pressed={visible}
					onClick={() => setVisible((shown) => !shown)}
				>
					{visible ? <EyeOff /> : <Eye />}
				</IconButton>
			}
		>
			<Input {...props} type={visible ? "text" : "password"} />
		</InputGroup>
	);
}
