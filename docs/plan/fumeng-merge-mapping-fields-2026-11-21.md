# M1 · 孚盟快照逐表逐字段映射

行数为 `fumeng_snapshot_20261121` 的物理行数。M1 汇报单独列最终导入范围。源档案字段随同一源主键保存，作为历史详情或对账信息。拟建字段随 D1–D10 确认后的各阶段实现。

| 源表 | 快照行数 | 处理 |
| --- | ---: | --- |
| `activity_logs` | 6,497 | 历史审计来源与已确认的单据动态 |
| `attribution_executions` | 6,764 | 历史归属和导入行识别依据 |
| `bom_items` | 0 | 合并到 ProductBundleItem |
| `customer_bank_accounts` | 0 | 新增 CompanyBankAccount |
| `customer_contacts` | 8,928 | 合并到 Contact |
| `customers` | 8,905 | 合并到 Company |
| `dictionaries` | 1 | 合并到 CustomerSource / CustomerStage 等 |
| `document_counters` | 11 | D7 历史号段、续号调查 |
| `documents` | 844 | 合并到 CustomerDocument |
| `handover_preview_items` | 0 | 留在原快照 |
| `invitation_roles` | 0 | 留在原快照 |
| `logistics_bank_accounts` | 0 | 新增 LogisticsBankAccount |
| `logistics_companies` | 214 | 新增 LogisticsCompany |
| `logistics_contacts` | 98 | 新增 LogisticsContact |
| `member_data_scopes` | 138 | D4 可见范围及权限验收 |
| `member_roles` | 53 | D3 现有人员岗位参照 |
| `member_scope_changes` | 138 | 历史范围变更证明 |
| `negotiation_documents` | 0 | 新增 NegotiationDocument |
| `notes` | 3 | 合并到 Activity |
| `numbering_rules` | 0 | D7 编号规则参照 |
| `order_milestones` | 14 | 新增 OrderMilestone |
| `organization_invitations` | 0 | 留在原快照 |
| `organization_members` | 53 | D2 用户映射、历史人员快照 |
| `organizations` | 1 | 校验目标 Pangoo 归属 |
| `payment_records` | 1 | 新增 SupplierPayment |
| `payment_request_orders` | 2,834 | 新增 PaymentRequestOrder |
| `payment_requests` | 3,852 | 新增 PaymentRequest |
| `product_price_tiers` | 10 | 合并到 ProductPriceTier |
| `products` | 6 | 合并到 ProductCatalogEntry |
| `profiles` | 53 | D2 历史姓名、邮箱与账号核对 |
| `purchase_order_items` | 2 | 新增 PurchaseOrderItem |
| `purchase_order_status_history` | 0 | 新增 PurchaseOrderStatusHistory |
| `purchase_orders` | 2 | 新增 PurchaseOrder |
| `quotation_items` | 4 | 合并到 QuotationItem |
| `quotation_status_history` | 5 | 新增 QuotationStatusHistory |
| `quotations` | 3 | 合并到 Quotation |
| `receipt_allocations` | 0 | 新增 ReceiptAllocation |
| `receipt_plans` | 0 | 合并到 OrderPaymentPlan / Payment |
| `receipts` | 0 | 新增 Receipt |
| `role_capabilities` | 376 | D3 操作权限验收 |
| `roles` | 6 | D3 岗位参照 |
| `sales_order_approval_events` | 4 | 新增 历史审批事件 |
| `sales_order_items` | 3 | 合并到 SalesOrderItem |
| `sales_order_status_history` | 0 | 新增 SalesOrderStatusHistory |
| `sales_orders` | 1,376 | 合并到 SalesOrder |
| `sample_items` | 2 | 新增 SampleItem |
| `samples` | 2 | 合并到 Sample |
| `shipment_items` | 1 | 新增 ShipmentItem |
| `shipment_orders` | 1 | 新增 ShipmentOrder |
| `shipments` | 1 | 新增 Shipment |
| `supplier_bank_accounts` | 1 | 新增 SupplierBankAccount |
| `supplier_contacts` | 184 | 新增 SupplierContact |
| `supplier_product_prices` | 9 | 新增 SupplierProductPrice |
| `supplier_products` | 8 | 新增 SupplierProduct |
| `suppliers` | 335 | 新增 Supplier |

## `activity_logs`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `bigint` | 保留作源档案引用 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `actor_user_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `entity_type` | `text` | 保留在本机快照供对应规则审计和核对 |
| `entity_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `action` | `activity_action` | 保留在本机快照供对应规则审计和核对 |
| `summary` | `text` | 保留在本机快照供对应规则审计和核对 |
| `metadata` | `jsonb` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `attribution_executions`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留作源档案引用 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `batch_id` | `text` | 保留在本机快照供对应规则审计和核对 |
| `batch_run_id` | `text` | 保留在本机快照供对应规则审计和核对 |
| `module` | `text` | 保留在本机快照供对应规则审计和核对 |
| `entity_type` | `text` | 保留在本机快照供对应规则审计和核对 |
| `entity_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `from_owner_user_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `to_owner_user_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `status` | `text` | 保留在本机快照供对应规则审计和核对 |
| `detail` | `text` | 保留在本机快照供对应规则审计和核对 |
| `executed_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `bom_items`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `product_id` | `uuid` | ProductBundleItem.bundleId 候选，经 D6 核对 BOM |
| `component_product_id` | `uuid` | ProductBundleItem.childProductId 候选，经 D6 核对 BOM |
| `quantity` | `numeric(18,6)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `scrap_rate` | `numeric(6,2)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `notes` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `customer_bank_accounts`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `customer_id` | `uuid` | `CompanyBankAccount.customerId`（拟）；按对应实体映射外键，缺引用列例外 |
| `account_no` | `text` | `CompanyBankAccount.accountNo`（拟） |
| `bank_name` | `text` | `CompanyBankAccount.bankName`（拟） |
| `bank_name_en` | `text` | `CompanyBankAccount.bankNameEn`（拟） |
| `bank_address` | `text` | `CompanyBankAccount.bankAddress`（拟） |
| `bank_phone` | `text` | `CompanyBankAccount.bankPhone`（拟） |
| `swift_code` | `text` | `CompanyBankAccount.swiftCode`（拟） |
| `is_default` | `boolean` | `CompanyBankAccount.isDefault`（拟） |
| `notes` | `text` | `CompanyBankAccount.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `customer_contacts`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `customer_id` | `uuid` | Contact.companyId，经客户来源映射定位 |
| `name` | `text` | Contact.firstName。保留姓名全称，已有可信名姓拆分时沿用 |
| `position` | `text` | Contact.title |
| `department` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `email` | `citext` | `Contact.email`；既有主数据只补经批准的空值 |
| `phone` | `text` | `Contact.phone`；既有主数据只补经批准的空值 |
| `whatsapp` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `is_primary` | `boolean` | Company.primaryContactId，仅补空且有唯一可信主联系人 |
| `notes` | `text` | `Contact.notes`；既有主数据只补经批准的空值 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `salutation` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `gender` | `text` | `Contact.gender`；既有主数据只补经批准的空值 |
| `mobile` | `text` | Contact.phone 候补，保留原手机与座机区分 |
| `skype` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `facebook` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `linkedin` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `instant_messenger` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `contact_address` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `contact_postcode` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `fax` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `legacy_fid` | `integer` | 保留于源档案或来源映射，核对原编号和来源 |

