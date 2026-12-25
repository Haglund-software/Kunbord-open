import {
	Box,
	Button,
	Flex,
	Heading,
	HStack,
	IconButton,
	Separator,
	Text,
	VStack,
} from "@chakra-ui/react";
import { CircleHelp } from "lucide-react";
import { Fragment } from "react";
import { Tooltip } from "@/components/ui/common/tooltip";
import type { ITranslations } from "@/i18n/translations";
import type { BoardTemplate, TemplateColumn } from "./boardTemplates";

interface TemplateCardProps {
	t: ITranslations["boardTemplates"];
	template: BoardTemplate;
	disabled: boolean;
	/** This template is being applied. */
	loading: boolean;
	onUse: () => void;
}

/** One template to start from: what it is for, its columns and a button to use it. */
export function TemplateCard({
	t,
	template,
	disabled,
	loading,
	onUse,
}: TemplateCardProps) {
	return (
		<Flex
			direction="column"
			flex="1"
			minW={0}
			borderWidth="1px"
			borderColor="border"
			rounded="xl"
			p={6}
			transition="all 0.15s ease"
			_hover={{
				borderColor: "fg.muted",
			}}
		>
			<VStack align="stretch" gap={2}>
				<HStack gap={2} align="center" justify="space-between">
					<Heading
						as="h3"
						fontSize="lg"
						fontWeight="semibold"
						color="fg"
						flex={1}
						lineClamp={2}
					>
						{template.title}
					</Heading>
					<Tooltip
						content={template.detail}
						openDelay={200}
						showArrow
						contentProps={{ maxW: "xs", textStyle: "sm" }}
					>
						<IconButton
							aria-label={template.helpAria}
							variant="ghost"
							size="sm"
							colorPalette="gray"
							flexShrink={0}
						>
							<CircleHelp size={18} strokeWidth={2} />
						</IconButton>
					</Tooltip>
				</HStack>
				<Text color="fg.muted" fontSize="sm" lineHeight="snug">
					{template.blurb}
				</Text>
				<Text color="fg.muted" fontSize="xs">
					{t.columnsLabel(template.columns.length)}
				</Text>
			</VStack>

			<TemplateColumns columns={template.columns} />

			<Box pt={5} flexShrink={0}>
				<Button
					w="full"
					size="sm"
					variant="outline"
					disabled={disabled}
					loading={loading}
					onClick={onUse}
				>
					{t.useTemplate}
				</Button>
			</Box>
		</Flex>
	);
}

interface TemplateColumnsProps {
	columns: Array<TemplateColumn>;
}

function TemplateColumns({ columns }: TemplateColumnsProps) {
	return (
		<VStack flex={1} gap={0} align="stretch" mt={5} minH={0}>
			{columns.map(({ name, color }, index) => (
				// Column names are unique within a template.
				<Fragment key={name}>
					{index > 0 && <Separator borderColor="border.muted" />}
					<HStack gap={3} py={2.5}>
						<Box w="2px" h="5" rounded="full" bg={color} flexShrink={0} />
						<Text fontSize="sm" color="fg">
							{name}
						</Text>
					</HStack>
				</Fragment>
			))}
		</VStack>
	);
}
