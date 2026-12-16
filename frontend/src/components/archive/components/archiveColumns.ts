/** Desktop grid: item, details, source board, archived by (shared only), archived at. */
export function archiveGridColumns(isShared: boolean) {
	return isShared
		? "minmax(0, 1fr) 11rem 9rem 9rem 10rem"
		: "minmax(0, 1fr) 11rem 10rem 10rem";
}
