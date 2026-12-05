# CRM 安卓端

Pangoo CRM 是现有网页的 Android 安装包，支持 Android 7.0 及以上。点击图标进入 `https://crm.pangoogroup.com/pangoo`。首次使用时，获准外网访问的员工在原有登录页输入工作邮箱和 CRM 密码。网页功能随服务端更新。

应用采用 Android Browser Helper 的 Trusted Web Activity。建议在手机安装并启用最新版 Chrome。浏览器处理会话、返回手势、文件选择与下载。域名与安装包签名完成关联后，可隐藏浏览器工具栏。域名验证尚未通过时，支持 Custom Tabs 的浏览器会显示地址栏。

从 1.1.0 起，在支持快捷方式的 Android 7.1 及以上桌面长按图标，可进入「邮件」或「客户」。直接点图标仍打开工作台。访问沿用工作区现有权限。登录过期时公网入口先要求登录，登录后回到工作台。

## iPhone 免商店安装

1. 在 iPhone 的 Safari 打开 [Pangoo 工作区](https://crm.pangoogroup.com/pangoo)。用有外网权限的员工账号登录，回到工作台。
2. 点「共享」→「添加到主屏幕」。如果选项在菜单里，先点「更多」或「页面菜单」打开共享面板。
3. 如果系统显示「作为网页 App 打开」，打开该选项，点「添加」。以后点桌面图标即可进入；如提示验证，使用同一工作账号登录。

网页 App 访问在线 CRM。员工可以直接使用 Safari 添加，无需下载 IPA、安装证书或购买开发者账号。[Apple 官方步骤](https://support.apple.com/zh-cn/guide/iphone/iphea86e5236/ios)

## 构建与本机预览

在 Android Studio 打开本目录，或安装 JDK 17、Android SDK Platform 36 和 Build Tools 35.0.0，在本目录运行：

```powershell
.\gradlew.bat assembleDebug
```

调试包在 `build/outputs/apk/debug/`。用 USB 真机或模拟器测试 Windows 本地 Pangoo 时，先确认电脑上能打开 `http://localhost:3300/pangoo`，然后运行：

```powershell
adb reverse tcp:3300 tcp:3300
adb reverse tcp:3301 tcp:3301
.\gradlew.bat "-PcrmDebugUrl=http://localhost:3300/pangoo" installDebug
```

Ingcho 本地入口为 `http://localhost:3201/ingcho`，对应转发 3201 和 3001 两个端口。调试包使用独立包名，可以与正式包共存。如需其他公司的正式包，构建时通过 `-PcrmStartUrl`、`-PcrmAppName` 和 `-PcrmApplicationId` 设置手机可访问的 HTTPS 工作区地址、桌面名称和唯一包名，并替换 `src/main/res/drawable-nodpi/crm_icon.png` 为该公司的图标。

## 签名、升级和域名关联

在 Android Studio 的 **Generate Signed App Bundle or APK → APK** 中选择 release 及该应用的签名密钥。也可以执行 `assembleRelease`，再使用 Android Build Tools 的 `apksigner` 对 release APK 签名。后续升级沿用同一包名和密钥，并增加 `versionCode`。

本机首个 Pangoo 内部分发包使用当前 Windows 用户目录下的 `.android/signing/pangoo-crm/pangoo-crm.p12`，别名为 `pangoo-crm`。同目录的 `password.dpapi` 由当前 Windows 用户加密。请在迁移机器前将证书私钥及可恢复的密码分别备份到公司的密钥保管位置。

仓库已提供本次签名对应的 [assetlinks.json](../../deploy/ubuntu/pangoo/pilot/assetlinks.json) 与 [办公室 Pangoo 网关配置](../../deploy/ubuntu/pangoo/pilot/office.Caddyfile)。上线时将 JSON 放到办公室 Ubuntu 的 `/etc/pangoo-pilot/mobile/.well-known/assetlinks.json`。VPS 沿用已有代理将请求转到办公室。浏览器需要能匿名 GET `https://crm.pangoogroup.com/.well-known/assetlinks.json`，直接取得 HTTP 200 和 JSON。其他公司或使用应用商店签名时，在自己的域名上发布与实际安装包包名、签名 SHA-256 相符的关联文件。

发布手机网页优化时，将 `apps/app/public/` 中的 `site.webmanifest`、`apple-touch-icon.png`、`web-app-manifest-192x192.png` 和 `web-app-manifest-512x512.png` 按原名复制到办公室 Ubuntu 的 `/etc/pangoo-pilot/mobile/`。同步上述 Caddy 配置和办公室网关的 `pilot/access.mjs`，按 Pangoo 手册发布网页。用未登录的浏览器从公网登录页的 `apple-touch-icon` 链接取图，确认 HTTP 200、类型为 PNG、尺寸为 180×180，再核对安装清单和业务接口的匿名 401。之前已添加旧图标的 iPhone 可以从主屏幕移除该入口，刷新 Safari 页面后重新添加。
