import type { Category } from "@/lib/types/category";
import { api, ignoringNotFound } from "./client";

export const getCategories = (workspaceId: string) =>
	api
		.get("api/category", { searchParams: { workspaceId } })
		.json<Array<Category>>();

export const createCategory = (
	name: string,
	colorTagId: string | null,
	workspaceId: string,
) =>
	api
		.post("api/category", {
			json: { name, colorTagId },
			searchParams: { workspaceId },
		})
		.json<Category>();

export const updateCategory = (
	id: string,
	updates: { name: string; colorTagId?: string | null },
	workspaceId: string,
) =>
	api
		.patch(`api/category/${id}`, {
			json: updates,
			searchParams: { workspaceId },
		})
		.json<Category>();

export const deleteCategory = (id: string, workspaceId: string) =>
	ignoringNotFound(
		api.delete(`api/category/${id}`, { searchParams: { workspaceId } }),
	);
