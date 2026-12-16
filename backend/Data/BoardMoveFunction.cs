namespace backend.Data;

/// <summary>
/// SQL for <c>public.move_private_board()</c>, which moves a board within its workspace's linked list; called by
/// <c>BoardEndpoints</c>. Shared by the migration and by the integration-test bootstrap, which builds its schema
/// with EnsureCreated and so never runs migrations. Idempotent.
/// </summary>
public static class BoardMoveFunction
{
    public const string UpSql = """
        CREATE OR REPLACE FUNCTION public.move_private_board(
            p_board_id       uuid,
            p_workspace_id   uuid,
            p_after_board_id uuid DEFAULT NULL::uuid
        ) RETURNS void
        LANGUAGE plpgsql
        AS $function$
        DECLARE
            v_current_prev       uuid;   -- moving board's current PreviousBoard
            v_child_of_moving    uuid;   -- board that currently points to the moving board
            v_child_of_after     uuid;   -- board that currently points to p_after_board_id
            v_old_head           uuid;   -- current head of workspace (for move-to-head)
        BEGIN
            -- ===================================================================
            -- 1. Validate inputs & lock the moving board
            -- ===================================================================
            SELECT "PreviousBoard"
              INTO v_current_prev
              FROM "Boards"
             WHERE "Id" = p_board_id
               AND "WorkspaceId" = p_workspace_id
               FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Board % not found in workspace %', p_board_id, p_workspace_id;
            END IF;

            IF p_after_board_id = p_board_id THEN
                RAISE EXCEPTION 'Cannot place a board after itself';
            END IF;

            -- ===================================================================
            -- 2. Validate & lock the after-board (if inserting after a specific board)
            -- ===================================================================
            IF p_after_board_id IS NOT NULL THEN
                IF NOT EXISTS (
                    SELECT 1 FROM "Boards"
                     WHERE "Id" = p_after_board_id
                       AND "WorkspaceId" = p_workspace_id
                       FOR UPDATE
                ) THEN
                    RAISE EXCEPTION 'After-board % not found in workspace %', p_after_board_id, p_workspace_id;
                END IF;
            END IF;

            -- ===================================================================
            -- 3. No-op: board is already in the correct position
            -- ===================================================================
            -- Moving to head and already the head
            IF p_after_board_id IS NULL AND v_current_prev IS NULL THEN
                RETURN;
            END IF;
            -- Moving after the board it already follows
            IF p_after_board_id IS NOT NULL AND v_current_prev = p_after_board_id THEN
                RETURN;
            END IF;

            -- ===================================================================
            -- 4. Lock affected neighbors to prevent concurrent corruption
            -- ===================================================================

            -- Lock the board that currently points to the moving board (its "child")
            SELECT "Id" INTO v_child_of_moving
              FROM "Boards"
             WHERE "PreviousBoard" = p_board_id
               AND "WorkspaceId" = p_workspace_id
               FOR UPDATE;

            -- Lock the board at the insertion point
            IF p_after_board_id IS NOT NULL THEN
                SELECT "Id" INTO v_child_of_after
                  FROM "Boards"
                 WHERE "PreviousBoard" = p_after_board_id
                   AND "WorkspaceId" = p_workspace_id
                   AND "Id" <> p_board_id
                   FOR UPDATE;
            ELSE
                -- Move to head: lock the current head of the workspace
                SELECT "Id" INTO v_old_head
                  FROM "Boards"
                 WHERE "PreviousBoard" IS NULL
                   AND "WorkspaceId" = p_workspace_id
                   AND "Id" <> p_board_id
                   FOR UPDATE;
            END IF;

            -- ===================================================================
            -- 5. Detach the moving board from its current position
            -- ===================================================================
            UPDATE "Boards"
               SET "PreviousBoard" = NULL
             WHERE "Id" = p_board_id;

            -- Relink the gap: child of moving board inherits moving board's old prev
            IF v_child_of_moving IS NOT NULL THEN
                UPDATE "Boards"
                   SET "PreviousBoard" = v_current_prev
                 WHERE "Id" = v_child_of_moving;
            END IF;

            -- ===================================================================
            -- 6. Insert at new position
            -- ===================================================================
            IF p_after_board_id IS NOT NULL THEN
                -- Clear the slot first to avoid potential unique constraint collisions
                IF v_child_of_after IS NOT NULL THEN
                    UPDATE "Boards"
                       SET "PreviousBoard" = NULL
                     WHERE "Id" = v_child_of_after;
                END IF;

                -- Place after the target board
                UPDATE "Boards"
                   SET "PreviousBoard" = p_after_board_id
                 WHERE "Id" = p_board_id;

                -- Relink: old child of after-board now points to the moved board
                IF v_child_of_after IS NOT NULL THEN
                    UPDATE "Boards"
                       SET "PreviousBoard" = p_board_id
                     WHERE "Id" = v_child_of_after;
                END IF;
            ELSE
                -- Move to head of workspace
                UPDATE "Boards"
                   SET "PreviousBoard" = NULL
                 WHERE "Id" = p_board_id;

                -- Old head now points to the moved board
                IF v_old_head IS NOT NULL THEN
                    UPDATE "Boards"
                       SET "PreviousBoard" = p_board_id
                     WHERE "Id" = v_old_head;
                END IF;
            END IF;

        END;
        $function$;
        """;
}
