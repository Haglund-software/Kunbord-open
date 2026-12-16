/** Desktop grid: item, board, details, assignee (shared only), menu. */
export function boardTableGridColumns(isShared: boolean, hasMenu: boolean) {
	return [
		"minmax(0, 1fr)",
		"10rem",
		"12rem",
		...(isShared ? ["9rem"] : []),
		...(hasMenu ? ["2.5rem"] : []),
	].join(" ");
}
