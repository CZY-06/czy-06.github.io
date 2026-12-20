# 浏览器串口助手

这是使用浏览器 Web Serial API 的双模式静态串口工具。顶部“助手模式”下拉列表可以在通用串口助手和 RoboMaster 串口调试助手之间切换，切换界面不会主动断开当前串口。

- 通用串口助手提供波特率、数据位、停止位、校验、流控及结束符设置，并支持文本收发、方向筛选、搜索和保存日志。
- RoboMaster 串口调试助手按 Classic、Gimbal、Shoot 和系统日志分类显示，保留实时状态、快捷命令与测试固件命令。

RoboMaster 模式的“测试固件”根据 `RM2027_CBorad` 的测试方案生成配套上下板命令。单 DAP 将 SWD 和 UART1 接下板，以 `./flash` 经 CAN1 更新上板，再更新下板。双 DAP 将两条 SWD 分别接上下板，输入两只探针的 USB 序列号后生成 `./flash dual --profile …` 命令。首次使用先为两板安装配套引导，两种方式均使用应用分区。

在 `RM2027_CBorad` 工程根目录执行复制的命令。编译命令中的 `check` 只构建并打包。Gimbal 双轴位置回传选择 `gimbal`，下板串口查看 `FOLD` 和 `PITCH`。改动标定后的角度环测试选择 `gimbal-angle`，整车航向与云台联调选择 `integrated`。烧录前先断开网页串口。

页面只依赖浏览器，不需要后端或前端依赖安装。串口由浏览器直接打开，连接时请先关闭 VOFA+、PIO Monitor 等占用同一设备的程序。

## 本地预览

在网站根目录运行：

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

在 Chrome 或 Edge 打开 `http://localhost:8000/hero-home/`，选择助手模式后点击“连接串口”并选择设备。网页默认使用 115200、8-N-1，可在连接前修改参数。

## GitHub Pages

串口助手的路径为 `/hero-home/`。Web Serial 需要 HTTPS 或 localhost 及支持该 API 的 Chromium 浏览器。