## `customers`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `customer_code` | `text` | 来源映射.originalNumber。仅历史新建可填空 `Company.customerNumber`，检查冲突 |
| `company_name` | `text` | Company.name。历史新建必填，既有客户名称保持现值 |
| `legal_name` | `text` | 源档案.legal_name，参与候选匹配 |
| `country_code` | `character` | `Company.countryCode`；既有主数据只补经批准的空值 |
| `province` | `text` | Company.stateCode 候选。先验证编码字典，原地区名随档案保留 |
| `city` | `text` | `Company.city`；既有主数据只补经批准的空值 |
| `address` | `text` | `Company.address`；既有主数据只补经批准的空值 |
| `website` | `text` | `Company.website`；既有主数据只补经批准的空值 |
| `email` | `citext` | `Company.email`；既有主数据只补经批准的空值 |
| `phone` | `text` | `Company.phone`；既有主数据只补经批准的空值 |
| `whatsapp` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `default_currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `payment_terms` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `payment_net_days` | `integer` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `incoterm` | `incoterm` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `status` | `customer_status` | D1 历史客户进入运营后的状态映射；原值归档 |
| `credit_limit` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `credit_currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `sales_user_id` | `uuid` | D2 映射；历史归属快照，现有 Company.ownerId 不覆盖 |
| `tags` | `_text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `internal_summary` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `approval_status` | `approval_status` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `workflow_step` | `workflow_step` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `notify_party` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `consignee` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `preferred_port_of_discharge` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `preferred_payment_method` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `category_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `grade_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `source_id` | `uuid` | 按字典类型映射 CustomerSource；仅填经确认的空值 |
| `stage_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `recorded_by_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `short_name` | `text` | `Company.shortName`；既有主数据只补经批准的空值 |
| `english_name` | `text` | 源档案.english_name，参与候选匹配 |
| `owner_name` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `established_on` | `date` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `product_scope` | `text` | 客户自定义字段「产品范围」；仅填批准的空字段 |

## `dictionaries`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `kind` | `dictionary_kind` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `name` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `stars` | `smallint` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `sort_order` | `integer` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `is_active` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `notes` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `document_counters`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `counter_key` | `text` | 保留在本机快照供对应规则审计和核对 |
| `last_seq` | `integer` | 保留在本机快照供对应规则审计和核对 |

## `documents`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_id` | `uuid` | 按目标业务来源映射关联，附件权限跟随所附单据；无可靠归属时保留例外 |
| `purchase_order_id` | `uuid` | 按目标业务来源映射关联，附件权限跟随所附单据；无可靠归属时保留例外 |
| `document_type` | `document_type` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `title` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `file_name` | `text` | 原文件名，仅作展示 |
| `storage_path` | `text` | 按附件清单校验并接入目标私有目录 |
| `file_size` | `bigint` | 实际文件字节数、与源登记对账 |
| `mime_type` | `text` | 保留声明类型并校验文件类型 |
| `uploaded_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `sales_order_id` | `uuid` | 按目标业务来源映射关联，附件权限跟随所附单据；无可靠归属时保留例外 |
| `shipment_id` | `uuid` | 按目标业务来源映射关联，附件权限跟随所附单据；无可靠归属时保留例外 |
| `logistics_company_id` | `uuid` | 按目标业务来源映射关联，附件权限跟随所附单据；无可靠归属时保留例外 |
| `payment_request_id` | `uuid` | 按目标业务来源映射关联，附件权限跟随所附单据；无可靠归属时保留例外 |

## `handover_preview_items`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 留在原快照，跳过此字段 |
| `organization_id` | `uuid` | 留在原快照，跳过此字段 |
| `preview_id` | `uuid` | 留在原快照，跳过此字段 |
| `module` | `text` | 留在原快照，跳过此字段 |
| `entity_id` | `uuid` | 留在原快照，跳过此字段 |
| `from_owner_user_id` | `uuid` | 留在原快照，跳过此字段 |
| `to_user_id` | `uuid` | 留在原快照，跳过此字段 |
| `status` | `text` | 留在原快照，跳过此字段 |
| `detail` | `text` | 留在原快照，跳过此字段 |
| `created_by` | `uuid` | 留在原快照，跳过此字段 |
| `created_at` | `timestamp with time zone` | 留在原快照，跳过此字段 |

## `invitation_roles`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `invitation_id` | `uuid` | 留在原快照，跳过此字段 |
| `role_id` | `uuid` | 留在原快照，跳过此字段 |
| `organization_id` | `uuid` | 留在原快照，跳过此字段 |
| `created_at` | `timestamp with time zone` | 留在原快照，跳过此字段 |

## `logistics_bank_accounts`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `logistics_company_id` | `uuid` | `LogisticsBankAccount.logisticsCompanyId`（拟）；按对应实体映射外键，缺引用列例外 |
| `bank_name` | `text` | `LogisticsBankAccount.bankName`（拟） |
| `account_name` | `text` | `LogisticsBankAccount.accountName`（拟） |
| `account_no` | `text` | `LogisticsBankAccount.accountNo`（拟） |
| `swift_code` | `text` | `LogisticsBankAccount.swiftCode`（拟） |
| `branch` | `text` | `LogisticsBankAccount.branch`（拟） |
| `currency` | `character` | `LogisticsBankAccount.currency`（拟） |
| `is_default` | `boolean` | `LogisticsBankAccount.isDefault`（拟） |
| `notes` | `text` | `LogisticsBankAccount.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `logistics_companies`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `company_code` | `text` | `LogisticsCompany.companyCode`（拟） |
| `short_name` | `text` | `LogisticsCompany.shortName`（拟） |
| `company_name` | `text` | `LogisticsCompany.companyName`（拟） |
| `kind` | `logistics_kind` | `LogisticsCompany.kind`（拟）；枚举按业务语义核对，原值另存 |
| `contact_name` | `text` | `LogisticsCompany.contactName`（拟） |
| `phone` | `text` | `LogisticsCompany.phone`（拟） |
| `fax` | `text` | `LogisticsCompany.fax`（拟） |
| `address` | `text` | `LogisticsCompany.address`（拟） |
| `advantages` | `text` | `LogisticsCompany.advantages`（拟） |
| `settlement_currency` | `character` | `LogisticsCompany.settlementCurrency`（拟） |
| `owner_name` | `text` | `LogisticsCompany.ownerName`（拟） |
| `entered_on` | `text` | `LogisticsCompany.enteredOn`（拟） |
| `last_modified_by` | `text` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `last_modified_on` | `text` | `LogisticsCompany.lastModifiedOn`（拟） |
| `legacy_audit_status` | `text` | 保留于源档案或来源映射，核对原编号和来源 |
| `legacy_step` | `text` | 保留于源档案或来源映射，核对原编号和来源 |
| `legacy_grade` | `text` | 保留于源档案或来源映射，核对原编号和来源 |
| `attachment_count` | `integer` | `LogisticsCompany.attachmentCount`（拟） |
| `archived_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `english_name` | `text` | `LogisticsCompany.englishName`（拟） |
| `tax_number` | `text` | `LogisticsCompany.taxNumber`（拟） |
| `country_code` | `character` | `LogisticsCompany.countryCode`（拟） |
| `province` | `text` | `LogisticsCompany.province`（拟） |
| `city` | `text` | `LogisticsCompany.city`（拟） |
| `website` | `text` | `LogisticsCompany.website`（拟） |
| `postcode` | `text` | `LogisticsCompany.postcode`（拟） |
| `category_id` | `uuid` | `LogisticsCompany.categoryId`（拟）；按对应实体映射外键，缺引用列例外 |
| `source_id` | `uuid` | `LogisticsCompany.sourceId`（拟）；按对应实体映射外键，缺引用列例外 |

## `logistics_contacts`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `logistics_company_id` | `uuid` | `LogisticsContact.logisticsCompanyId`（拟）；按对应实体映射外键，缺引用列例外 |
| `name` | `text` | `LogisticsContact.name`（拟） |
| `salutation` | `text` | `LogisticsContact.salutation`（拟） |
| `gender` | `text` | `LogisticsContact.gender`（拟） |
| `position` | `text` | `LogisticsContact.position`（拟） |
| `department` | `text` | `LogisticsContact.department`（拟） |
| `email` | `citext` | `LogisticsContact.email`（拟） |
| `phone` | `text` | `LogisticsContact.phone`（拟） |
| `phone2` | `text` | `LogisticsContact.phone2`（拟） |
| `mobile` | `text` | `LogisticsContact.mobile`（拟） |
| `is_primary` | `boolean` | `LogisticsContact.isPrimary`（拟） |
| `notes` | `text` | `LogisticsContact.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `fax` | `text` | `LogisticsContact.fax`（拟） |
| `legacy_fid` | `integer` | 保留于源档案或来源映射，核对原编号和来源 |

