export function mergeTemplateDraft(current: string, body: string): string {
	const template = body.trim();
	if (!template) return current;
	const existing = current.trim();
	return existing ? `${existing}\n${template}` : template;
}
