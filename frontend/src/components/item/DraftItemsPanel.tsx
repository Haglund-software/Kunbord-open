import {
	Badge,
	Box,
	Button,
	Field,
	HStack,
	Input,
	Skeleton,
	SkeletonText,
	Stack,
	Text,
} from "@chakra-ui/react";
import { useMutation } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { Check, CheckCheck, RefreshCw, WandSparkles, X } from "lucide-react";
import { useState } from "react";
import { AiOutOfTokensDialog } from "@/components/item/AiOutOfTokensDialog";
import type { NewItemValues } from "@/components/item/NewItemOverlay";
import { useItemAiErrorToast } from "@/components/item/useItemAiErrorToast";
import { successToast } from "@/components/ui/common/toaster";
import { STATIC_BOARD_COLORS } from "@/data/staticColors";
import type { IItem } from "@/i18n/ITranslations";
import { translations } from "@/i18n/translations";
import {
	AI_MEMBER_CAP_REACHED_CODE,
	AI_QUOTA_EXCEEDED_CODE,
	aiUsageResetDate,
	formatAiResetDate,
	readAiErrorCode,
} from "@/lib/aiUsage";
import type { Category, GeneratedItem } from "@/lib/types/category";
import { Priorities } from "@/lib/types/item";
import { SelectedWorkspaceIdAtom } from "@/lib/workspace/selectedWorkspace";
import { generateItemsMutation } from "@/queries";
import { useAiAllowance } from "@/utils/hooks/useAiAllowance";
import { LocaleAtom } from "@/utils/jotai/Locale";

/** Matches the backend's MaxLength on AI prompts. */
const PROMPT_MAX_CHARS = 50;

/** Matches the backend's `MaxExcludedSuggestions`; more are rejected. */
const MAX_EXCLUDED_SUGGESTIONS = 9;

/** Placeholder rows while drafting; the backend drafts five by default. */
const SKELETON_ROWS = [0, 1, 2, 3, 4];

interface Draft extends GeneratedItem {
	key: string;
}

let nextDraftKey = 0;

function DraftRow({
	t,
	draft,
	category,
	busy,
	onAccept,
	onDiscard,
}: {
	t: IItem["new"];
	draft: Draft;
	category: Category | undefined;
	busy: boolean;
	onAccept: () => void;
	onDiscard: () => void;
}) {
	const hex = STATIC_BOARD_COLORS.find(
		(c) => c.id === category?.colorTagId,
	)?.hexCode;

	return (
		<Box borderWidth="1px" rounded="l2" p="3">
			<HStack justify="space-between" align="start" gap="2">
				<Text fontSize="sm" fontWeight="medium" wordBreak="break-word">
					{draft.name}
				</Text>
				{category && (
					<Badge variant="outline" flexShrink={0} maxW="40%">
						<Box w="2" h="2" rounded="full" bg={hex ?? "fg.muted"} />
						<Text truncate>{category.name}</Text>
					</Badge>
				)}
			</HStack>
			{draft.description && (
				<Text
					fontSize="sm"
					color="fg.muted"
					mt="1"
					lineClamp={2}
					wordBreak="break-word"
				>
					{draft.description}
				</Text>
			)}
			<HStack mt="2" gap="1">
				<Button
					size="xs"
					variant="outline"
					onClick={onAccept}
					disabled={busy}
					loading={busy}
				>
					<Check />
					{t.acceptDraftBtn}
				</Button>
				<Button size="xs" variant="ghost" onClick={onDiscard} disabled={busy}>
					<X />
					{t.discardDraftBtn}
				</Button>
			</HStack>
		</Box>
	);
}

/**
 * Drafts several items for one board with AI, from a short prompt and the
 * workspace context the owner allows. Nothing is saved until a draft is
 * accepted, which creates it like any other new item. Remount (key) it per
 * board: drafts are written for the board they were asked for.
 */
