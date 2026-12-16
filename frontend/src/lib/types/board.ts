import type { Item } from "./item";

export interface BoardColor {
	id: string;
	name: string;
	hexCode: string;
	fontColor?: string;
}

export interface Board {
	previousBoard: string | null;
	id: string;
	name: string;
	description: string;
	boardColorId: string;
	boardColor: BoardColor;
	items: Array<Item>;
}

export interface CreateBoardInput {
	name: string;
	description: string;
}

export interface UpdateBoardInput {
	name?: string;
	description?: string;
}

export enum BoardTemplateId {
	three = "three",
	four = "four",
}

export interface BoardSummary {
	id: string;
	name: string;
	description?: string;
	previousBoard: string | null;
	boardColor: BoardColor | null;
	itemCount: number;
}
