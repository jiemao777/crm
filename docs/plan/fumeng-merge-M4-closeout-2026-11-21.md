# 孚盟 M4 · Pangoo 3312 验收

2026-11-21，M4 在 3312 隔离环境完成 9 项验收。App 构建为 `.next-fumeng-merge-m4-20261121-r1`（`wPpfxA7UQlRPbQ3T3cVLL`），API 使用 3313，数据库为 55442 的 Pangoo 隔离副本。3310 和 3311 在隔离验收期间继续运行 M3。随后经用户确认，3310 复用此构建完成正式部署。正式审批人由用户指定。 [验收结果](../../.scratch/fumeng-merge/M4/acceptance.json) · [运行与隔离回执](../../.scratch/fumeng-merge/M4/final-isolation.json) · [3310 上线验收](fumeng-merge-M4-3310-closeout-2026-11-22.md)

## 出运与物流

出运入口按明细列出已明确审批通过、仍有待出运数量的现行销售订单。历史、草稿、待审、驳回、取消以及缺少明确审批结果的旧订单均被拦截。接口在保存、确认和实际出运时再次核对条件。实际验证了一张草稿提交审核、待审期间被拦截、独立审批通过后出现在待出运列表的全过程。 [新建出运截图](../../.scratch/fumeng-merge/M4/shipment-create.png)

待出运数量按销售明细订单数量扣除未取消的出运占用。草稿占用，取消释放。两笔并发各抢占 7 件而余量只有 10 件时，只有一笔成功。出运按月使用 `SHIP-YYYYMM-NNNN` 独立发号。草稿、确认、已出运、已到达及操作记录均经实测，陈旧版本提交被拒绝。物流公司可新建、编辑和停用。 [出运详情截图](../../.scratch/fumeng-merge/M4/shipment-detail.png)

## CI、PL 与销售合同

商业发票、装箱单与销售合同复用既有模板版本、快照与生成归档机制。三类各有一份可用的版本 1 模板和独立月度号段。PI 沿用原有流程和编号。既有编号单据保留模板版本、业务快照及下载权限，同一请求重试返回同一归档。

验收实测三类 XLSX 的内容、归档链接和授权下载。附出运的 CI 和 PL 使用本次实际出运的 4 件，并带出相应装箱数据。CI 的 PDF 转换、归档和下载也已通过。旧快照、未获批订单和越权下载均被拦截。 [单证模板界面](../../.scratch/fumeng-merge/M4/shipment-document-dialog.png) · [单证定向测试](../../.scratch/fumeng-merge/M4/document-tests.log)

## 隔离库历史导入

源数据来自 M0 留存的本机只读快照，备份 SHA-256 为 `6317729de333f24a2f2b15d44df2114f23f7ff622561c536b7506252f743e52d`。附件采用原始活动记录与本地文件的 SHA-256 及字节数核验，沿用私有文件存储与受控下载。

| 项目 | 导入 | 差异 |
| --- | ---: | --- |
| 物流公司 | 198 家 | 16 家只有编号证据 |
| 物流联系人 | 94 位 | 4 位的物流公司待复核 |
| 物流银行账户 | 0 | 快照中无记录 |
| 销售合同附件 | 60 份 | 204 份的父合同或附件来源仍待核实 |
| 物流附件 | 16 份 | 已通过附件和父级关联核验 |
| 历史出运 | 0 | 1 张出运及其 1 项合同关联、1 条明细保留在差异清单。出运日志缺少来源证据，父合同也未进入 M3 归档 |

隔离库预演与实际写入的范围一致。复跑零新增、零更新，76 份文件重新通过摘要校验。原有 7,843 个现行客户、8,584 位联系人、839 张现行订单和 489 张归档合同对账一致，现行及历史订单摘要不变。两类历史附件均通过浏览或下载权限验证。 [预演](../../.scratch/fumeng-merge/M4/import-dry.json) · [逐项差异](../../.scratch/fumeng-merge/M4/import-apply.json) · [复跑](../../.scratch/fumeng-merge/M4/import-replay.json) · [原业务对账](../../.scratch/fumeng-merge/M4/baseline-after.json) · [物流历史附件截图](../../.scratch/fumeng-merge/M4/logistics-archive.png)

## 迁移与测试

三项新增迁移在专用空库随全量 222 项迁移完整复演，随后在 3312 隔离库执行，待执行项为零。首次干净库演练发现迁移使用了空库未安装的 `citext` 类型，改用与物流模型一致的文本字段后重演通过。演练库已清理。 [干净库演练](../../.scratch/fumeng-merge/M4/rehearsal-result.json) · [隔离库迁移状态](../../.scratch/fumeng-merge/M4/status.log)

App、API 和数据库包类型检查通过。App 单测 564 项通过，API 单测 584 项通过，已有的邮件草稿收件人数边界测试仍有 1 项失败。验收账号、订单、出运、编号预留和生成文件均已清理。正式端口进程及根 `.env` 摘要和 M3 上线记录一致。 [App 单测](../../.scratch/fumeng-merge/M4/app-unit.log) · [API 单测](../../.scratch/fumeng-merge/M4/api-unit.log) · [清理核对](../../.scratch/fumeng-merge/M4/final-data.json)
