export function mailMessagePath(item: { threadId: string; messageId: string }) {
	return `/mail?${new URLSearchParams({ thread: item.threadId, message: item.messageId })}`;
}
