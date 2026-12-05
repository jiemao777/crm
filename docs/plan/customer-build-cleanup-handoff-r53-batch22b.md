# 批次 22B 旧构建目录盘点

日期：2026-10-21。用户明确回复“删，看原站”后，已删除原清单中的 224 个旧构建目录，失败 0。

删除前重新核对配置、运行进程、当前及上一版预览。原清单 224 个待删目标均未变成运行依赖，跳过 0。源代码、`.next` 默认目录、主预览和 QA 当前/上一版均保留。

初次盘点 `apps/app/.next-*` 共 311 个：待删 224 个，合计 17.65 GiB；保留 87 个。完整逐项名称、大小、UTC 修改时间和保留依据见[待删清单](../../.scratch/r53-batch22/build-cleanup-review.md)，机器可读结果见[盘点 JSON](../../.scratch/r53-batch22/build-inventory.json)。

保留依据包括：批次 21 当前和上一版主预览、QA；`.scratch` 下 manifest/profile/processes/runtime JSON 和 `.pi-runtime` 中构建配置键引用；运行中进程命令行引用。历史 manifest 的引用也按保守规则保留。脚本为 [inventory-builds.ps1](../../.scratch/r53-batch22/inventory-builds.ps1)。

盘点之后构建的 `.next-customer-r53-batch22-r1` 和 `.next-customer-r53-batch22-qa-r1` 不在删除清单中。删除完成当时剩余 89 个 `.next-*` 目录；后续 E 批新增构建另计，最新运行版本见 [E 批交接](customer-timeline-groups-handoff-r53-batch22e.md)。

按原清单文件大小合计回收 18,956,431,910 字节，约 17.65 GiB；盘符空闲量实际增加约 18.14 GiB（两次测量之间也有其他文件变化，不作为精确归因）。[删除结果](../../.scratch/r53-batch22/cleanup-result.json)、[逐目录删除日志](../../.scratch/r53-batch22/cleanup-deleted.jsonl)、[即时保留引用与路径预检](../../.scratch/r53-batch22/cleanup-preflight.json)。

部分构建带有指向共享 Prisma 依赖的 Junction。先用自有临时目录验证 PowerShell 的单链接删除会保留目标，再逐一移除构建内部链接并核对依赖 `package.json` 哈希，最后使用原生 PowerShell 删除已核实的绝对构建路径。未跨 shell 拼接删除命令。探针目录已删除。

删除后的主预览及 QA 健康检查各 30 轮通过、0 失败，页面 BUILD_ID 匹配，见[删除后健康记录](../../.scratch/r53-batch22/post-cleanup-health.json)。根 `.env` 未变，四项外部能力开关保持关闭。本批没有提交 commit。
