import { z } from "zod";
import { productBasicInformation } from "./product-basic-information.contracts";
import { productBundleChildren } from "./product-bundle-children.contracts";

export {
	productBundleChild,
	productBundleChildren,
} from "./product-bundle-children.contracts";

export const productBundleCreateInput = z
	.object({
		information: productBasicInformation,
		children: productBundleChildren,
	})
	.strict();
