import {
	type CustomerProductCatalogSnapshot,
	createCustomerProductCatalog,
	validateCustomerProductCatalogSnapshot,
} from "@crm/db/customer-product-catalog";
import { BadRequestException } from "@nestjs/common";
import snapshot from "./customer-main-products.json";

export const customerMainProductCatalog: CustomerProductCatalogSnapshot =
	snapshot;
validateCustomerProductCatalogSnapshot(customerMainProductCatalog);
export const customerMainProductIndex = createCustomerProductCatalog(
	customerMainProductCatalog.nodes,
);

export function requireCustomerMainProductSelection(values: readonly string[]) {
	try {
		return customerMainProductIndex
			.resolveSelection(values)
			.map((item) => item.value);
	} catch {
		throw new BadRequestException("主营产品分类不存在或重复，请重新选择");
	}
}
