export function getAppTitle() {
	return process.env.APP_TITLE?.trim() || "PANGOO";
}

export function isIngchoBrand() {
	return getAppTitle().toLowerCase() === "ingcho";
}
