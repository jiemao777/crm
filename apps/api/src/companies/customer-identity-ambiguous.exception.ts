import { ConflictException } from "@nestjs/common";

export class CustomerIdentityAmbiguousException extends ConflictException {
	constructor(message = "匹配多个客户或联系人，请明确选择后重试") {
		super(message);
	}
}
