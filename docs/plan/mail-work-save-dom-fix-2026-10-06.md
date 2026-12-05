# 邮件处理保存按钮 DOM 异常

## 现象与复现

本地 Next.js 在`WorkEditor`保存按钮进入加载状态时抛出`insertBefore NotFoundError`，堆栈指向条件渲染的`Spinner`。

源码与实际预览`.scratch/mail-e2e/apps/app`一致。独立浏览器fixture挂载真实`MailWorkDetail`和`WorkEditor`，使用真实React Query，仅替换tRPC操作、语言和缓存入口；不访问数据库或业务接口。

将保存按钮的文字节点替换为翻译工具常见的`font`节点，再点击保存，修复前稳定复现同一异常。原按钮包含条件图标与裸文本两个兄弟节点：文本被外部替换后，React仍将原文本节点用作插入图标的锚点。此实验确认了触发机制，但没有检查用户浏览器，不能断言用户一定启用了某个翻译插件。

## 修复及验证

`apps/app/app/(app)/[slug]/mail/mail-work.tsx`只将保存文字包在稳定`span`中。按钮仍使用共享`Button`与`Spinner`，不改样式、保存请求、状态、权限或缓存逻辑；无需DOM补丁或额外effect。

同一浏览器fixture在修复后验证：

- 外部替换文字后开始保存：图标出现、按钮禁用、错误列表为空。
- 模拟保存失败：图标移除、按钮恢复可用、错误列表为空。
- 再次保存并模拟成功：缓存入口调用一次、对话框关闭、错误列表为空。

App类型检查、109单元测试、定向Biome、空白检查通过。源码已同步到运行中的本地预览；登录页200。不清缓存、不重启API或Agent、不写业务数据、不调用模型、不发信，也未部署Ubuntu。

复现工具保留于`.scratch/mail-dom-check/{fixture.tsx,server.ts,check.mjs}`。运行服务器后，以Node运行`check.mjs`；该脚本创建独立无登录的headless Chrome并在结束时关闭自己的浏览器。验证后专属fixture服务器已停止。浏览器模拟回归不替代用户实际登录页面验收；用户需刷新并重新打开处理弹窗。