## `member_data_scopes`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留作源档案引用 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `member_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `module` | `scoped_module` | 保留在本机快照供对应规则审计和核对 |
| `view_scope` | `data_scope` | 保留在本机快照供对应规则审计和核对 |
| `maintain_scope` | `data_scope` | 保留在本机快照供对应规则审计和核对 |
| `version` | `integer` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `updated_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `deleted_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `created_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `updated_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |

## `member_roles`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `member_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `role_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `created_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `member_scope_changes`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留作源档案引用 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `batch_run_id` | `text` | 保留在本机快照供对应规则审计和核对 |
| `member_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `module` | `text` | 保留在本机快照供对应规则审计和核对 |
| `from_view` | `text` | 保留在本机快照供对应规则审计和核对 |
| `from_maintain` | `text` | 保留在本机快照供对应规则审计和核对 |
| `to_view` | `text` | 保留在本机快照供对应规则审计和核对 |
| `to_maintain` | `text` | 保留在本机快照供对应规则审计和核对 |
| `status` | `text` | 保留在本机快照供对应规则审计和核对 |
| `detail` | `text` | 保留在本机快照供对应规则审计和核对 |
| `executed_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `negotiation_documents`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sales_order_id` | `uuid` | `NegotiationDocument.salesOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `shipment_id` | `uuid` | `NegotiationDocument.shipmentId`（拟）；按对应实体映射外键，缺引用列例外 |
| `negotiation_number` | `text` | `NegotiationDocument.negotiationNumber`（拟） |
| `currency` | `character` | `NegotiationDocument.currency`（拟） |
| `amount` | `numeric(18,4)` | `NegotiationDocument.amount`（拟）；保留 Decimal 精度、币种和原值 |
| `issued_date` | `date` | `NegotiationDocument.issuedDate`（拟） |
| `bank_name` | `text` | `NegotiationDocument.bankName`（拟） |
| `lc_number` | `text` | `NegotiationDocument.lcNumber`（拟） |
| `status` | `negotiation_status` | `NegotiationDocument.status`（拟）；枚举按业务语义核对，原值另存 |
| `notes` | `text` | `NegotiationDocument.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `notes`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `purchase_order_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `product_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `contact_id` | `uuid` | `Activity.contactId`；按对应实体映射外键，缺引用列例外 |
| `content` | `text` | 历史备注正文，保留时间和原作者 |
| `pinned` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `customer_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `quotation_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `sample_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `sales_order_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |

## `numbering_rules`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留作源档案引用 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `doc_type` | `text` | 保留在本机快照供对应规则审计和核对 |
| `template` | `text` | 保留在本机快照供对应规则审计和核对 |
| `reset_period` | `numbering_reset_period` | 保留在本机快照供对应规则审计和核对 |
| `note` | `text` | 保留在本机快照供对应规则审计和核对 |
| `created_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `updated_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `updated_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `deleted_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `order_milestones`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sales_order_id` | `uuid` | `OrderMilestone.salesOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `purchase_order_id` | `uuid` | `OrderMilestone.purchaseOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `milestone_code` | `text` | `OrderMilestone.milestoneCode`（拟） |
| `name` | `text` | `OrderMilestone.name`（拟） |
| `sort_order` | `integer` | `OrderMilestone.sortOrder`（拟） |
| `planned_date` | `date` | `OrderMilestone.plannedDate`（拟） |
| `actual_date` | `date` | `OrderMilestone.actualDate`（拟） |
| `due_date` | `date` | `OrderMilestone.dueDate`（拟） |
| `owner_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `status` | `milestone_status` | `OrderMilestone.status`（拟）；枚举按业务语义核对，原值另存 |
| `note` | `text` | `OrderMilestone.note`（拟） |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `organization_invitations`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 留在原快照，跳过此字段 |
| `organization_id` | `uuid` | 留在原快照，跳过此字段 |
| `email` | `citext` | 留在原快照，跳过此字段 |
| `roles` | `_member_role` | 留在原快照，跳过此字段 |
| `token` | `text` | 留在原快照，跳过此字段 |
| `invited_by` | `uuid` | 留在原快照，跳过此字段 |
| `expires_at` | `timestamp with time zone` | 留在原快照，跳过此字段 |
| `accepted_at` | `timestamp with time zone` | 留在原快照，跳过此字段 |
| `created_at` | `timestamp with time zone` | 留在原快照，跳过此字段 |

## `organization_members`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留作源档案引用 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `user_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `roles` | `_member_role` | 保留在本机快照供对应规则审计和核对 |
| `status` | `member_status` | 保留在本机快照供对应规则审计和核对 |
| `joined_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `updated_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `deleted_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `staff_code` | `text` | 保留在本机快照供对应规则审计和核对 |

## `organizations`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `name` | `text` | 保留在本机快照供对应规则审计和核对 |
| `slug` | `text` | 保留在本机快照供对应规则审计和核对 |
| `logo_path` | `text` | 保留在本机快照供对应规则审计和核对 |
| `base_currency` | `character` | 保留在本机快照供对应规则审计和核对 |
| `timezone` | `text` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `updated_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `deleted_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `document_name_en` | `text` | 保留在本机快照供对应规则审计和核对 |
| `document_address_en` | `text` | 保留在本机快照供对应规则审计和核对 |
| `document_tel` | `text` | 保留在本机快照供对应规则审计和核对 |
| `document_fax` | `text` | 保留在本机快照供对应规则审计和核对 |
| `document_email` | `text` | 保留在本机快照供对应规则审计和核对 |
| `document_website` | `text` | 保留在本机快照供对应规则审计和核对 |
| `bank_name` | `text` | 保留在本机快照供对应规则审计和核对 |
| `bank_account` | `text` | 保留在本机快照供对应规则审计和核对 |
| `bank_swift` | `text` | 保留在本机快照供对应规则审计和核对 |
| `bank_address` | `text` | 保留在本机快照供对应规则审计和核对 |
| `document_footer` | `text` | 保留在本机快照供对应规则审计和核对 |
| `hidden_nav_items` | `_text` | 保留在本机快照供对应规则审计和核对 |
| `isolation_enabled` | `boolean` | 保留在本机快照供对应规则审计和核对 |

## `payment_records`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `purchase_order_id` | `uuid` | `SupplierPayment.purchaseOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `payment_type` | `payment_type` | `SupplierPayment.paymentType`（拟）；枚举按业务语义核对，原值另存 |
| `amount` | `numeric(18,4)` | `SupplierPayment.amount`（拟）；保留 Decimal 精度、币种和原值 |
| `currency` | `character` | `SupplierPayment.currency`（拟） |
| `exchange_rate` | `numeric(18,8)` | `SupplierPayment.exchangeRate`（拟）；保留 Decimal 精度、币种和原值 |
| `base_amount` | `numeric(18,4)` | `SupplierPayment.baseAmount`（拟）；保留 Decimal 精度、币种和原值 |
| `payment_date` | `date` | `SupplierPayment.paymentDate`（拟） |
| `payment_method` | `text` | `SupplierPayment.paymentMethod`（拟） |
| `reference_number` | `text` | `SupplierPayment.referenceNumber`（拟） |
| `document_id` | `uuid` | `SupplierPayment.documentId`（拟）；按对应实体映射外键，缺引用列例外 |
| `notes` | `text` | `SupplierPayment.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `payment_request_orders`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `payment_request_id` | `uuid` | `PaymentRequestOrder.paymentRequestId`（拟）；按对应实体映射外键，缺引用列例外 |
| `sales_order_id` | `uuid` | 通过来源映射到销售订单，源表无采购单外键 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `payment_requests`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `request_number` | `text` | `PaymentRequest.requestNumber`（拟） |
| `supplier_id` | `uuid` | `PaymentRequest.supplierId`（拟）；按对应实体映射外键，缺引用列例外 |
| `apply_date` | `date` | `PaymentRequest.applyDate`（拟） |
| `due_date` | `date` | `PaymentRequest.dueDate`（拟） |
| `currency` | `character` | `PaymentRequest.currency`（拟） |
| `amount` | `numeric(18,4)` | `PaymentRequest.amount`（拟）；保留 Decimal 精度、币种和原值 |
| `reason` | `text` | `PaymentRequest.reason`（拟） |
| `payee` | `text` | `PaymentRequest.payee`（拟） |
| `department` | `text` | `PaymentRequest.department`（拟） |
| `applicant_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `approver_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `attachment_count` | `integer` | `PaymentRequest.attachmentCount`（拟） |
| `approval_status` | `approval_status` | `PaymentRequest.approvalStatus`（拟）；枚举按业务语义核对，原值另存 |
| `workflow_step` | `workflow_step` | `PaymentRequest.workflowStep`（拟） |
| `notes` | `text` | `PaymentRequest.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `purchaser_name` | `text` | `PaymentRequest.purchaserName`（拟） |
| `contract_reference` | `text` | `PaymentRequest.contractReference`（拟） |
| `owner_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |

## `product_price_tiers`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `product_id` | `uuid` | 映射 ProductCatalogEntry，再定位 ProductPricing |
| `min_qty` | `numeric(18,4)` | ProductPriceTier.minimumQuantity |
| `max_qty` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit_price` | `numeric(18,6)` | ProductPriceTier.amount 候选，按一致单位与币种核对 |
| `sales_currency` | `character` | ProductPricing.currency 候选；不同币种留存原价供复核 |
| `cost_amount` | `numeric(18,6)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `cost_currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `valid_from` | `date` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `valid_to` | `date` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `notes` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `products`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sku` | `text` | ProductCatalogEntry.code / normalizedCode，经 D6 规范化 |
| `product_name` | `text` | ProductCatalogEntry.chineseName。英文标题为空时作为 name 候选 |
| `category` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `specification` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit` | `text` | 保留产品计量单位。参与 D6 型号、规格及 BOM 语义核对 |
| `hs_code` | `text` | ProductCatalogEntry.customs 中的商品编码候选，保存原值 |
| `description` | `text` | `ProductCatalogEntry.description`；既有主数据只补经批准的空值 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `product_name_en` | `text` | ProductCatalogEntry.name |
| `standard_model` | `text` | ProductCatalogEntry.model |
| `specification_en` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `oem_numbers` | `_text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `color` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `brand` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `material` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `purchase_unit` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `sales_unit` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `stock_unit` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `customs_unit` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit_net_weight` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit_gross_weight` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit_volume` | `numeric(18,6)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `units_per_carton` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `carton_length` | `numeric(18,2)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `carton_width` | `numeric(18,2)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `carton_height` | `numeric(18,2)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `packaging_requirements` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `preferred_supplier_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `default_purchase_currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `default_purchase_price` | `numeric(18,6)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `image_paths` | `_text` | 从快照清单到本地产品图片，需要内容校验和访问限制 |
| `attr_export` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_import` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_accessory` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_domestic` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_packaging` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_purchased` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_self_made` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_outsourced` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attr_bonded` | `boolean` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `customs_mnemonic` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `customs_code` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `customs_name_cn` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `customs_name_en` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `vat_rate` | `numeric(6,2)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `production_notes` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `product_class` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `attribute_category` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `owner_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `approval_status` | `approval_status` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `workflow_step` | `workflow_step` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |

## `profiles`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留作源档案引用 |
| `display_name` | `text` | 保留在本机快照供对应规则审计和核对 |
| `avatar_path` | `text` | 保留在本机快照供对应规则审计和核对 |
| `locale` | `text` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `updated_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `purchase_order_items`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `purchase_order_id` | `uuid` | `PurchaseOrderItem.purchaseOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `line_no` | `integer` | `PurchaseOrderItem.lineNo`（拟） |
| `product_id` | `uuid` | `PurchaseOrderItem.productId`（拟）；按对应实体映射外键，缺引用列例外 |
| `supplier_product_id` | `uuid` | `PurchaseOrderItem.supplierProductId`（拟）；按对应实体映射外键，缺引用列例外 |
| `product_name` | `text` | `PurchaseOrderItem.productName`（拟） |
| `specification` | `text` | `PurchaseOrderItem.specification`（拟） |
| `supplier_sku` | `text` | `PurchaseOrderItem.supplierSku`（拟） |
| `hs_code` | `text` | `PurchaseOrderItem.hsCode`（拟） |
| `unit` | `text` | `PurchaseOrderItem.unit`（拟） |
| `quantity` | `numeric(18,4)` | `PurchaseOrderItem.quantity`（拟）；保留 Decimal 精度、币种和原值 |
| `unit_price` | `numeric(18,6)` | `PurchaseOrderItem.unitPrice`（拟）；保留 Decimal 精度、币种和原值 |
| `amount` | `numeric(18,4)` | `PurchaseOrderItem.amount`（拟）；保留 Decimal 精度、币种和原值 |
| `notes` | `text` | `PurchaseOrderItem.notes`（拟） |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `purchase_order_status_history`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `bigint` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `purchase_order_id` | `uuid` | `PurchaseOrderStatusHistory.purchaseOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `from_status` | `po_status` | `PurchaseOrderStatusHistory.fromStatus`（拟）；枚举按业务语义核对，原值另存 |
| `to_status` | `po_status` | `PurchaseOrderStatusHistory.toStatus`（拟）；枚举按业务语义核对，原值另存 |
| `changed_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `changed_at` | `timestamp with time zone` | `PurchaseOrderStatusHistory.changedAt`（拟） |
| `note` | `text` | `PurchaseOrderStatusHistory.note`（拟） |

## `purchase_orders`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_id` | `uuid` | `PurchaseOrder.supplierId`（拟）；按对应实体映射外键，缺引用列例外 |
| `po_number` | `text` | `PurchaseOrder.poNumber`（拟） |
| `supplier_order_number` | `text` | `PurchaseOrder.supplierOrderNumber`（拟） |
| `order_date` | `date` | `PurchaseOrder.orderDate`（拟） |
| `expected_delivery_date` | `date` | `PurchaseOrder.expectedDeliveryDate`（拟） |
| `actual_delivery_date` | `date` | `PurchaseOrder.actualDeliveryDate`（拟） |
| `etd` | `date` | `PurchaseOrder.etd`（拟） |
| `eta` | `date` | `PurchaseOrder.eta`（拟） |
| `tracking_no` | `text` | `PurchaseOrder.trackingNo`（拟） |
| `carrier` | `text` | `PurchaseOrder.carrier`（拟） |
| `currency` | `character` | `PurchaseOrder.currency`（拟） |
| `exchange_rate` | `numeric(18,8)` | `PurchaseOrder.exchangeRate`（拟）；保留 Decimal 精度、币种和原值 |
| `subtotal` | `numeric(18,4)` | `PurchaseOrder.subtotal`（拟）；保留 Decimal 精度、币种和原值 |
| `shipping_cost` | `numeric(18,4)` | `PurchaseOrder.shippingCost`（拟）；保留 Decimal 精度、币种和原值 |
| `tax_rate` | `numeric(9,4)` | `PurchaseOrder.taxRate`（拟）；保留 Decimal 精度、币种和原值 |
| `tax_amount` | `numeric(18,4)` | `PurchaseOrder.taxAmount`（拟）；保留 Decimal 精度、币种和原值 |
| `total_amount` | `numeric(18,4)` | `PurchaseOrder.totalAmount`（拟）；保留 Decimal 精度、币种和原值 |
| `base_currency` | `character` | `PurchaseOrder.baseCurrency`（拟） |
| `base_total_amount` | `numeric(18,4)` | `PurchaseOrder.baseTotalAmount`（拟）；保留 Decimal 精度、币种和原值 |
| `payment_terms` | `text` | `PurchaseOrder.paymentTerms`（拟） |
| `payment_net_days` | `integer` | `PurchaseOrder.paymentNetDays`（拟） |
| `incoterm` | `incoterm` | `PurchaseOrder.incoterm`（拟） |
| `order_status` | `po_status` | `PurchaseOrder.orderStatus`（拟）；枚举按业务语义核对，原值另存 |
| `sales_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `merchandiser_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `notes` | `text` | `PurchaseOrder.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `approval_status` | `approval_status` | `PurchaseOrder.approvalStatus`（拟）；枚举按业务语义核对，原值另存 |
| `workflow_step` | `workflow_step` | `PurchaseOrder.workflowStep`（拟） |

## `quotation_items`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `quotation_id` | `uuid` | `QuotationItem.quotationId`；按对应实体映射外键，缺引用列例外 |
| `line_no` | `integer` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `product_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `price_tier_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `product_name` | `text` | `QuotationItem.productName` |
| `specification` | `text` | `QuotationItem.specification` |
| `unit` | `text` | `QuotationItem.unit` |
| `hs_code` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `quantity` | `numeric(18,4)` | `QuotationItem.quantity`；保留 Decimal 精度、币种和原值 |
| `unit_price` | `numeric(18,6)` | `QuotationItem.unitPrice`；保留 Decimal 精度、币种和原值 |
| `amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `cost_amount` | `numeric(18,6)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `cost_currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `notes` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `quotation_status_history`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `bigint` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `quotation_id` | `uuid` | `QuotationStatusHistory.quotationId`（拟）；按对应实体映射外键，缺引用列例外 |
| `from_status` | `quotation_status` | `QuotationStatusHistory.fromStatus`（拟）；枚举按业务语义核对，原值另存 |
| `to_status` | `quotation_status` | `QuotationStatusHistory.toStatus`（拟）；枚举按业务语义核对，原值另存 |
| `changed_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `changed_at` | `timestamp with time zone` | `QuotationStatusHistory.changedAt`（拟） |
| `note` | `text` | `QuotationStatusHistory.note`（拟） |

## `quotations`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `customer_id` | `uuid` | 按客户来源映射定位；需要商机时按 M3 确认归档方式 |
| `quotation_number` | `text` | 原报价号快照，经 D7 处理撞号 |
| `customer_reference` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `quotation_date` | `date` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `valid_until` | `date` | `Quotation.validUntil` |
| `currency` | `character` | `Quotation.currency` |
| `exchange_rate` | `numeric(18,8)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `subtotal` | `numeric(18,4)` | `Quotation.subtotal`；保留 Decimal 精度、币种和原值 |
| `discount_rate` | `numeric(9,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `discount_amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `tax_rate` | `numeric(9,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `tax_amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `total_amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `base_currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `base_total_amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `incoterm` | `incoterm` | `Quotation.incoterm` |
| `payment_terms` | `text` | `Quotation.paymentTerms` |
| `payment_net_days` | `integer` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `delivery_terms` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `packaging_requirements` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `notes` | `text` | `Quotation.notes` |
| `status` | `quotation_status` | `Quotation.status`；枚举按业务语义核对，原值另存 |
| `sales_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `approval_status` | `approval_status` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `workflow_step` | `workflow_step` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |

