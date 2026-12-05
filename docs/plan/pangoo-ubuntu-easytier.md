# Pangoo 的 EasyTier 异地访问方案

## 已上线的浏览器试点

员工使用已有的 Pangoo 邮箱和密码登录[公网入口](https://crm.pangoogroup.com/pangoo)。Cloudflare 代理 DNS 和 HTTPS，搬瓦工通过加密的 EasyTier 连接把请求送到办公室的网关，再进入 Ubuntu 上的 Pangoo 3300。

管理员在「企业管理 → 成员与部门 → 成员」按人设置「允许外网访问」。新成员默认关闭，首次发布仅为 Peter 开启。网关每次请求都核对 Better Auth 会话、当前成员权限、账号启用状态和已验证邮箱。关闭开关后，该成员的下一次公网请求将被拒绝，仍可按原权限从办公室登录。

Ubuntu 网关对应的 Pangoo 根配置启用 `WORKSPACE_EXTERNAL_ACCESS_ENABLED=true`。网关服务单独从 `/etc/pangoo-pilot/identity.env` 读取 `PILOT_ACCESS_DATABASE_URL`，所用数据库账号仅授予查询 `public."externalAccessMember"` 视图的权限。启用名单保存在成员记录中，服务重启时沿用当前设置。

搬瓦工只向 Cloudflare 的源地址提供 CRM 网页。办公室的专用 EasyTier 网卡只接受搬瓦工到试点网关的 TCP 3343，并拦截网卡转发。产品图、附件、静态资源和业务 API 同样需要有效会话。公网回复设置为禁止缓存。域名、隧道、身份核验与内网 HTTPS 证书均已分别测试；Peter 的实际密码登录须本人完成。

两端使用独立的 `pangoo-pilot-mesh`、`pangoo-pilot-filter` 和 `pangoo-pilot-web` systemd 单元，办公室另有 `pangoo-pilot-access`。配置在 `/etc/pangoo-pilot/`。Cloudflare 公布的 IP 段改变时，需更新 VPS 上的 `cloudflare.caddy` 并验证 Caddy 配置。要撤下公网入口，在搬瓦工执行 `systemctl disable --now pangoo-pilot-web`。[登录校验](../../deploy/ubuntu/pangoo/pilot/access.mjs) · [办公室代理](../../deploy/ubuntu/pangoo/pilot/office.Caddyfile) · [搬瓦工代理](../../deploy/ubuntu/pangoo/pilot/vps.Caddyfile)

## 员工安装客户端的备选方案

员工电脑连接 EasyTier 后，继续用浏览器打开 [Pangoo 工作区](https://192.168.0.222:3300/pangoo)，以自己的 CRM 账号登录。Ubuntu 保管业务数据，办公室路由器无需公网 IP 或端口映射。办公室内的电脑沿用当前访问方式。

## 先用一台外部电脑试点

| 位置 | 配置 |
| --- | --- |
| 办公室 Ubuntu | 安装官方 EasyTier，启用安全模式，作为管理节点。给服务器固定一个无冲突的虚拟地址。子网代理只发布 `192.168.0.222/32`，并将凭据文件持久化到仅管理员可读的目录。用 systemd 管理。 |
| 组网节点 | 先选一个支持安全模式、能通过可信渠道核实固定公钥的共享节点。两端配置相同的发现地址和对应的 `peer_public_key`。打洞成功时，员工与办公室直接通信。 |
| 员工电脑 | 安装支持凭据模式的同版客户端。管理员为每台设备签发一份有期限的凭据，加入 `pangoo-staff` 权限组。通过公司渠道安装办公室 HTTPS 根证书的公开部分，然后用原网址登录。 |

EasyTier 的自托管软件和免费共享节点可用于零新增云费用试点。中继能力、带宽和可用性由节点提供方决定。员工若经常需要走中继，大附件体验差，可租用一台有公网 IP 的国内云主机作为自有节点，只承担联络和中继，运行成本取决于带宽与流量。[快速组网](https://doc.easytier.cn/guide/network/fast-networking.html) · [共享节点](https://easytier.cn/guide/network/host-public-server.html)

## 访问权限

- Ubuntu 在 EasyTier 入站和转发路径上执行访问控制。允许员工组到 `192.168.0.222` 的 TCP 3300 和已建立连接的返回流量，其余员工流量默认拒绝。规则同时覆盖直接访问 Ubuntu 虚拟地址的路径。路由里的 `/32` 只限制目标主机，端口限制依靠访问规则。[子网代理](https://www.easytier.cn/guide/network/point-to-networking.html) · [访问控制](https://easytier.cn/guide/config/acl.html)
- 管理员保存网络主密钥，记录每台设备的凭据 ID、负责人和到期日。试点可运行 `easytier-cli credential generate --groups pangoo-staff --ttl 86400` 签发一天的凭据。离职或电脑遗失时执行 `easytier-cli credential revoke <设备凭据ID>`；离职时同时停用 CRM 账号。员工设备无需代理其他网段或转发其他人的流量。[安全模式与设备凭据](https://easytier.cn/guide/network/secure-mode.html)

## 验收与停用

1. 用员工电脑连接手机热点并断开办公室 Wi-Fi。连入 EasyTier，确认 `easytier-cli route` 显示目标单机路由。浏览器应信任 Pangoo 证书，并能用试点账号打开其获准使用的客户列表、邮件和已有附件。
2. 在同一电脑检查 Ubuntu 的 SSH、数据库和 EasyTier 管理端口均无法通过隧道访问，同时核对没有通往办公室其他设备的路由。用另一台未获授权的设备验证无法接入。
3. 记录直连或中继状态和实际附件下载时间。撤销试点凭据，在路由同步后验证旧凭据无法重新访问，再给正式设备签发独立凭据。
4. 需要停用异地访问时，停掉并禁用 Ubuntu 的 EasyTier 服务。办公室继续使用原来的局域网链接。
