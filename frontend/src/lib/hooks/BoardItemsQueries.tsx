import { useQuery } from "@tanstack/react-query";
import { useIsWorkspaceLive } from "@/lib/signalr/WorkspaceHubProvider";
import { boardItemsQuery } from "@/queries";

interface BoardItemsQueriesProps {
	workspaceId: string | null;
	/** In board order, which is also the order their items are asked for in. */
	boardIds: ReadonlyArray<string> | undefined;
	/** Fetches the items. Without it, the ones that are cached are only kept. */
	enabled: boolean;
}

/**
 * One query per board for its items. Renders nothing: the items are read from
 * `boardsStore`.
 */
export function BoardItemsQueries({
	workspaceId,
	boardIds = [],
	enabled,
}: BoardItemsQueriesProps) {
	const isLive = useIsWorkspaceLive(workspaceId);
	return boardIds.map((boardId) => (
		<BoardItemsQuery
			key={`${workspaceId} ${boardId}`}
			workspaceId={workspaceId}
			boardId={boardId}
			enabled={enabled}
			isLive={isLive}
		/>
	));
}

function BoardItemsQuery({
	workspaceId,
	boardId,
	enabled,
	isLive,
}: {
	workspaceId: string | null;
	boardId: string;
	enabled: boolean;
	isLive: boolean;
}) {
	useQuery({
		...boardItemsQuery(workspaceId, boardId, { enabled, isLive }),
		notifyOnChangeProps: [],
	});
	return null;
}
