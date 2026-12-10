import { Badge } from "@crm/ui/components/badge";

export type SupplierCreatorView =
	| {
			kind: "user";
			name: string;
			email: string;
			departed: false;
	  }
	| {
			kind: "legacy";
			name: string;
			email: null;
			departed: true;
	  }
	| null;

export function supplierCreatorText(creator: SupplierCreatorView) {
	if (!creator) return "—";
	return creator.departed ? `${creator.name}（已离职）` : creator.name;
}

export function SupplierCreator({ creator }: { creator: SupplierCreatorView }) {
	if (!creator) return <span>—</span>;
	return (
		<span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
			<span className="break-words">{creator.name}</span>
			{creator.departed ? (
				<Badge variant="secondary">已离职</Badge>
			) : (
				<span className="text-sm text-muted-foreground">{creator.email}</span>
			)}
		</span>
	);
}