export function DraftItemsPanel({
	t,
	boardId,
	categories,
	onAccept,
}: {
	t: IItem["new"];
	boardId: string;
	categories: Array<Category>;
	/** Creates the item; resolves false when it was not saved (already toasted). */
	onAccept: (values: NewItemValues, silent: boolean) => Promise<boolean>;
}) {
	const workspaceId = useAtomValue(SelectedWorkspaceIdAtom) ?? null;
	const [prompt, setPrompt] = useState("");
	const [drafts, setDrafts] = useState<Array<Draft>>([]);
	/** Draft names shown so far, sent back so "Draft more" gives new ones. */
	const [seen, setSeen] = useState<Array<string>>([]);
	const [accepting, setAccepting] = useState<ReadonlySet<string>>(new Set());
	const [acceptingAll, setAcceptingAll] = useState(false);
	const handleAiError = useItemAiErrorToast(t.toasts.tryAgain);
	const locale = useAtomValue(LocaleAtom);
	const { paused, pausedMessage } = useAiAllowance(workspaceId, true);
	/** Why there are no tokens left, while the dialog saying so is open. */
	const [outOfTokens, setOutOfTokens] = useState<string | null>(null);

	const mutation = useMutation({
		...generateItemsMutation(workspaceId),
		onSuccess: (items, { exclude }) => {
			setSeen(
				[...exclude, ...items.map((i) => i.name)].slice(
					-MAX_EXCLUDED_SUGGESTIONS,
				),
			);
			setDrafts((prev) => [
				...prev,
				...items.map((item) => ({ ...item, key: String(nextDraftKey++) })),
			]);
		},
		onError: async (error) => {
			// Out of tokens gets the dialog, as when it is known before asking; anything else the usual toast.
			const code = await readAiErrorCode(error);
			if (
				code === AI_MEMBER_CAP_REACHED_CODE ||
				code === AI_QUOTA_EXCEEDED_CODE
			) {
				const ai = translations[locale].settings.aiUsage;
				const resetsOn = formatAiResetDate(aiUsageResetDate(), locale);
				setOutOfTokens(
					code === AI_MEMBER_CAP_REACHED_CODE
						? ai.pausedMember(resetsOn)
						: ai.pausedPool(resetsOn),
				);
				return;
			}
			await handleAiError(error, t.toasts.draftFailed);
		},
	});

	const trimmedPrompt = prompt.trim().slice(0, PROMPT_MAX_CHARS);

	const draft = (more: boolean) => {
		// A second request may not start while one is running: each is charged.
		if (!trimmedPrompt || mutation.isPending) return;
		// No tokens left here: say so instead of sending a request the server would refuse.
		if (paused) {
			setOutOfTokens(pausedMessage);
			return;
		}
		mutation.mutate({
			prompt: trimmedPrompt,
			boardId,
			exclude: more ? seen : [],
		});
	};

	const remove = (key: string) =>
		setDrafts((prev) => prev.filter((d) => d.key !== key));

	const toValues = (d: Draft): NewItemValues => ({
		name: d.name,
		description: d.description,
		// Categories can change while drafts wait; only send one that still exists.
		categoryId: categories.some((c) => c.id === d.categoryId)
			? d.categoryId
			: null,
		priority: Priorities.None,
		assigneeUserId: null,
	});

	const accept = async (d: Draft) => {
		setAccepting((prev) => new Set(prev).add(d.key));
		const saved = await onAccept(toValues(d), false);
		setAccepting((prev) => {
			const next = new Set(prev);
			next.delete(d.key);
			return next;
		});
		if (saved) remove(d.key);
	};

	// One at a time, in list order, stopping at the first failure.
	const acceptAll = async () => {
		setAcceptingAll(true);
		let created = 0;
		for (const d of drafts) {
			if (!(await onAccept(toValues(d), true))) break;
			remove(d.key);
			created += 1;
		}
		setAcceptingAll(false);
		if (created > 0) successToast(t.toasts.draftsCreated(created));
	};

	return (
		<Stack gap="3">
			<Field.Root>
				<Field.Label>{t.draftPromptLabel}</Field.Label>
				<HStack w="full" gap="2">
					<Input
						placeholder={t.draftPromptPlaceholder}
						value={prompt}
						maxLength={PROMPT_MAX_CHARS}
						autoFocus
						onChange={(e) =>
							setPrompt(e.currentTarget.value.slice(0, PROMPT_MAX_CHARS))
						}
						onKeyDown={(e) => {
							if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
							e.preventDefault();
							// Enter also confirms an IME candidate (Japanese, Chinese,
							// Korean). Safari reports that keydown with isComposing false
							// but keyCode 229.
							if (e.nativeEvent.isComposing || e.keyCode === 229) return;
							draft(false);
						}}
					/>
					<Button
						onClick={() => draft(false)}
						disabled={!trimmedPrompt || acceptingAll || mutation.isPending}
						loading={mutation.isPending && drafts.length === 0}
					>
						<WandSparkles />
						{t.draftBtn}
					</Button>
				</HStack>
			</Field.Root>

			<Stack gap="2" aria-busy={mutation.isPending}>
				{drafts.map((d) => (
					<DraftRow
						key={d.key}
						t={t}
						draft={d}
						category={categories.find((c) => c.id === d.categoryId)}
						busy={acceptingAll || accepting.has(d.key)}
						onAccept={() => void accept(d)}
						onDiscard={() => remove(d.key)}
					/>
				))}
				{mutation.isPending &&
					SKELETON_ROWS.map((row) => (
						<Box key={row} borderWidth="1px" rounded="l2" p="3">
							<Skeleton h="4" w="60%" />
							<SkeletonText noOfLines={2} gap="2" mt="2" />
						</Box>
					))}
			</Stack>

			{drafts.length > 0 && (
				<HStack gap="2" wrap="wrap">
					<Button
						size="sm"
						onClick={() => void acceptAll()}
						disabled={mutation.isPending}
						loading={acceptingAll}
					>
						<CheckCheck />
						{t.acceptAllDraftsBtn}
					</Button>
					<Button
						size="sm"
						variant="outline"
						onClick={() => draft(true)}
						disabled={!trimmedPrompt || acceptingAll}
						loading={mutation.isPending}
					>
						<RefreshCw />
						{t.draftMoreBtn}
					</Button>
				</HStack>
			)}
			<AiOutOfTokensDialog
				open={outOfTokens != null}
				message={outOfTokens ?? ""}
				onClose={() => setOutOfTokens(null)}
			/>
		</Stack>
	);
}
