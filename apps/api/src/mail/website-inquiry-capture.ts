import { type Db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { Injectable } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
@Injectable()
export class WebsiteInquiryCapture {
	constructor(@InjectDatabase() private readonly db: Db) {}
	async rules(mailbox: string) {
		return this.db.websiteInquirySettings.findFirst({
			where: { id: WORKSPACE_ID, mailbox: mailbox.trim().toLowerCase() },
			select: {
				mailbox: true,
				captureFrom: true,
				contactSender: true,
				contactPrefix: true,
				inquirySender: true,
				inquiryPrefix: true,
			},
		});
	}
}
