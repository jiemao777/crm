type SessionStore = {
	session: {
		deleteMany: (args: {
			where: { userId: string; id: { not: string } };
		}) => Promise<unknown>;
	};
};

export async function revokeOtherSessions(
	database: SessionStore,
	userId: string,
	currentSessionId: string,
) {
	if (!userId || !currentSessionId) return;
	await database.session.deleteMany({
		where: {
			userId,
			id: { not: currentSessionId },
		},
	});
}