## `receipt_allocations`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `receipt_id` | `uuid` | `ReceiptAllocation.receiptId`（拟）；按对应实体映射外键，缺引用列例外 |
| `sales_order_id` | `uuid` | 订单核销路径，经源订单映射 |
| `negotiation_document_id` | `uuid` | 议付单核销路径，经源议付单映射 |
| `amount` | `numeric(18,4)` | `ReceiptAllocation.amount`（拟）；保留 Decimal 精度、币种和原值 |
| `notes` | `text` | `ReceiptAllocation.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `receipt_plans`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sales_order_id` | `uuid` | OrderPaymentPlan.orderId / Payment.orderId，经源订单映射 |
| `installment_no` | `integer` | OrderPaymentPlan.installments 的期次与顺序候选 |
| `planned_date` | `date` | Payment.expectedAt，保留原日期语义和时区 |
| `currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `amount` | `numeric(18,4)` | Payment.amount 及历史金额快照，传递为字符串 |
| `description` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `status` | `receipt_plan_status` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `receipts`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `receipt_number` | `text` | `Receipt.receiptNumber`（拟） |
| `customer_id` | `uuid` | `Receipt.customerId`（拟）；按对应实体映射外键，缺引用列例外 |
| `receipt_date` | `date` | `Receipt.receiptDate`（拟） |
| `currency` | `character` | 记账币种；每个核销明细与被核销订单币种一致 |
| `amount` | `numeric(18,4)` | `Receipt.amount`（拟）；保留 Decimal 精度、币种和原值 |
| `original_currency` | `character` | 原始实收币种 |
| `original_amount` | `numeric(18,4)` | 原始实收金额 |
| `original_exchange_rate` | `numeric(18,8)` | 原始实收汇率，保存方向和单位；登记时锁定 |
| `base_currency` | `character` | `Receipt.baseCurrency`（拟） |
| `base_amount` | `numeric(18,4)` | 源本币金额，用于对账 |
| `method` | `text` | `Receipt.method`（拟） |
| `bank_reference` | `text` | `Receipt.bankReference`（拟） |
| `bank_account_id` | `uuid` | `Receipt.bankAccountId`（拟）；按对应实体映射外键，缺引用列例外 |
| `notes` | `text` | `Receipt.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `role_capabilities`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `role_id` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `capability` | `text` | 保留在本机快照供对应规则审计和核对 |
| `created_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `roles`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留作源档案引用 |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `name` | `text` | 保留在本机快照供对应规则审计和核对 |
| `description` | `text` | 保留在本机快照供对应规则审计和核对 |
| `system_key` | `member_role` | 保留在本机快照供对应规则审计和核对 |
| `version` | `integer` | 保留在本机快照供对应规则审计和核对 |
| `created_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `updated_by` | `uuid` | 保留在本机快照供对应规则审计和核对 |
| `created_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `updated_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |
| `deleted_at` | `timestamp with time zone` | 保留在本机快照供对应规则审计和核对 |

