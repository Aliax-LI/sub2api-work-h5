# 光匣 H5 / PWA · 页面与交互实现清单

- **Stitch 早期草图参考**：Project ID `4870918059762931281`
- **交互式 H5 / PWA 工程**：[apps/web](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web)
- **设计系统与技术架构**：[DESIGN.md](file:///Users/lixin/WebProjects/sub2api-work-h5/DESIGN.md) ｜ [ARCHITECTURE.md](file:///Users/lixin/WebProjects/sub2api-work-h5/ARCHITECTURE.md)

---

## 一、移动端页面与交互组件（`apps/web/src`）

| 路由 / 组件 | 对应页面 | 核心交互与布局要点 |
|---|---|---|
| `/` ([CreatePage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/CreatePage.tsx)) | 创作主页与交互流 | 顶栏「画图 / 助手」分段切换 + 会话抽屉 + 新建；空态 2×2 摄影配方画廊；画图流显影/失败重试/成片卡片；同款胶囊芯片与一键添加参考图槽位；原地展开参数胶囊（模型/带比例线框图/张数/画质）；`44px` 传图/语音/发送输入坞 |
| `/inspiration` ([InspirationPage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/InspirationPage.tsx)) | 灵感广场 | 吸顶搜索栏 + 单行 10 分类横滑导航 + 错落双列瀑布流（融合社区公开作品与清洗后官方模板，图片无遮挡贴纸） |
| `/inspiration/:id` ([TemplateDetailPage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/TemplateDetailPage.tsx)) | 灵感详情页 | 满宽封面 + 浮起返回/分享/作者下架键；作者与点赞栏；风格标签；可展开复制的提示词卡；吸底「收藏 + 选图做同款 / 做同款」（需要参考图时直接拉起相册） |
| `/compare/:workId` ([ComparePage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/ComparePage.tsx)) | 成片对比与保存 | 支持全部成片（含未自动归档输出）；独立竖向滑块轨支持主体长按保存；一键保存原图（Web Share API + 下载）、发广场/下架、继续改图、分享链接 |
| `/profile` ([ProfilePage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/ProfilePage.tsx)) | 个人中心 | 资料行直达编辑 + 桌面安装/设置捷径；创作积分卡（可用积分/创作次数/累计消耗/线路入口/充值/明细）；作品/已发布/收藏九宫格与管理 |
| `/credits` ([CreditsPage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/CreditsPage.tsx)) | 积分与充值 | 可用积分 + 卡密兑换 + 分类收支流水（支持 `?tab=logs` 直达明细） |
| `/profile/edit` ([ProfileEditPage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/ProfileEditPage.tsx)) | 编辑资料 | 头像上传、昵称、简介、偏好风格标签、邮箱复制与退出登录 |
| `/settings` ([SettingsPage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/SettingsPage.tsx)) | 设置 | 创作线路切换（支持生图/仅对话标识）与折叠密钥状态、行内展开默认参数、自动存入作品集开关、添加到主屏幕与缓存清理 |
| `/auth` ([AuthPage.tsx](file:///Users/lixin/WebProjects/sub2api-work-h5/apps/web/src/pages/AuthPage.tsx)) | 登录与注册 | 邮箱登录 / 验证码注册切换、内联校验提示、协议与隐私政策弹窗 |
| 浮层与抽屉 | `SessionDrawer` / `PwaGuideSheet` / `PublishToSquareSheet` | 二次确认与撤销提示、自动识别 iPhone/Android/微信环境的桌面安装引导、社区发布浮层 |
