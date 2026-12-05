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
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import { DealsService } from "../deals/deals.service";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	confirmExcelInput,
	confirmMailQuote,
	mailQuoteAttachment,
	mailQuoteSource,
	mapExcelInput,
	suggestColumnsInput,
} from "./excel-quotation.contracts";
import { ExcelQuotationFiles } from "./excel-quotation-files.service";
import { MailQuotationService } from "./mail-quotation.service";
import {
	convertCustomerQuotationInput,
	quotationKey,
	quotationList,
	quotationLookup,
	revisionInput,
} from "./quotations.contracts";
import { QuotationsService } from "./quotations.service";

@Router({ alias: "quotations" })
@UseMiddlewares(AuthMiddleware)
export class QuotationsRouter {
	constructor(
		@Inject(QuotationsService) private readonly service: QuotationsService,
		@Inject(ExcelQuotationFiles) private readonly excel: ExcelQuotationFiles,
		@Inject(MailQuotationService) private readonly mail: MailQuotationService,
		@Inject(DealsService) private readonly deals: DealsService,
	) {}
	@Query({ input: mailQuoteSource.pick({ companyId: true }) })
	async emailSources(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: { companyId: string },
	) {
		return this.mail.options(ctx.user.id, input.companyId);
	}
	@Mutation({ input: mailQuoteAttachment })
	async parseEmailAttachment(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailQuoteAttachment>,
	) {
		return this.excel.stageMail(ctx.user.id, input.companyId, {
			messageId: input.messageId,
			attachmentId: input.attachmentId,
		});
	}
	@Mutation({ input: mailQuoteSource })
	async extractFromEmailBody(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mailQuoteSource>,
	) {
		return this.mail.extract(ctx.user.id, input);
	}
	@Mutation({ input: confirmMailQuote })
	async confirmEmailImport(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof confirmMailQuote>,
	) {
		return this.mail.confirm(ctx.user.id, input);
	}
	@Mutation({ input: suggestColumnsInput })
	async suggestColumns(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof suggestColumnsInput>,
	) {
		return this.excel.suggest(
			ctx.user.id,
			input.companyId,
			input.uploadToken,
			input.sheetName,
		);
	}
	@Query()
	fileAvailability() {
		return { configured: !!customerDocumentStorageRoot() };
	}
	@Query()
	listTemplates() {
		return this.excel.listTemplates();
	}
	@Mutation({ input: mapExcelInput })
	async mapExcel(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof mapExcelInput>,
	) {
		return this.excel.remap(
			ctx.user.id,
			input.companyId,
			input.uploadToken,
			input.mapping,
		);
	}
	@Mutation({ input: confirmExcelInput })
	async confirmImport(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof confirmExcelInput>,
	) {
		return this.excel.confirm(ctx.user.id, input);
	}
	@Query({ input: quotationList })
	async list(@Input() input: z.infer<typeof quotationList>) {
		return this.service.list(input);
	}
	@Query({ input: quotationLookup })
	async lookupItems(@Input() input: z.infer<typeof quotationLookup>) {
		return this.service.lookupItems(input);
	}
	@Query({ input: quotationKey })
	async detail(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof quotationKey>,
	) {
		return this.service.detail(input.id, ctx.user.id);
	}
	@Mutation({ input: revisionInput })
	async createRevision(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof revisionInput>,
	) {
		return this.service.createRevision(ctx.user.id, input);
	}
	@Mutation({ input: convertCustomerQuotationInput })
	async convertToOrder(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof convertCustomerQuotationInput>,
	) {
		return this.deals.convertCustomerQuotationToOrder(input, ctx.user.id);
	}
}
