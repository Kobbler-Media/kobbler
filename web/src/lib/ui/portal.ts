/** Moves a dialog out of the layer it was opened in, which what follows that layer is drawn over. */
export const portal = (node: HTMLElement) => {
	document.body.append(node);
	return () => node.remove();
};
