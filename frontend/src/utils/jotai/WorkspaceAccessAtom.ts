import { atom } from "jotai";
import type { WorkspaceAccess } from "@/lib/types/workspaceAccess";

export const WorkspaceAccessAtom = atom([] as WorkspaceAccess[]);
