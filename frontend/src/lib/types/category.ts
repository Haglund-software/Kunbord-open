export interface Category {
	id: string;
	name: string;
	colorTagId?: string;
	itemCount?: number;
}

export interface GeneratedCategory {
	name: string;
	colorTagId: string | null;
}

/** An AI item draft; nothing is saved until it is accepted. */
export interface GeneratedItem {
	name: string;
	description: string;
	categoryId: string | null;
}

export interface SuggestedCategory extends GeneratedCategory {
	clientId: string;
}
