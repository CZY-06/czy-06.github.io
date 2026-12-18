# 串口测试面板

这是 RM2027 C 板测试用的静态网页。它通过浏览器 Web Serial API 直接连接 DAP 的 CDC 串口，按 Classic、Gimbal、Shoot 和系统日志分类显示，并支持发送命令、筛选及保存日志。

页面只依赖浏览器，不需要后端或前端依赖安装。串口由浏览器直接打开，连接时请先关闭 VOFA+、PIO Monitor 等占用同一设备的程序。

## 本地预览

在项目目录运行：

```bash
python3 -m http.server 8000 --bind 127.0.0.1 -d Test/Serial_Console
```

在 Chrome 或 Edge 打开 `http://localhost:8000`，点击“连接串口”并选择 DAP。网页默认使用 115200、8-N-1。

## GitHub Pages

启用仓库 GitHub Pages 后，`serial-console/index.html` 可通过 `/serial-console/` 路径访问。Web Serial 需要安全上下文和支持该 API 的 Chromium 浏览器。仓库文件目前仅在本地准备，尚未发布。
