import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	productBasicInformationSaveInput,
	productCatalogDetailInput,
	productCatalogListInput,
	productDeleteInput,
} from "./product-basic-information.contracts";
import { ProductCatalogService } from "./product-catalog.service";
import {
	productCategoryCatalogReadInput,
	productCategoryCatalogSaveInput,
} from "./product-categories.contracts";
import {
	productConfigurationVersionInput,
	productSpecificationDefinition,
	productSpecificationGroupDefinition,
	productSpecificationGroupUpdateInput,
	productSpecificationUpdateInput,
	productSpecificationValueCreateInput,
	productSpecificationValueDeleteInput,
	productSpecificationValueUpdateInput,
} from "./product-configuration.contracts";
import { ProductConfigurationService } from "./product-configuration.service";
import {
	productVariantPreviewInput,
	productVariantsCreateInput,
	productVariantUpdateInput,
} from "./product-variants.contracts";

const productUpdateInput = productBasicInformationSaveInput.options[1];
const productCreateInput = productBasicInformationSaveInput.options[0];

@Router({ alias: "products" })
@UseMiddlewares(AuthMiddleware)
export class ProductsRouter {
	constructor(
		@Inject(ProductCatalogService)
		private readonly service: ProductCatalogService,
		@Inject(ProductConfigurationService)
		private readonly configuration: ProductConfigurationService,
	) {}
	@Mutation({ input: productCategoryCatalogSaveInput })
	saveCategoryCatalog(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof productCategoryCatalogSaveInput>,
	) {
		return this.configuration.saveCategoryCatalog(ctx.user.id, input);
	}

	@Query({ input: productCategoryCatalogReadInput })
	categoryCatalog(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof productCategoryCatalogReadInput>,
	) {
		return this.configuration.categoryCatalog(ctx.user.id, input);
	}

	@Mutation({ input: productVariantUpdateInput })
	updateVariant(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productVariantUpdateInput>,
	) {
		return this.configuration.updateVariant(ctx.user.id, input);
	}
	@Mutation({ input: productVariantsCreateInput })
	createVariants(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productVariantsCreateInput>,
	) {
		return this.configuration.createVariants(ctx.user.id, input);
	}
	@Query({ input: productVariantPreviewInput })
	previewVariants(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productVariantPreviewInput>,
	) {
		return this.configuration.previewVariants(ctx.user.id, input);
	}
	@Mutation({ input: productConfigurationVersionInput })
	deleteSpecification(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productConfigurationVersionInput>,
	) {
		return this.configuration.deleteSpecification(ctx.user.id, input);
	}
	@Mutation({ input: productSpecificationValueDeleteInput })
	deleteSpecificationValue(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productSpecificationValueDeleteInput>,
	) {
		return this.configuration.deleteSpecificationValue(ctx.user.id, input);
	}
	@Mutation({ input: productSpecificationValueCreateInput })
	createSpecificationValue(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productSpecificationValueCreateInput>,
	) {
		return this.configuration.createSpecificationValue(ctx.user.id, input);
	}
	@Mutation({ input: productSpecificationValueUpdateInput })
	updateSpecificationValue(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productSpecificationValueUpdateInput>,
	) {
		return this.configuration.updateSpecificationValue(ctx.user.id, input);
	}
	@Mutation({ input: productSpecificationUpdateInput })
	updateSpecification(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productSpecificationUpdateInput>,
	) {
		return this.configuration.updateSpecification(ctx.user.id, input);
	}
	@Mutation({ input: productSpecificationGroupUpdateInput })
	updateSpecificationGroup(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productSpecificationGroupUpdateInput>,
	) {
		return this.configuration.updateSpecificationGroup(ctx.user.id, input);
	}
	@Mutation({ input: productConfigurationVersionInput })
	deleteSpecificationGroup(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productConfigurationVersionInput>,
	) {
		return this.configuration.deleteSpecificationGroup(ctx.user.id, input);
	}
	@Query({ input: productCatalogListInput })
	specificationOptions(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productCatalogListInput>,
	) {
		return this.configuration.specificationOptions(ctx.user.id, input);
	}
	@Query({ input: productCatalogListInput })
	specifications(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productCatalogListInput>,
	) {
		return this.configuration.specifications(ctx.user.id, input);
	}
	@Query({ input: productCatalogListInput })
	specificationGroups(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productCatalogListInput>,
	) {
		return this.configuration.specificationGroups(ctx.user.id, input);
	}
	@Mutation({ input: productSpecificationDefinition })
	createSpecification(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productSpecificationDefinition>,
	) {
		return this.configuration.createSpecification(ctx.user.id, input);
	}
	@Mutation({ input: productSpecificationGroupDefinition })
	createSpecificationGroup(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productSpecificationGroupDefinition>,
	) {
		return this.configuration.createSpecificationGroup(ctx.user.id, input);
	}
	@Mutation({ input: productCreateInput })
	create(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productCreateInput>,
	) {
		return this.service.create(ctx.user.id, input);
	}
	@Query({ input: productCategoryCatalogReadInput })
	categoryCounts(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.categoryCounts(ctx.user.id);
	}

	@Query({ input: productCatalogDetailInput })
	detail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productCatalogDetailInput>,
	) {
		return this.service.detail(ctx.user.id, input);
	}
	@Mutation({ input: productDeleteInput })
	remove(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productDeleteInput>,
	) {
		return this.service.remove(ctx.user.id, input);
	}
	@Query({ input: productCatalogListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productCatalogListInput>,
	) {
		return this.service.list(ctx.user.id, input);
	}
	@Mutation({ input: productUpdateInput })
	update(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof productUpdateInput>,
	) {
		return this.service.update(ctx.user.id, input);
	}
}