## `sales_order_approval_events`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `bigint` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sales_order_id` | `uuid` | `历史审批事件.salesOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `round` | `integer` | `历史审批事件.round`（拟） |
| `event` | `sales_order_approval_event` | `历史审批事件.event`（拟） |
| `actor_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `target_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `comment` | `text` | `历史审批事件.comment`（拟） |
| `override_reason` | `text` | `历史审批事件.overrideReason`（拟） |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |

## `sales_order_items`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sales_order_id` | `uuid` | SalesOrderItem.orderId，经源订单映射 |
| `line_no` | `integer` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `product_id` | `uuid` | M3 的 SalesOrderItem.productId，经 D6 映射，可空 |
| `price_tier_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `product_name` | `text` | SalesOrderItem 的产品名称快照，保留原产品标题 |
| `specification` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `unit` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `hs_code` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `quantity` | `numeric(18,4)` | `SalesOrderItem.quantity`；保留 Decimal 精度、币种和原值 |
| `unit_price` | `numeric(18,6)` | `SalesOrderItem.unitPrice`；保留 Decimal 精度、币种和原值 |
| `amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `cost_amount` | `numeric(18,6)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `cost_currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `units_per_carton` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `volume_per_carton` | `numeric(18,6)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `gross_weight_per_carton` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `net_weight_per_carton` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `notes` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `sales_order_status_history`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `bigint` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sales_order_id` | `uuid` | `SalesOrderStatusHistory.salesOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `from_status` | `sales_order_status` | `SalesOrderStatusHistory.fromStatus`（拟）；枚举按业务语义核对，原值另存 |
| `to_status` | `sales_order_status` | `SalesOrderStatusHistory.toStatus`（拟）；枚举按业务语义核对，原值另存 |
| `changed_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `changed_at` | `timestamp with time zone` | `SalesOrderStatusHistory.changedAt`（拟） |
| `note` | `text` | `SalesOrderStatusHistory.note`（拟） |

