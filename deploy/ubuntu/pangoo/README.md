# Pangoo Ubuntu deployment

办公室发布目标为 `https://192.168.0.222:3300/pangoo`。换机恢复、发布本地改动和切换验收见操作手册。[部署操作手册](部署操作手册.md)

以下是早期部署记录。

Existing Ingcho remains at https://192.168.0.111:3200/ingcho. Pangoo is independently deployed at https://192.168.0.111:3300/pangoo with PostgreSQL 55460, API 3301, Next 3310 and Agent 2020.

Use /opt/aicrm-pangoo/current as the root and its sole root .env. AUTH_COOKIE_PREFIX=crm-pangoo separates browser sessions; database, auth/credential/bridge secrets, storage, workflow data, proxy process and backups are separate. Sending, send queue, automatic mail sync and background Agent remain false until migration acceptance.

See [deployment and migration handoff](../../../docs/plan/pangoo-isolated-environment-2026-10-15.md). Original exports must only enter Pangoo; files are pending, no original-site access or data import has occurred.
