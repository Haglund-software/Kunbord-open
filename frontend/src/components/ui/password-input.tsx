"use client";

import type {
	ButtonProps,
	GroupProps,
	InputProps,
	StackProps,
} from "@chakra-ui/react";
import {
	Box,
	HStack,
	IconButton,
	Input,
	InputGroup,
	mergeRefs,
	Stack,
	Text,
	useControllableState,
	VisuallyHidden,
} from "@chakra-ui/react";
import { useAtomValue } from "jotai";
import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { translations } from "@/i18n/translations";
import type { PasswordStrength } from "@/lib/auth/passwordStrength";
import {
	PASSWORD_STRENGTHS,
	passwordStrength,
} from "@/lib/auth/passwordStrength";
import { LocaleAtom } from "@/utils/jotai/Locale";

export interface PasswordVisibilityProps {
	/**
	 * The default visibility state of the password input.
	 */
	defaultVisible?: boolean;
	/**
	 * The controlled visibility state of the password input.
	 */
	visible?: boolean;
	/**
	 * Callback invoked when the visibility state changes.
	 */
	onVisibleChange?: (visible: boolean) => void;
	/**
	 * Custom icons for the visibility toggle button.
	 */
	visibilityIcon?: { on: React.ReactNode; off: React.ReactNode };
}

export interface PasswordInputProps
	extends InputProps,
		PasswordVisibilityProps {
	rootProps?: GroupProps;
}

export const PasswordInput = React.forwardRef<
	HTMLInputElement,
	PasswordInputProps
>(function PasswordInput(props, ref) {
	const {
		rootProps,
		defaultVisible,
		visible: visibleProp,
		onVisibleChange,
		visibilityIcon = { on: <Eye />, off: <EyeOff /> },
		...rest
	} = props;

	const t = translations[useAtomValue(LocaleAtom)].authPages;
	const [visible, setVisible] = useControllableState({
		value: visibleProp,
		defaultValue: defaultVisible || false,
		onChange: onVisibleChange,
	});

	const inputRef = React.useRef<HTMLInputElement>(null);

	return (
		<InputGroup
			endElement={
				<VisibilityTrigger
					disabled={rest.disabled}
					aria-label={visible ? t.hidePassword : t.showPassword}
					// Keeps the cursor in the field.
					onPointerDown={(e) => e.preventDefault()}
					onClick={() => setVisible(!visible)}
				>
					{visible ? visibilityIcon.off : visibilityIcon.on}
				</VisibilityTrigger>
			}
			{...rootProps}
		>
			<Input
				{...rest}
				ref={mergeRefs(ref, inputRef)}
				type={visible ? "text" : "password"}
			/>
		</InputGroup>
	);
});

const VisibilityTrigger = React.forwardRef<HTMLButtonElement, ButtonProps>(
	function VisibilityTrigger(props, ref) {
		return (
			<IconButton
				ref={ref}
				me="-2"
				aspectRatio="square"
				size="sm"
				variant="ghost"
				height="calc(100% - {spacing.2})"
				{...props}
			/>
		);
	},
);

interface PasswordStrengthMeterProps extends StackProps {
	password: string;
	/** The shortest password the API accepts, once that is known. */
	requiredLength: number | undefined;
}

/**
 * How strong `password` is: a bar for each strength reached, and its name on a line with `children`, such as the
 * field's hint. Blank until something is typed.
 */
export const PasswordStrengthMeter = React.forwardRef<
	HTMLDivElement,
	PasswordStrengthMeterProps
>(function PasswordStrengthMeter(props, ref) {
	const { password, requiredLength = 0, children, ...rest } = props;

	const t = translations[useAtomValue(LocaleAtom)].authPages;
	const strength = password ? passwordStrength(password, requiredLength) : null;
	const reached = strength ? PASSWORD_STRENGTHS.indexOf(strength) : -1;

	return (
		<Stack width="full" gap="1.5" ref={ref} {...rest}>
			<HStack>
				{PASSWORD_STRENGTHS.map((step, index) => (
					<Box
						key={step}
						height="1"
						flex="1"
						rounded="sm"
						data-selected={index <= reached ? "" : undefined}
						layerStyle="fill.subtle"
						colorPalette="gray"
						_selected={{
							colorPalette: strength ? STRENGTH_PALETTE[strength] : undefined,
							layerStyle: "fill.solid",
						}}
					/>
				))}
			</HStack>
			<HStack align="baseline">
				{children}
				{/* Always there, so a screen reader announces the strength when it changes. */}
				<Text role="status" textStyle="xs" whiteSpace="nowrap" ms="auto">
					{strength ? (
						<>
							<VisuallyHidden>{t.passwordStrengthLabel} </VisuallyHidden>
							{t.passwordStrength[strength]}
						</>
					) : null}
				</Text>
			</HStack>
		</Stack>
	);
});

const STRENGTH_PALETTE: Record<PasswordStrength, string> = {
	weak: "red",
	medium: "orange",
	strong: "green",
	"very-strong": "green",
};
