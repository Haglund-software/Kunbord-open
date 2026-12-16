/**
 * One atom per key, made on first use and then kept, so every render (and
 * every card on a board) gets the same atom. Keys are board and item ids; a
 * session meets few enough of them to keep them all.
 */
export function atomPerKey<A>(create: (key: string) => A): (key: string) => A {
	const atoms = new Map<string, A>();
	return (key) => {
		let cached = atoms.get(key);
		if (cached === undefined) {
			cached = create(key);
			atoms.set(key, cached);
		}
		return cached;
	};
}
