# r53 批次 2：主预览与 QA 切换验收

日期：2026-10-20。用户授权切换并验收，通过后进入批次 3；不提交 commit。

## 切换结果

| 环境 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-followup-r53-batch2-r1` | `F3nZrfwux-qjNIW9a8_UW` |
| QA 3320 / API 3012 | `.next-customer-followup-r53-batch2-qa-r1` | `LtrDD7wyOZkqdqbg5MroT` |

两边实际 HTTP 页面均返回对应构建号；API 健康检查通过。主预览按 supervisor 归属和创建时间核验后切换，QA 按已有进程命令核验后重启 API/App。旧构建保留。

主预览四张业务表的计数/摘要及 QA 四张业务表摘要前后一致，根 `.env` SHA-256 保持 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。四项后台/收发开关为 false，QA Agent 地址保持 `127.0.0.1:1`。本轮主预览 supervisor 没有启动 Agent，2012 实测无监听；历史文档中的独立 Agent 监听不是当前事实。

## 浏览器验收

使用已登录 Chrome 页面，经 CUA 控制，固定 CSS 视口 1408×590；尺寸最终通过页面 CDP 读回。

| 项目 | 主预览 | QA |
| --- | --- | --- |
| 未评级 / 五星筛选 | 27 / 0 | 6 / 0 |
| 五星触发器、筛选徽标、清除 | 5 星 / 筛选 (1)；清除后 URL 恢复 | 同左；恢复 6 条 |
| 行高、列宽、斑马纹、竖线 | URL 持久化，刷新后 48px、交替背景、1px 边框 | 同左；通过控件恢复默认后 URL 清空、40px、0px 边框 |
| 列设置 | 鼠标打开；688×424.8；设置浮层 display:none | 鼠标与 Enter 打开；688×424.8；设置浮层 display:none |
| 关闭 | Escape 关闭 | X 关闭 |
| 框架错误 / 控制台 | 无错误覆盖层；采集到的 error/warn 为空 | 同左 |

设置面板三个链接均为带工作区前缀的现有设置地址。本轮未提交列偏好或修改业务记录。API 星级与列表范围测试重新运行：5 通过、0 失败。QA 生产构建通过，根配置及 next-env.d.ts 恢复检查通过。

验收中曾在浮层动画和视口尚未稳定时连续点击，造成未命中按钮，误判弹窗消失。固定视口、分步等待状态稳定后，原有生产构建的鼠标/键盘路径均通过。试验性组件修改已撤回，不作为产品修复记录。

## 证据

本机独立证据目录：`C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch2-release/`。

- `main/switch-result.json`：主预览版本、四项开关、业务摘要。
- `main/profile-before.json`、`main/old-receipts-*/`：原运行配置与回执。
- `qa/build.json`、`qa/build.log`：QA 构建。
- `qa/profile-before.json`、`qa/processes-before.json`：QA 原运行配置。
- `qa/business-before.txt`、`qa/business-after.txt`：QA 业务摘要。
- `main-columns.png`、`main-rating5.png`、`qa-columns.png`、`qa-display.png`：实际页面截图。

临时 3203 验证服务已核对命令后停止。批次 2 的缺契约功能仍按原交接暂缓，不因本次切换而标记完成。下一步为批次 3「数据分析与文字密度」。
