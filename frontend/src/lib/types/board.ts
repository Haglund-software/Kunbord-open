import type { Item } from "./item";

export interface BoardColor {
	id: string;
	name: string;
	hexCode: string;
	fontColor?: string;
}

/** A board without its items, which load per board. */
export interface BoardHeader {
	previousBoard: string | null;
	id: string;
	name: string;
	description: string;
	boardColorId: string;
	boardColor: BoardColor;
}

export interface Board extends BoardHeader {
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
