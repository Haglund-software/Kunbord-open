namespace backend.Data;

/// <summary>
/// SQL for <c>public.move_private_item()</c>, which moves an item within or across boards' linked lists; called by
/// <c>ItemEndpoints</c>. Shared by the migration and by the integration-test bootstrap, which builds its schema
/// with EnsureCreated and so never runs migrations. Idempotent.
/// </summary>
public static class ItemMoveFunction
{
    /// <summary>Counts the move on the item itself; the neighbors that shift around it aren't counted.</summary>
    internal const string CountMoveSql = """
        ,
                   "MovedCount" = "MovedCount" + 1,
                   "DifferentBoardCount" = "DifferentBoardCount"
                       + CASE WHEN v_source_board_id <> p_target_board_id THEN 1 ELSE 0 END
        """;

    public const string UpSql = $"""
        CREATE OR REPLACE FUNCTION public.move_private_item(
            p_item_id        uuid,
            p_target_board_id uuid,
            p_workspace_id   uuid,
            p_after_item_id  uuid    DEFAULT NULL::uuid,
            p_max_items      integer DEFAULT NULL
        ) RETURNS void
        LANGUAGE plpgsql
        AS $function$
        DECLARE
            v_source_board_id    uuid;
            v_current_prev       uuid;   -- moving item's current PreviousItem
            v_child_of_moving    uuid;   -- item that currently points to the moving item
            v_child_of_after     uuid;   -- item that currently points to p_after_item_id
            v_old_head           uuid;   -- current head of target board (for move-to-top)
            v_dest_count         integer;
        BEGIN
            -- ===================================================================
            -- 1. Validate inputs & lock the moving item
            -- ===================================================================
            SELECT "BoardId", "PreviousItem"
              INTO v_source_board_id, v_current_prev
              FROM "Items"
             WHERE "Id" = p_item_id
               FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Item % not found', p_item_id;
            END IF;

            IF p_after_item_id = p_item_id THEN
                RAISE EXCEPTION 'Cannot place an item after itself';
            END IF;

            -- Verify target board belongs to the workspace
            IF NOT EXISTS (
                SELECT 1 FROM "Boards"
                 WHERE "Id" = p_target_board_id
                   AND "WorkspaceId" = p_workspace_id
            ) THEN
                RAISE EXCEPTION 'Target board % not found in workspace', p_target_board_id;
            END IF;

            -- Verify source board also belongs to the workspace (prevents tampering)
            IF NOT EXISTS (
                SELECT 1 FROM "Boards"
                 WHERE "Id" = v_source_board_id
                   AND "WorkspaceId" = p_workspace_id
            ) THEN
                RAISE EXCEPTION 'Source board % not in workspace', v_source_board_id;
            END IF;

            -- ===================================================================
            -- 2. Validate & lock the after-item (if inserting after a specific item)
            -- ===================================================================
            IF p_after_item_id IS NOT NULL THEN
                IF NOT EXISTS (
                    SELECT 1 FROM "Items"
                     WHERE "Id" = p_after_item_id
                       AND "BoardId" = p_target_board_id
                       FOR UPDATE
                ) THEN
                    RAISE EXCEPTION 'After-item % not found on target board %', p_after_item_id, p_target_board_id;
                END IF;
            END IF;

            -- ===================================================================
            -- 3. No-op: item is already in the correct position
            -- ===================================================================
            IF v_source_board_id = p_target_board_id THEN
                -- Moving to top and already the head
                IF p_after_item_id IS NULL AND v_current_prev IS NULL THEN
                    RETURN;
                END IF;
                -- Moving after the item it already follows
                IF p_after_item_id IS NOT NULL AND v_current_prev = p_after_item_id THEN
                    RETURN;
                END IF;
            END IF;

            -- ===================================================================
            -- 3b. Item limit check (cross-board moves only)
            -- ===================================================================
            IF v_source_board_id <> p_target_board_id AND p_max_items IS NOT NULL THEN
                SELECT COUNT(*) INTO v_dest_count
                  FROM "Items"
                 WHERE "BoardId" = p_target_board_id;

                IF v_dest_count >= p_max_items THEN
                    RAISE EXCEPTION 'Item limit reached (%) on destination board', p_max_items;
                END IF;
            END IF;

            -- ===================================================================
            -- 4. Lock affected neighbors to prevent concurrent corruption
            -- ===================================================================

            -- Lock the item that currently points to the moving item (its "child")
            SELECT "Id" INTO v_child_of_moving
              FROM "Items"
             WHERE "PreviousItem" = p_item_id
               AND "BoardId" = v_source_board_id
               FOR UPDATE;

            -- Lock the item at the insertion point
            IF p_after_item_id IS NOT NULL THEN
                SELECT "Id" INTO v_child_of_after
                  FROM "Items"
                 WHERE "PreviousItem" = p_after_item_id
                   AND "BoardId" = p_target_board_id
                   AND "Id" <> p_item_id
                   FOR UPDATE;
            ELSE
                -- Move to top: lock the current head of the target board
                SELECT "Id" INTO v_old_head
                  FROM "Items"
                 WHERE "PreviousItem" IS NULL
                   AND "BoardId" = p_target_board_id
                   AND "Id" <> p_item_id
                   FOR UPDATE;
            END IF;

            -- ===================================================================
            -- 5. Detach the moving item from its current position
            -- ===================================================================
            UPDATE "Items"
               SET "PreviousItem" = NULL{CountMoveSql}
             WHERE "Id" = p_item_id;

            -- Relink the gap: child of moving item inherits moving item's old prev
            IF v_child_of_moving IS NOT NULL THEN
                UPDATE "Items"
                   SET "PreviousItem" = v_current_prev
                 WHERE "Id" = v_child_of_moving;
            END IF;

            -- ===================================================================
            -- 6. Insert at new position
            -- ===================================================================
            IF p_after_item_id IS NOT NULL THEN
                -- Clear the slot first to avoid potential unique constraint collisions
                IF v_child_of_after IS NOT NULL THEN
                    UPDATE "Items"
                       SET "PreviousItem" = NULL
                     WHERE "Id" = v_child_of_after;
                END IF;

                -- Place after the target item
                UPDATE "Items"
                   SET "BoardId" = p_target_board_id,
                       "PreviousItem" = p_after_item_id
                 WHERE "Id" = p_item_id;

                -- Relink: old child of after-item now points to the moved item
                IF v_child_of_after IS NOT NULL THEN
                    UPDATE "Items"
                       SET "PreviousItem" = p_item_id
                     WHERE "Id" = v_child_of_after;
                END IF;
            ELSE
                -- Move to top of target board
                UPDATE "Items"
                   SET "BoardId" = p_target_board_id,
                       "PreviousItem" = NULL
                 WHERE "Id" = p_item_id;

                -- Old head now points to the moved item
                IF v_old_head IS NOT NULL THEN
                    UPDATE "Items"
                       SET "PreviousItem" = p_item_id
                     WHERE "Id" = v_old_head;
                END IF;
            END IF;

        END;
        $function$;
        """;
}
