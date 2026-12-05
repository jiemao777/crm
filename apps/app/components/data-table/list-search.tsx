"use client";

import Search from "@carbon/icons-react/es/Search";
import { CustomerSearchField } from "@crm/ui/components/customer-list-toolbar";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@crm/ui/components/input-group";
import { useSearchInput } from "@crm/ui/hooks/use-search-input";
import { useQueryStates } from "nuqs";
import { searchParsers } from "./list-search-params";

export function ListSearch({
	placeholder,
	field,
	commitOnEnter = false,
}: {
	placeholder: string;
	field?: string;
	commitOnEnter?: boolean;
}) {
	const [{ q }, setState] = useQueryStates(searchParsers);

	const [value, setValue] = useSearchInput(q, (next) =>
		setState({ q: next, page: 1 }),
	);

	const input = (
		<InputGroup className={field ? "w-full sm:w-80" : "w-full sm:w-64"}>
			<InputGroupAddon>
				<Search />
			</InputGroupAddon>
			<InputGroupInput
				placeholder={placeholder}
				aria-label={field ? `${field} ${placeholder}` : placeholder}
				value={value}
				onChange={(event) => setValue(event.target.value)}
				onKeyDown={
					commitOnEnter
						? (event) => {
								if (event.key !== "Enter" || event.nativeEvent.isComposing)
									return;
								event.preventDefault();
								void setState({ q: value, page: 1 });
							}
						: undefined
				}
				autoComplete="off"
			/>
		</InputGroup>
	);
	return field ? (
		<CustomerSearchField label={field}>{input}</CustomerSearchField>
	) : (
		input
	);
}
