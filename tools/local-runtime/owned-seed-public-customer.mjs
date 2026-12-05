export default async function seed({ query, state }) {
	const companyId = `owned-pool-${state.token}`;
	await query(
		'INSERT INTO "customerPoolSettings"(id,"cooldownEnabled","showHistoricalDealsAfterClaim","showContactsInPool","releaseReasonRequired","hideDisabledWhitelistMembers",timezone,"updatedAt") VALUES($1,false,false,true,false,true,$2,now())',
		["workspace", "Asia/Shanghai"],
	);
	await query(
		'INSERT INTO company(id,name,"poolState","poolEnteredAt","customerNumber","updatedAt") VALUES($1,$2,\'PUBLIC\',now(),$3,now())',
		[companyId, "Owned public customer", "OWNED-POOL-001"],
	);
	return { companyId };
}
