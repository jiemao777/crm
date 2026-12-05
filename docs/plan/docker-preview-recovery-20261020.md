# Docker 与 r53 主预览恢复

日期：2026-10-20（America/Los_Angeles）。未提交 commit。

Docker 日志记录：本地 dockerInference socket 无法访问导致启动失败；20:51 左右 GUI 的 Reset to factory defaults 动作执行，随后原数据盘不再存在并重新创建。此次排查开始时 Docker 引擎已恢复，容器和卷为空；本次未执行出厂重置。

从 `.scratch/customer-sidebar-r51/main-before.dump` 恢复主预览数据库。备份时间为 2026-10-19 18:18，原备份保留。新卷 `aicrm-preview-recovery-20261020`，容器 `aicrm-restored-postgres`，仅绑定 `127.0.0.1:55440`，使用 PostgreSQL 17 镜像，restart policy 为 unless-stopped。

恢复后公司 27、联系人 25、邮件 1063、邮箱 1 的数量及逐行摘要均匹配验收基线。备份包含 173 条迁移，补执行已有迁移 `20261020010000_customer_monitor_proposals` 后为 174 条。没有新增迁移或修改产品代码。未证明备份之后所有偏好、会话和其它表的变化均已恢复；业务核心摘要一致不代表整库与丢失前逐字一致。

启动 `.next-customer-columns-r53-batch15-r2`，BUILD_ID `nlzAx_ytBObUwfJb6zxno`。主预览 `http://127.0.0.1:3200/ingcho/companies`，API 3001。API database=up，前端 HTTP 200，连续三轮检查通过。四项邮件/后台开关 false，根 .env SHA256 保持 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`，HEAD `502d5c9`。

仅恢复主预览；其它丢失的 Docker 容器与卷不在此次恢复范围，QA 原生 PostgreSQL 未启动。浏览器工具拒绝获取当前预览标签的访问权限，因此未执行浏览器自动刷新或页面视觉验收；用户可直接刷新现有预览标签。

证据：`.scratch/docker-preview-recovery/restore-result.json`（迁移前，明确记有 173/174 差异）、`migrate.log`、`final-health.json`。恢复脚本禁止覆盖已有同名容器或卷，不应直接重跑。
