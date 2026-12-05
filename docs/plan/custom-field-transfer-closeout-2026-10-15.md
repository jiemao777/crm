> 最新运行状态：[Ubuntu 两套正式发布交接](ubuntu-dual-verified-release-2026-10-15.md)。已验收改动现已发布 ingcho 与 pangoo；ingcho 四项开启，pangoo 与 Windows 四项关闭。原站数据未导入，以下“暂不发布/仅本机”等描述属于历史阶段。

> 最新收口：[总矩阵与当前版本恢复演练](acceptance-and-restore-closeout-2026-10-15.md)。40 项历史矩阵已归位，当前版本独立恢复、构建、数据库还原、页面与服务重启验证完成；Ubuntu 未发布，本机四项关闭。下方按各历史阶段读取。

# 自定义字段与五页对账交接（2026-10-15）

本轮目标已完成：文档纠偏 → 客户自定义字段导出 S3b → 导入映射 S4 → 五页中文重拍和已有材料对账 → 测试、本机预览与清理。没有发布或操作 Ubuntu，没有使用 Git，没有访问原站。

## 当前运行与边界

- Windows 预览：[客户列表](http://127.0.0.1:3200/okki-test/companies)。API 3001、App 3200、Agent 2012，均为本机隔离栈。
- 当前构建：`.next-fields-transfer-r2-20261015`，BUILD_ID `xCHN2NNDDFd6ge4l0bu0J`。两份本机 runtime profile 已一致。
- 四项有效开关均为 false：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。2012 服务健康不表示后台任务已开启。
- 根 `.env` 未修改，SHA256 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。未新增环境变量或数据库迁移。
- 本机原有 55440 预览数据保留；导入与邮件样本均在新建的 55441 拥有库内验证。没有把合成客户或原站数据导入当前预览或 Ubuntu。
- Ubuntu ingcho 日常环境与 pangoo 导入环境沿用此前各自配置；本轮没有远程发布、重启或开关调整。

## 实际交付

客户导出选项可选可见自定义字段，即时 CSV 与后台筛选/所选任务均使用同一导出实现。输出按定义 id 取值，以字段原名作为列名；保留引号、逗号、换行和公式防护。隐藏、删除或已变更字段不能借旧任务下载。后台任务保存字段版本快照，渲染、完成和下载均复核，原有公司/联系人权限不放宽。

客户导入检查结果返回可映射的字段，界面显示类型对应字段和必填标识。文本最多 500 字符、数字必须有限、日期必须是真实 ISO 日期；必填缺失和非法值按行报错。预览/开始/逐行事务复核定义快照，配置变更不会静默按新定义写入。新客户按字段 id 保存值，不覆盖已有客户自定义值；原有权限、分组、公海规则、判重、幂等、租约和取消行为保留。未扩展联系人自定义字段导入导出、筛选、判重或 Agent 语义。

五页对账包含私海详情、公海详情、客户导出、邮件详情、写信弹窗。均补齐中文截图、稳定控件文本、原站材料哈希和逐标签差集；分类结论见 [五页中文对账](five-page-reconciliation-2026-10-15.md)。使用已有文件，未补抓原站。页面对应关系不等于全部原站功能、业务数据或模型结果相同。

## 验证证据

| 检查 | 结果与位置 |
| --- | --- |
| 标准客户/邮件单元入口 | 514 pass、0 fail，165 文件；`.scratch/fields-customer-mail-unit-r2.log` |
| 字段与 CSV 专项单元 | 14 pass、85 断言；`.scratch/fields-transfer-unit-final.log`，包含 2 个新专项测试 |
| 新真实数据库闭环 | `.scratch/fields-transfer-final-result.json` 与日志：即时/后台 CSV 真实下载、隐藏/改名/版本、权限、类型导入、非法行不写入、配置变化失败及幂等；schemaDiff 0、清理通过 |
| 八组既有集成回归 | export、export-jobs、export-artifact、fields、import-file、import-grouping、import-pool、import-resume-parent 全通过；`.scratch/fields-regression-*-result.json`，最后两组以 `-r2` 为有效回执；每组 schemaDiff 0、数据库清理通过 |
| 类型与生成 | API/App `tsc --noEmit` 通过；`.scratch/fields-final-api-types-r2.log`、`fields-final-app-types.log`。tRPC 重新生成，仍 37 routers / 460 procedures |
| 构建 | `.scratch/next-fields-transfer-r2-20261015-build-result.json`；1379 份源码哈希、构建期间源码零变化 |
| 实际页面导入/下载 | `.scratch/fields-page-acceptance/result.json`；真实上传映射三类型，执行任务得到“部分成功：1 导入、1 错误”，非法行未写入；浏览器下载 `ui-custom-fields.csv`，核对字段名、gold、42、2028-02-29；zh-Hant/en 保留字段原名 |
| 本机最终页面 | `.scratch/okki-parity-diff/local-1424/fields-final-geometry.json`：三语菜单、表头排序、末列可达、1024/390 宽度与页面错误检查通过 |
| 五页中文 | `.scratch/okki-parity-diff/local-five-zh-20261015/parity-raw.json`、对应 PNG/controls.txt；汇总 `.scratch/okki-parity-diff/PARITY-LEDGER-FIVE-ZH-20261015.md` |
| 健康 | `.scratch/fields-final-health.json`：30 秒、213 请求、0 失败，服务进程稳定；实际 BUILD_ID 与当前构建一致，1379 份源码哈希一致 |
| 清理 | `.scratch/fields-owned-stop-proof.json`、`fields-owned-cleanup.json`：3012/3320 测试服务关闭，55441 验收数据库删除、私有会话文件删除；集成库各自清理 |

首轮回归的两处测试设置问题已处理并复跑：旧单元数据库替身补齐字段定义查询；独立公海测试清空进程 Agent 连接密钥。浏览器脚本修正了按钮名、英文 Import 页签与“部分成功”的预期，并在公海截图前明确等待业务资料，避免把加载态当成验收。失败日志保留，以上表中最终回执为准。

## 回滚与再现

本轮前端回滚点 `.next-ui-a-batch2-r4-20261015`，BUILD_ID `KDbcj-sIZpKbOjQpzJfgl`，目录保留。更早的 `.next-ui-a-batch1-r2-20261015` 也保留。需要只撤回新界面时，可在核对 BUILD_ID 后将两份本机 runtime profile 的 appBuildDir 指回上一构建，再用带进程身份核验的 `.scratch/restart-owned-preview.ps1` 重启本机栈；不要改根环境、数据库或开关。

前端切换不会回滚 API 源码；本轮 API 为向后兼容扩展，旧内置字段客户端仍可使用。没有本轮改动前的 API 完整副本，不把“旧前端目录”称作完整后端回滚。当前已验收源码另复制到 `.scratch/fields-release-snapshot/source/`，`manifest.json` 记录哈希、构建和测试索引，可用于后续变更后的当前版本恢复；不含根 `.env`。本轮无迁移，无须回滚数据库结构。

独立验收复跑应新建拥有库，不可重用已删除数据库名称。集成入口用 `.scratch/fields-run-owned-spec.mjs`；页面隔离环境用 `.scratch/fields-owned.mjs` 及对应 seed/API 脚本，先重新生成独立 profile 和会话，再构建/启动、运行浏览器脚本，最后按身份停进程并删除拥有库。不得把 QA 脚本直接指向 55440 或 Ubuntu。

## 仍未完成、暂缓与资料

- Pangoo 原站数据尚未导入：仍等用户后续提供导出文件；只导入 pangoo，不能混入 ingcho。
- 本轮代码尚未发布 Ubuntu，按用户指示保持。本机验收通过不表示 Ubuntu 已包含本轮功能。
- 完整客群/模板/自动监测、完整工作台页签、自定义字段布局/筛选/判重/Agent、汇率、收藏导航及新增模块等增强继续暂缓，不再作为本轮阻塞。
- Google、SSO/外部账号、阿里接入、公网追踪及此前主动暂缓的邮件别名/第二邮箱连接/真实阅读回执和原站特殊规则材料，不在本轮恢复。
- 原站邮件搜索结果态、下属邮件正常态及重新抓取受“不访问原站”约束，继续暂缓。没有把历史材料或模拟测试写成新真实外部验收。
- 本轮没有新增必须提供的资料或必须作出的决定。项目总 DoD 仍有数据迁移、正式环境发布与范围外事项，不能全部勾选。
