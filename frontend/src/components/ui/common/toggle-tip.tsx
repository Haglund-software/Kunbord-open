import { Popover as ChakraPopover, IconButton, Portal } from "@chakra-ui/react";
import { Info } from "lucide-react";
import * as React from "react";

export interface ToggleTipProps extends ChakraPopover.RootProps {
	showArrow?: boolean;
	portalled?: boolean;
	portalRef?: React.RefObject<HTMLElement | null>;
	content?: React.ReactNode;
	contentProps?: ChakraPopover.ContentProps;
	disabled?: boolean;
}

export const ToggleTip = React.forwardRef<HTMLDivElement, ToggleTipProps>(
	(props, ref) => {
		const {
			showArrow,
			children,
			disabled,
			portalled = true,
			content,
			contentProps,
			portalRef,
			...rest
		} = props;

		if (disabled) return children;

		return (
			<ChakraPopover.Root
				{...rest}
				positioning={{ ...rest.positioning, gutter: 4 }}
			>
				<ChakraPopover.Trigger asChild>{children}</ChakraPopover.Trigger>
				<Portal disabled={!portalled} container={portalRef}>
					<ChakraPopover.Positioner>
						<ChakraPopover.Content
							width="auto"
							px="2"
							py="1"
							textStyle="xs"
							rounded="sm"
							ref={ref}
							{...contentProps}
						>
							{showArrow && (
								<ChakraPopover.Arrow>
									<ChakraPopover.ArrowTip />
								</ChakraPopover.Arrow>
							)}
							{content}
						</ChakraPopover.Content>
					</ChakraPopover.Positioner>
				</Portal>
			</ChakraPopover.Root>
		);
	},
);

export interface InfoTipProps extends Partial<ToggleTipProps> {
	/** Names the trigger for screen readers. */
	"aria-label"?: string;
}

/** An info icon that shows its children in a toggle tip; it opens on click, so it works on touch. */
export const InfoTip = React.forwardRef<HTMLDivElement, InfoTipProps>(
	function InfoTip(props, ref) {
		const { children, "aria-label": ariaLabel = "info", ...rest } = props;
		return (
			<ToggleTip content={children} {...rest} ref={ref}>
				<IconButton
					variant="ghost"
					aria-label={ariaLabel}
					size="2xs"
					colorPalette="gray"
					color="fg.muted"
				>
					<Info />
				</IconButton>
			</ToggleTip>
		);
	},
);