## `sales_orders`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `customer_id` | `uuid` | SalesOrder.companyId，经客户来源映射定位，dealId 可空 |
| `sales_order_number` | `text` | 源单号保留在来源记录；按 D7 分配唯一内部 SalesOrder.orderNumber |
| `customer_reference` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `order_date` | `date` | `SalesOrder.orderDate` |
| `expected_delivery_date` | `date` | SalesOrder.deliveryDate 候选，按 D9 核对语义 |
| `actual_delivery_date` | `date` | 历史实际交货日；禁止覆盖预计交货日 |
| `factory_completion_date` | `date` | 结构化预计完工日期候选，按 D9 核对 |
| `currency` | `character` | `SalesOrder.currency` |
| `exchange_rate` | `numeric(18,8)` | 保留源汇率与本币；目标 SalesOrder.exchangeRate 使用每 100 单位订单币折人民币 |
| `subtotal` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `discount_rate` | `numeric(9,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `discount_amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `tax_rate` | `numeric(9,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `tax_amount` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `total_amount` | `numeric(18,4)` | SalesOrder.totalAmount 与原精度并存；超过目标精度或触发金额不等时单列对账 |
| `base_currency` | `character` | 源本币快照币种 |
| `base_total_amount` | `numeric(18,4)` | 源本币总额快照 |
| `payment_terms` | `text` | `SalesOrder.paymentTerms` |
| `payment_net_days` | `integer` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `incoterm` | `incoterm` | `SalesOrder.incoterm` |
| `packaging_requirements` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `delivery_terms` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `receipt_type` | `receipt_type` | D5 收款类型，约束订单或议付单核销 |
| `status` | `sales_order_status` | 原状态归档并映射历史展示，不推进当前订单状态机 |
| `sales_user_id` | `uuid` | 历史负责人，经 D2 对照并保留原人 |
| `merchandiser_user_id` | `uuid` | 历史跟单人，经 D2 对照并保留原人 |
| `notes` | `text` | `SalesOrder.notes` |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `commission` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `port_of_loading` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `port_of_discharge` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `alibaba_order_no` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `approval_status` | `approval_status` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `workflow_step` | `workflow_step` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `total_quantity` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |

## `sample_items`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `sample_id` | `uuid` | `SampleItem.sampleId`（拟）；按对应实体映射外键，缺引用列例外 |
| `line_no` | `integer` | `SampleItem.lineNo`（拟） |
| `product_id` | `uuid` | `SampleItem.productId`（拟）；按对应实体映射外键，缺引用列例外 |
| `product_name` | `text` | `SampleItem.productName`（拟） |
| `specification` | `text` | `SampleItem.specification`（拟） |
| `unit` | `text` | `SampleItem.unit`（拟） |
| `quantity` | `numeric(18,4)` | `SampleItem.quantity`（拟）；保留 Decimal 精度、币种和原值 |
| `unit_price` | `numeric(18,6)` | `SampleItem.unitPrice`（拟）；保留 Decimal 精度、币种和原值 |
| `notes` | `text` | `SampleItem.notes`（拟） |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `samples`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `customer_id` | `uuid` | 按客户来源映射定位；归档路径要解决目前 Sample.dealId 必填 |
| `sample_number` | `text` | 来源记录.originalNumber |
| `sample_date` | `date` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `quotation_id` | `uuid` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `carrier` | `text` | Sample.courier，沿用物流名称 |
| `tracking_no` | `text` | `Sample.trackingNo` |
| `freight_payer` | `sample_freight_payer` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `sample_cost` | `numeric(18,4)` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `currency` | `character` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `status` | `sample_status` | `Sample.status`；枚举按业务语义核对，原值另存 |
| `customer_feedback` | `text` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `feedback_date` | `date` | 原字段随历史档案保存，等业务确认后决定是否落入当前表字段 |
| `sales_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `notes` | `text` | `Sample.notes` |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `shipment_items`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `shipment_id` | `uuid` | `ShipmentItem.shipmentId`（拟）；按对应实体映射外键，缺引用列例外 |
| `sales_order_item_id` | `uuid` | `ShipmentItem.salesOrderItemId`（拟）；按对应实体映射外键，缺引用列例外 |
| `line_no` | `integer` | `ShipmentItem.lineNo`（拟） |
| `product_name` | `text` | `ShipmentItem.productName`（拟） |
| `specification` | `text` | `ShipmentItem.specification`（拟） |
| `unit` | `text` | `ShipmentItem.unit`（拟） |
| `hs_code` | `text` | `ShipmentItem.hsCode`（拟） |
| `quantity` | `numeric(18,4)` | `ShipmentItem.quantity`（拟）；保留 Decimal 精度、币种和原值 |
| `carton_count` | `integer` | `ShipmentItem.cartonCount`（拟） |
| `units_per_carton` | `numeric(18,4)` | `ShipmentItem.unitsPerCarton`（拟）；保留 Decimal 精度、币种和原值 |
| `volume` | `numeric(18,6)` | `ShipmentItem.volume`（拟）；保留 Decimal 精度、币种和原值 |
| `gross_weight` | `numeric(18,4)` | `ShipmentItem.grossWeight`（拟）；保留 Decimal 精度、币种和原值 |
| `net_weight` | `numeric(18,4)` | `ShipmentItem.netWeight`（拟）；保留 Decimal 精度、币种和原值 |
| `notes` | `text` | `ShipmentItem.notes`（拟） |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `shipment_orders`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `shipment_id` | `uuid` | `ShipmentOrder.shipmentId`（拟）；按对应实体映射外键，缺引用列例外 |
| `sales_order_id` | `uuid` | `ShipmentOrder.salesOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `linked_at` | `timestamp with time zone` | `ShipmentOrder.linkedAt`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |

## `shipments`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `shipment_number` | `text` | `Shipment.shipmentNumber`（拟） |
| `shipment_date` | `date` | `Shipment.shipmentDate`（拟） |
| `shipment_type` | `shipment_type` | `Shipment.shipmentType`（拟）；枚举按业务语义核对，原值另存 |
| `status` | `shipment_status` | `Shipment.status`（拟）；枚举按业务语义核对，原值另存 |
| `booking_no` | `text` | `Shipment.bookingNo`（拟） |
| `vessel` | `text` | `Shipment.vessel`（拟） |
| `voyage` | `text` | `Shipment.voyage`（拟） |
| `container_no` | `text` | `Shipment.containerNo`（拟） |
| `port_of_loading` | `text` | `Shipment.portOfLoading`（拟） |
| `port_of_discharge` | `text` | `Shipment.portOfDischarge`（拟） |
| `etd` | `date` | `Shipment.etd`（拟） |
| `eta` | `date` | `Shipment.eta`（拟） |
| `carrier` | `text` | `Shipment.carrier`（拟） |
| `bill_of_lading_no` | `text` | `Shipment.billOfLadingNo`（拟） |
| `customs_declaration_no` | `text` | `Shipment.customsDeclarationNo`（拟） |
| `notes` | `text` | `Shipment.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `supplier_bank_accounts`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_id` | `uuid` | `SupplierBankAccount.supplierId`（拟）；按对应实体映射外键，缺引用列例外 |
| `account_no` | `text` | `SupplierBankAccount.accountNo`（拟） |
| `bank_name` | `text` | `SupplierBankAccount.bankName`（拟） |
| `bank_name_en` | `text` | `SupplierBankAccount.bankNameEn`（拟） |
| `bank_address` | `text` | `SupplierBankAccount.bankAddress`（拟） |
| `bank_phone` | `text` | `SupplierBankAccount.bankPhone`（拟） |
| `swift_code` | `text` | `SupplierBankAccount.swiftCode`（拟） |
| `is_default` | `boolean` | `SupplierBankAccount.isDefault`（拟） |
| `notes` | `text` | `SupplierBankAccount.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `supplier_contacts`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_id` | `uuid` | `SupplierContact.supplierId`（拟）；按对应实体映射外键，缺引用列例外 |
| `name` | `text` | `SupplierContact.name`（拟） |
| `position` | `text` | `SupplierContact.position`（拟） |
| `department` | `text` | `SupplierContact.department`（拟） |
| `email` | `citext` | `SupplierContact.email`（拟） |
| `phone` | `text` | `SupplierContact.phone`（拟） |
| `whatsapp` | `text` | `SupplierContact.whatsapp`（拟） |
| `is_primary` | `boolean` | `SupplierContact.isPrimary`（拟） |
| `notes` | `text` | `SupplierContact.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `gender` | `text` | `SupplierContact.gender`（拟） |
| `mobile` | `text` | `SupplierContact.mobile`（拟） |
| `qq` | `text` | `SupplierContact.qq`（拟） |
| `fax` | `text` | `SupplierContact.fax`（拟） |
| `legacy_fid` | `integer` | 保留于源档案或来源映射，核对原编号和来源 |

