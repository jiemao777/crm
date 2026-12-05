import { Button } from "@crm/ui/components/button";
import Link from "next/link";

export function SignInButton() {
	return (
		<Button asChild size="xl">
			<Link href="/sign-in">Open PANGOO</Link>
		</Button>
	);
}
