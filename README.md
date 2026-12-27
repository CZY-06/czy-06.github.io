# HERO之家

HERO之家围绕 RM2027 Foot Soldier 双 C 板步兵机器人，记录嵌入式开发、烧录流程、实板数据和实车调试。[文章](articles/) 收录 [Linux 串口权限速查](articles/linux-serial-permissions/)、Git 工作流与单 DAP 双板烧录实践。[项目](projects/) 展示底盘、云台、Shoot、Remote Control 与双板联动的架构和验证进度。[串口助手](hero-home/) 提供通用串口收发、RoboMaster 日志分类、配套固件命令和 PID 实时波形。关于栏目目前仍为施工页。

首页卡片布局参考 [XinghuisamaBlogs](https://github.com/heiehiehi/XinghuisamaBlogs)。搜索框只会列出已发布内容，壁纸画廊可打开外观设置。

## 本地预览

从网站根目录启动静态服务器，再在浏览器中打开 `http://localhost:8000/`。

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

## 首页公告

首页公告读取 `announcement.json`。本仓库使用 `.githooks/commit-msg` 在执行 `git commit -m "提交说明"` 时自动把完整提交说明写入该文件并纳入同一次提交。新克隆的工作区需执行一次：

```bash
git config core.hooksPath .githooks
```

## 外观设置

首页、文章页和串口助手的右下角都有「设置」。壁纸、动态开关和模糊强度随页面保存到当前浏览器。「恢复本页默认」只重置当前页面。首页默认使用 `3812039068`（Gateway to the Unknown），文章页默认是富士山与河口湖，串口助手默认是 Spider-Man。系统开启减少动态效果时，背景默认静止。

`WallPaper/web/` 保存 WebP 底图、缩略图、静音循环 WebM 和 `catalog.json`。缩略图仅用于设置面板。静态壁纸保持不动，动态壁纸播放视频或场景雾效。原始素材存放于本地 `WallPaper/DATA/`。Wallpaper Engine 场景导出完成后需要对照原预览检查构图。低清或构图不完整的条目标为 `previewOnly` 并从选择器隐藏。

逐项排查结果和恢复条件见[背景异常说明](WallPaper/DATA/背景异常说明.md)。

追加背景时使用对应 `id` 命名 WebP 和 `-thumb.webp`。有同名 WebM 时在清单中加 `"video": true`。首页默认动态壁纸使用 `"scene": "mist"`，关闭播放后会显示同一张静态底图。

串口助手的地址为 `/hero-home/`。
