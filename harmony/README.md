# LibreSudoku HarmonyOS 原生版

原生 ArkTS / ArkUI Stage 模型实现，功能全面对齐 Android 版 [LibreSudoku](../app/)，原生适配 **直板手机、折叠屏（外屏 / 宽屏 1.4:1 / 展开双栏避让竖向折痕 / 半折叠悬停避让横向折痕）和平板（竖屏 / 横屏）**。

## 核心功能对齐清单

- **棋盘与玩法**
  - 经典数独与杀手数独（6×6 / 9×9 / 12×12），Easy / Moderate / Hard / Challenge 四档难度。
  - DLX（Knuth Algorithm X）唯一解生成引擎 + HoDoKu 逻辑技巧评级器 + 杀手数独连通笼子生成器。
  - 陶瓷棋盘（交替宫格底纹、十字定位线、交叉宫格高亮、同数字高亮、错误高亮与抖动、落子缩放、行列宫完成波纹高光、12×12 双指缩放与拖动）。
  - 3D 立体数字键盘（剩余次数计数、用完淡化、先选数字 / 先选格子切换、功能栏位置切换）、草稿模式（长按自动计算候选数 / 清空 / 隐藏）、撤销 / 长按重做、连续擦除、普通提示（+30s）、4 级智能逻辑提示（Wrong Value → Full House → Naked Single → Hidden Single）、3 颗心错误上限、暂停、放弃 / 错误超限后重新开始与查看答案、6 套原生桌游 WAV 音效。
- **每日挑战、统计与题库**
  - 每日挑战：确定性日期种子（与 Android 64 位 SplitMix64 保持一致）、周难度轮换、连续打卡天数。
  - 统计与历史：按棋盘与难度筛选最快 / 平均用时、开局数、完成数、胜率、当前 / 最佳连胜、Top 5 纪录；多条件筛选排序历史记录、初始 / 当前盘面切换与自定义占位符导出。
  - 题库文件夹：新建 / 重命名 / 删除、`.sdm` 导出、`.sdm` / `.opensudoku` / `.1gsudoku` 文件导入预览、批量生成 1–100 题、自建与编辑自定义数独（带唯一解校验）、多选移动与删除。
  - 解题教学、本地 JSON 完整备份与恢复、全量设置（浅色 / 深色 / AMOLED 纯黑、7 套主题色 + 自定义 Hex、9 种莫奈色板风格、棋盘外观实时预览、中英双语切换）。
- **云端同步、Aimo 统一登录与全球排行榜**
  - 默认连接 `https://shudu.aimo.plus`，支持自托管服务器地址与 `/health` 连接检测。
  - 支持 **Aimo OIDC PKCE 一键登录 / 账号关联**（`libresudoku://oidc/callback` 深链回跳）、游客一键开启、用户名 + 密码 + 邮箱注册 / 登录 / 绑定。
  - 基于版本乐观锁的云端快照同步（SHA-256 规范化校验与冲突选择弹窗）、离线成绩队列与每日 / 竞速 / 连胜全球排行榜。

## 多形态屏幕适配策略（`core/Viewport.ts`）

| 设备形态 | 布局模式 | 关键适配行为 |
| --- | --- | --- |
| 直板手机 / 折叠外屏（`< 600 vp`） | `portrait-stacked` | 对局页零滚动：顶栏 → 状态 HUD → 陶瓷棋盘 → 固定 28 vp 模式提示槽 → 3D 键盘与工具栏 |
| 宽屏折叠（如 Pura X Max 1.4:1） / 展开态（含竖向折痕） | `split-horizontal` | 左侧棋盘 + 避让竖向折痕间距 + 右侧 HUD 与动态列数键盘（3/4/5/6 列）；大厅切换双栏，历史/题库/设置切换主从双栏 |
| 半折叠悬停态（横向折痕） | `tabletop-vertical` | 折痕上方展示棋盘，折痕下方放置状态栏与 3D 键盘，互不遮挡 |
| 平板竖屏 / 横屏（`≥ 720 / 840 vp`） | `portrait-stacked` / `split-horizontal` | 大尺寸棋盘工作区（最大 620 vp）与双栏大厅、主从列表详情视图 |

## 构建与测试

兼容 HarmonyOS 6.0.0（API 20）至 6.0.2（API 22）及 Command Line Tools 26.0+：

```bash
# 运行核心引擎、云同步与多形态布局单元测试（Node 22+）
node --import ./tests/ts-loader.mjs --test tests/core.test.mjs

# API 22 工具链构建 Debug / Release HAP
bash scripts/build.sh
BUILD_MODE=release bash scripts/build.sh

# 使用 DevEco CLI 构建与静态检查
devecocli build
devecocli check lint
```
