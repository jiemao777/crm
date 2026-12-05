# WP1 个人设置迁出验收（2026-11-17）

本机 3310 已运行本轮构建。顶栏「账户菜单 → 个人设置」打开工作区内的 `/settings/personal`，页面上有修改密码表单和四个原有设置页的链接。邮件列表工具栏沿用「邮箱更多操作 → 邮件设置」。所有路径均以当前工作区为前缀。

| 入口 | 路由 | 主导航和返回 |
| --- | --- | --- |
| 邮件设置 | `/settings/mail` | 高亮邮件，可进入分类与规则或返回邮件列表 |
| 分类与规则 | `/settings/mail-organization` | 高亮邮件，可进入邮件设置或返回邮件列表 |
| 邮箱账户与别名 | `/settings/mail-accounts` | 返回个人设置，主导航无选中项 |
| 连接 | `/settings/connections` | 返回个人设置，主导航无选中项 |
| 修改密码 | `/settings/personal#settings-password` | 个人设置首页可返回工作台。旧书签 `/settings#settings-password` 自动跳转 |

## 代码

| 文件（相对仓库根目录） | 改动 |
| --- | --- |
| `apps/app/lib/main-navigation.ts` | 四个路径的归属和名称供个人设置入口、布局及主导航共用。企业菜单移除四项，保留谈单指南 |
| `apps/app/components/app-header.tsx`、`apps/app/lib/i18n-core.ts` | 头像菜单增加入口，补充返回链接文案 |
| `apps/app/app/(app)/[slug]/settings/layout.tsx`、同目录的 `settings-frame.tsx` | 按工作区路径选择布局。个人页显示返回链接，管理页保留原侧栏与权限数据预取 |
| 同目录的 `personal/page.tsx`、`page.tsx`、`settings-section-links.tsx` | 复用原密码表单，移除常规页原锚点入口并兼容旧书签 |
| `apps/app/test/main-navigation.spec.ts`、`apps/app/test/i18n.spec.ts` | 覆盖四条旧路由、允许及受限角色菜单、相似路径归属。语言测试对齐 WP0 已采用的「流程规则管理」，保留既有中文回退规则 |
| 两份本地启动器 | `.scratch/ui-polish-20261111/dealb/dealb.mjs` 和 `.scratch/customer-polish-20261112/dealb/customer-polish.mjs` 同步使用 `.next-pangoo-personal-settings-wp1`。切换前的副本在证据目录的 `before/` |

## 验收

| 场景 | 实测结果 |
| --- | --- |
| 普通成员 | 头像菜单可打开个人设置。四项逐个点击、刷新、返回通过。企业常规页仅显示该账号可见的工作区区块。四个个人入口均已移出企业侧栏 |
| 有设置读取权限的账号 | 企业常规页实际显示工作区、研究服务、AI 服务、邮件翻译四个区块。个人邮件偏好读取完成后选择控件可用，分类与规则页面显示个人文件夹。浏览器未记录脚本异常或 HTTP 错误 |
| 邮件入口和旧书签 | 邮件列表工具栏 → 邮件设置 → 分类与规则 → 返回邮件通过。直接打开旧密码书签后，URL 和表单都落到个人设置页 |
| 权限与异常 | 匿名访问新页重定向到登录。普通成员浏览期间浏览器记录一次 HTTP 403。另用仓库现有的内存邮件夹具实测加载中、无匹配快速文本、读取失败、无读取权限四种状态 |
| 视口 | 桌面 1408×800 核对了内容和导航。1024×800、390×800 逐页检查个人首页及四条原路由，文档横向溢出均为 0 |

本轮在 3310 使用本地开发登录和交接已有的验收会话；本地开发登录会建立或续期会话。浏览器只检查密码表单、邮件设置和账号页面的展示与导航，未提交密码、邮箱凭据或邮件偏好。业务写入回归在单独的临时 PostgreSQL 实例完成。

原站采用邮件目录与横向功能项。WP1 按 Q1 采用轻量页头，提供「返回邮件」与关联设置入口。下表为既有原站截图与本轮有读取权限时的截图，视口宽度均为 1408，原站取证高 590，本地高 800。原站的邮件目录、工具项数量和表单排版属于本次视觉差异。

| 原站邮件设置 | 本地邮件设置 |
| --- | --- |
| ![原站邮件设置](../../.scratch/enterprise-parity/WP1/mail-settings.png) | ![本地邮件设置](../../.scratch/enterprise-parity/WP1/desktop-mail-ready.png) |

## 测试与运行

| 命令 | 结果 |
| --- | --- |
| App 下 `bun test test/main-navigation.spec.ts test/settings-navigation.spec.ts test/i18n.spec.ts test/mail-settings-state.spec.ts test/mail-account-sync-feedback.spec.ts` | 42 项通过 |
| API 下 `bun test test/mail-settings.contracts.spec.ts test/mail-organization.spec.ts` | 13 项通过 |
| 仓库根目录下 `.scratch/enterprise-parity/WP1/check-integration.ps1` | 邮件偏好、分类规则和邮箱账户三个集成测试文件共 41 项通过。仅使用 55441 随机库，已验证测试库和临时实例目录清理 |
| App、API 各自运行 `bun x tsc --noEmit --incremental false` | API 通过。App 仅有既有的 `test/trpc-stream-proxy.spec.ts:40` 报错，浏览器定时器返回类型与 `Timeout` 不匹配 |
| `node .scratch/ui-polish-20261111/dealb/dealb.mjs build` | Next.js 生产构建通过，BUILD_ID 为 `dmrXIYq0cspr6AtOC7Qfu` |

3310 的 App PID 为 55236，新 manifest 返回 200，WP0 的 manifest 返回 404。3311 的 API PID 为 46416，健康检查返回 200。根 `.env` 哈希与交接一致。未提交 Git，未部署远端。

浏览器使用本机 Playwright 和 Chrome。证据在 [.scratch/enterprise-parity/WP1](../../.scratch/enterprise-parity/WP1/)，含截图、原站 DOM 记录、三个浏览器验收脚本及结果、测试日志、隔离库清理回执和运行快照。下一批为 WP3、WP4、WP5、WP10，WP2 在其后统一收口；WP15 的回收箱权限仍待决定。