## `supplier_product_prices`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_product_id` | `uuid` | `SupplierProductPrice.supplierProductId`（拟）；按对应实体映射外键，缺引用列例外 |
| `currency` | `character` | `SupplierProductPrice.currency`（拟） |
| `unit_price` | `numeric(18,6)` | `SupplierProductPrice.unitPrice`（拟）；保留 Decimal 精度、币种和原值 |
| `price_unit` | `text` | `SupplierProductPrice.priceUnit`（拟） |
| `moq` | `numeric(18,4)` | `SupplierProductPrice.moq`（拟）；保留 Decimal 精度、币种和原值 |
| `incoterm` | `incoterm` | `SupplierProductPrice.incoterm`（拟） |
| `quote_date` | `date` | `SupplierProductPrice.quoteDate`（拟） |
| `valid_until` | `date` | `SupplierProductPrice.validUntil`（拟） |
| `source_document_id` | `uuid` | `SupplierProductPrice.sourceDocumentId`（拟）；按对应实体映射外键，缺引用列例外 |
| `purchase_order_id` | `uuid` | `SupplierProductPrice.purchaseOrderId`（拟）；按对应实体映射外键，缺引用列例外 |
| `notes` | `text` | `SupplierProductPrice.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `supplier_products`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_id` | `uuid` | `SupplierProduct.supplierId`（拟）；按对应实体映射外键，缺引用列例外 |
| `product_id` | `uuid` | `SupplierProduct.productId`（拟）；按对应实体映射外键，缺引用列例外 |
| `supplier_product_name` | `text` | `SupplierProduct.supplierProductName`（拟） |
| `supplier_sku` | `text` | `SupplierProduct.supplierSku`（拟） |
| `moq` | `numeric(18,4)` | `SupplierProduct.moq`（拟）；保留 Decimal 精度、币种和原值 |
| `moq_unit` | `text` | `SupplierProduct.moqUnit`（拟） |
| `lead_time_days` | `integer` | `SupplierProduct.leadTimeDays`（拟） |
| `status` | `supplier_product_status` | `SupplierProduct.status`（拟）；枚举按业务语义核对，原值另存 |
| `notes` | `text` | `SupplierProduct.notes`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |

