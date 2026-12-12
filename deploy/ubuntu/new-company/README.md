# 为新公司开通空白 CRM

这个入口用于从零建公司。安装后只有首位管理员和系统基础配置，默认显示飞书式浅灰界面，可在设置中切换经典界面。客户、联系人、产品、供应商、物流商、订单、请款、回款、邮箱绑定和邮件从零开始。

## 一条命令安装

在新公司 Ubuntu 主机上准备 Docker Engine、Docker Compose v2（支持 `up --wait`）、Python 3，并让安装账号能访问本机 Docker。将本项目的定制源码放在本机，使用能访问镜像仓库和项目锁文件所列依赖源的网络。进入项目根目录执行：

```bash
python3 deploy/ubuntu/new-company/install.py --id acme --company "示例贸易" --email admin@example.com --ip 192.168.0.120
```

替换实例代号、公司名称、管理员邮箱和新服务器实际的局域网 IPv4 地址。按提示输入管理员密码。程序会构建 Linux 版本、迁移一个新数据库、创建所有者、启动 HTTPS 并用该账号验证登录。部署成功后，终端会显示工作区网址和证书路径。通过 Windows 的「受信任的根证书颁发机构」信任该实例的 `office-ca.crt`，再用浏览器打开终端给出的地址。员工电脑只需要这份公开 CA 证书。

默认使用局域网 HTTPS 端口 `3443`。端口已占用时，在首次安装命令中增加 `--port 3444` 等可用端口。安装中断后，原账号在原主机重跑同一命令即可继续；若提示输入密码，使用首次输入的密码。安装器会沿用首次创建的数据库和密钥。

镜像构建中的 `bun install` 最多运行 15 分钟。超时后构建中止，Docker 不会保留未完成的依赖层。检查依赖源连通性、可用内存和空间后，用原命令重试。

## 从 Windows 带走定制源码

如果新机还没有本项目的定制源码，可在 Windows 项目根目录生成安装包：

```powershell
docker buildx build --target source --output type=tar,dest=crm-new-company.tar -f deploy/ubuntu/new-company/Dockerfile .
```

把 `crm-new-company.tar` 复制到新机，在一个新目录中运行 `tar -xf /实际路径/crm-new-company.tar`，随后执行上面的安装命令。打包范围由 `Dockerfile.dockerignore` 指定，包含 CRM 源码、数据库迁移和安装工具。Pangoo、Ingcho 的数据库、运行配置、附件和备份均在打包范围之外。

## 功能与数据保管

- 在「企业管理 → 成员与部门」为新公司的员工创建账号并分配角色。请款审批人、供应商和物流商审核人按新公司人员设置。
- 邮箱账号和第三方服务凭据由新公司管理员配置。初装时自动收信、发信和发送队列关闭。
- 如需 AI 助手，在**该公司专用的 Ubuntu 主机或虚拟机**上给同一条命令加 `--assistant`，再到 CRM 设置中配置模型。助手的沙箱服务需要访问这台主机的 Docker 套接字。默认安装仅启动 CRM、数据库和局域网 HTTPS 网关。
- 每个实例使用单独的 Compose 项目、数据库卷、业务文件卷、证书卷和登录密钥。实例配置在安装账号的 `~/.local/share/aicrm/companies/<实例代号>/instance.json`，含密钥，限管理员保管。备份应同时包含这份配置和该项目的数据卷。外网域名及 EasyTier 需要按新公司单独开通。