## `suppliers`

| 源字段 | PostgreSQL 类型 | 处理 |
| --- | --- | --- |
| `id` | `uuid` | 保留为源主键；用来源映射定位目标 ID |
| `organization_id` | `uuid` | 校验源 Pangoo 归属，沿用 AIcrm 现有作用域字段及当前工作区 ID |
| `supplier_code` | `text` | `Supplier.supplierCode`（拟） |
| `company_name` | `text` | `Supplier.companyName`（拟） |
| `legal_name` | `text` | `Supplier.legalName`（拟） |
| `country_code` | `character` | `Supplier.countryCode`（拟） |
| `province` | `text` | `Supplier.province`（拟） |
| `city` | `text` | `Supplier.city`（拟） |
| `address` | `text` | `Supplier.address`（拟） |
| `website` | `text` | `Supplier.website`（拟） |
| `email` | `citext` | `Supplier.email`（拟） |
| `phone` | `text` | `Supplier.phone`（拟） |
| `whatsapp` | `text` | `Supplier.whatsapp`（拟） |
| `default_currency` | `character` | `Supplier.defaultCurrency`（拟） |
| `payment_terms` | `text` | `Supplier.paymentTerms`（拟） |
| `payment_net_days` | `integer` | `Supplier.paymentNetDays`（拟） |
| `incoterm` | `incoterm` | `Supplier.incoterm`（拟） |
| `status` | `supplier_status` | `Supplier.status`（拟）；枚举按业务语义核对，原值另存 |
| `rating` | `smallint` | `Supplier.rating`（拟） |
| `sales_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `tags` | `_text` | `Supplier.tags`（拟） |
| `internal_summary` | `text` | `Supplier.internalSummary`（拟） |
| `created_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `updated_by` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `created_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `updated_at` | `timestamp with time zone` | 保留源记录时间；现有 CRM 记录更新时间按当前写入策略维护 |
| `deleted_at` | `timestamp with time zone` | 保留源删除／归档状态用于纳入判断，逻辑删除行先列例外 |
| `credit_limit` | `numeric(18,4)` | `Supplier.creditLimit`（拟）；保留 Decimal 精度、币种和原值 |
| `credit_currency` | `character` | `Supplier.creditCurrency`（拟） |
| `category_id` | `uuid` | `Supplier.categoryId`（拟）；按对应实体映射外键，缺引用列例外 |
| `grade_id` | `uuid` | `Supplier.gradeId`（拟）；按对应实体映射外键，缺引用列例外 |
| `source_id` | `uuid` | `Supplier.sourceId`（拟）；按对应实体映射外键，缺引用列例外 |
| `stage_id` | `uuid` | `Supplier.stageId`（拟）；按对应实体映射外键，缺引用列例外 |
| `recorded_by_user_id` | `uuid` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `approval_status` | `approval_status` | `Supplier.approvalStatus`（拟）；枚举按业务语义核对，原值另存 |
| `workflow_step` | `workflow_step` | `Supplier.workflowStep`（拟） |
| `advantages` | `text` | `Supplier.advantages`（拟） |
| `product_scope` | `text` | `Supplier.productScope`（拟） |
| `market_scope` | `text` | `Supplier.marketScope`（拟） |
| `established_on` | `date` | `Supplier.establishedOn`（拟） |
| `owner_name` | `text` | `Supplier.ownerName`（拟） |
| `entered_on` | `text` | `Supplier.enteredOn`（拟） |
| `last_modified_by` | `text` | 经 D2 验证人员映射，保留原人员值，未映射引用可空 |
| `last_modified_on` | `text` | `Supplier.lastModifiedOn`（拟） |
| `legacy_audit_status` | `text` | 保留于源档案或来源映射，核对原编号和来源 |
| `legacy_step` | `text` | 保留于源档案或来源映射，核对原编号和来源 |
| `short_name` | `text` | `Supplier.shortName`（拟） |
