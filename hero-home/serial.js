(() => {
  const firmwareProfiles = [
    ["default", "日常 · 遥控与折叠联调", "遥控桥接下板 + 折叠角度环上板。已验证来源切换、D 档升降、急停、掉线撤销和重接管。"],
    ["integrated", "整车 · 航向与云台联调", "航向遥控下板 + 折叠角度环上板。当前组合仍禁用 Yaw，用于恢复现有整车基线。"],
    ["classic", "Classic · 基础上下板", "基础底盘下板配对基础上板。"],
    ["imu", "Classic · IMU 只读", "从下板 UART1 读取 BMI088 的采样和静止漂移。"],
    ["imu-rc", "Classic · 遥控与 IMU", "观察下板轮速和 IMU 反馈，HEAD branch=0。"],
    ["heading", "Classic · 航向闭环", "从下板 UART1 查看 HEAD 航向状态和四轮反馈。"],
    ["tune", "Classic · T/H/R 调参", "从下板 UART1 采集 TUNE，T、H、R 是动作测试命令。"],
    ["rate-step", "Classic · R 角速度阶跃", "从下板 UART1 采集角速度阶跃响应。"],
    ["gimbal", "Gimbal · 双轴位置回传", "上板在失能状态下读折叠与俯仰位置，经 CAN1 转给下板 UART1，观察 FOLD 和 PITCH。"],
    ["gimbal-angle", "Gimbal · 折叠角度环", "使用 f/u/x/! 控制。颈部升起、折叠、短时保持与停止失能已完成实板记录。"],
    ["neck-tune", "Gimbal · 颈部 PID 调参", "使用 p±/i±/d± 步进调整，? 查询，v 切换 9 通道 JustFloat。增益仅保存在上板 RAM。"],
    ["yaw-readonly", "Gimbal · Yaw 只读", "从下板 UART1 查看 YAW_READ，核对电机反馈和量程。"],
    ["yaw-axis", "Gimbal · Yaw 相对角单轴", "A 上档、B 中档且右杆回中后测试。构建、打包和主机回归已通过，实板动作待确认。"],
    ["gimbal-prefold", "Gimbal · 折叠前三轴协调", "俯仰先回水平、Yaw 回正，再许可颈部折叠。主机回归通过，实车待验证。"],
    ["gimbal-world", "Gimbal · 世界保持与枪口平移", "上板姿态回传、Yaw 世界航向保持和小陀螺枪口坐标平移。构建/回归通过，实车待验证。"],
    ["shoot", "Shoot · 上下板反馈观察", "下板 UART1 查看拨盘反馈，上板 UART1 查看摩擦轮反馈。"],
    ["remote", "Remote_Control · 遥控桥接", "遥控桥接下板配对折叠角度环上板，从下板 UART1 观察接管和回传。"]
  ];

  const defaultQuickCommands = [
    ["!", "! 急停"], ["x", "x 解除"], ["A", "A 联动"],
    ["C", "C 底盘"], ["G", "G 云台"], ["D", "D 拨盘"]
  ];
  const profileQuickCommands = {
    imu: [], gimbal: [], "yaw-readonly": [],
    "gimbal-angle": [["!", "! 急停"], ["x", "x 停止/复位"], ["f", "f 折叠"], ["u", "u 升起"]],
    "neck-tune": [
      ["!", "! 急停"], ["x", "x 解除"], ["f", "f 折叠"], ["u", "u 升起"],
      ["p+", "P +"], ["p-", "P −"], ["i+", "I +"], ["i-", "I −"],
      ["d+", "D +"], ["d-", "D −"], ["?", "? 查询"], ["v", "v 波形"]
    ],
    "yaw-axis": [["!", "! 急停"], ["x", "x 解除"]],
    shoot: [["!", "! 急停"], ["x", "x 解除"]]
  };

  const waveformPresets = {
    heading: ["HEAD.targetRate", "HEAD.yawRate", "HEAD.cmdRate"],
    tune: ["TUNE.tyaw", "TUNE.yaw", "TUNE.cyaw"],
    neck: ["FOLD_CTL.target", "FOLD_CTL.angle", "FOLD_CTL.velocity"],
    vofa: ["VOFA.target_deg", "VOFA.measured_deg", "VOFA.error_deg"],
    yaw: ["YAW.target_rad", "YAW.pos_rad", "YAW.body_rate"],
    imu: ["IMU.heading", "IMU.yawRate", "IMU.jitter_us"],
    gains: ["NECKPID.kp", "NECKPID.ki", "NECKPID.kd"]
  };
  const waveformColors = ["#92e4c1", "#f5c66d", "#aeb8ff"];
  const seededWaveformFields = [...new Set(Object.values(waveformPresets).flat())];

  const typeCategory = {
    SYS: "system", IMU: "system", ET08: "classic", DT7: "classic", LOWER: "classic",
    CLASSIC: "classic", HEAD: "classic", TUNE: "classic", FRAME: "classic",
    YAW: "gimbal", YAW_READ: "gimbal", ATT: "gimbal", FOLD: "gimbal",
    FOLD_CTL: "gimbal", FOLD_OBS: "gimbal", PITCH: "gimbal", NECKPID: "gimbal", UPPER: "gimbal",
    SHOOT: "shoot", FRIC: "shoot", FRICTION: "shoot", DISC: "shoot"
  };

  const endingValues = { "\\r\\n": "\r\n", "\\n": "\n", "\\r": "\r", "": "" };
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];

  function savedMode() {
    try {
      const value = localStorage.getItem("hero-home-mode");
      return value === "rm" ? "rm" : "general";
    } catch {
      return "general";
    }
  }

  const state = {
    mode: savedMode(),
    port: null,
    reader: null,
    readTask: null,
    reading: false,
    paused: false,
    lines: [],
    byteCount: 0,
    rxLines: 0,
    generalFilter: "all",
    rmFilter: "all",
    generalQuery: "",
    rmQuery: "",
    pending: "",
    flushTimer: 0,
    decoder: null,
    waveformPaused: false,
    waveformWindowMs: 30000,
    waveformSeries: new Map(),
    waveformFields: new Set(seededWaveformFields),
    waveformChannels: ["HEAD.targetRate", "HEAD.yawRate", "HEAD.cmdRate"],
    waveformFrame: 0,
    justFloatMode: false,
    justFloatBuffer: new Uint8Array()
  };

  const encoder = new TextEncoder();
  let toastTimer;

  function toast(message) {
    const node = $("#toast");
    node.textContent = message;
    node.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("show"), 2400);
  }

  function readOption(id) {
    return $(`#${id}`).value;
  }

  function selectedText(id) {
    return $(`#${id}`).selectedOptions[0].textContent;
  }

  function serialOptions() {
    return {
      baudRate: Number(readOption("baud")),
      dataBits: Number(readOption("dataBits")),
      stopBits: Number(readOption("stopBits")),
      parity: readOption("parity"),
      flowControl: readOption("flowControl")
    };
  }

  function updateConfigSummary() {
    const rows = [
      ["波特率", selectedText("baud")],
      ["数据位", selectedText("dataBits")],
      ["停止位", selectedText("stopBits")],
      ["校验", selectedText("parity")],
      ["流控", selectedText("flowControl")],
      ["发送结束符", selectedText("ending")]
    ];
    const summary = $("#configSummary");
    summary.replaceChildren();
    for (const [label, value] of rows) {
      const row = document.createElement("div");
      const term = document.createElement("dt");
      const detail = document.createElement("dd");
      term.textContent = label;
      detail.textContent = value;
      row.append(term, detail);
      summary.append(row);
    }
  }

  function setConnected(connected, label = "") {
    $("#led").classList.toggle("on", connected);
    $("#connectionState").textContent = connected ? label : "未连接";
    $("#connect").disabled = connected;
    $("#disconnect").disabled = !connected;
    $("#pause").disabled = !connected;
    for (const id of ["generalCommand", "generalSend", "rmCommand", "rmSend"]) $(`#${id}`).disabled = !connected;
    for (const button of $$(".quick")) button.disabled = !connected;
    for (const field of $$(".serial-option")) field.disabled = connected;
  }

  function switchMode(mode, remember = true) {
    state.mode = mode === "rm" ? "rm" : "general";
    $("#assistantMode").value = state.mode;
    for (const view of $$("[data-view]")) view.hidden = view.dataset.view !== state.mode;
    $("#modeSubtitle").textContent = state.mode === "rm" ? "RoboMaster · Classic / Gimbal / Shoot" : "通用串口收发";
    $("#modeDescription").textContent = state.mode === "rm" ? "状态分类、快捷命令与测试固件" : "适用于常规串口设备与文本协议";
    if (remember) {
      try { localStorage.setItem("hero-home-mode", state.mode); } catch { /* 当前访问仍可切换 */ }
    }
    renderVisible();
    if (state.mode === "rm") scheduleWaveformDraw();
  }

  function classify(line) {
    const match = line.match(/(?:^|\s)(YAW_READ|FOLD_CTL|FOLD_OBS|NECKPID|CLASSIC|FRICTION|SHOOT|UPPER|PITCH|FRAME|ET08|LOWER|HEAD|TUNE|FRIC|DISC|YAW|ATT|FOLD|DT7|IMU|SYS)\b/);
    const tag = match ? match[1] : "LOG";
    return { tag, category: typeCategory[tag] || "other" };
  }

  function fieldsOf(line) {
    const fields = {};
    for (const match of line.matchAll(/(?:^|\s)([A-Za-z][A-Za-z0-9_]*)=([^\s]+)/g)) fields[match[1]] = match[2];
    return fields;
  }

  function compactFields(fields, count = 6) {
    return Object.entries(fields).slice(0, count).map(([key, value]) => `${key}=${value}`).join("  ");
  }

  function updateCard(suffix, record, value, detail) {
    $(`#tag-${suffix}`).textContent = record.tag;
    $(`#value-${suffix}`).textContent = value || record.line.slice(0, 56);
    $(`#detail-${suffix}`).textContent = detail || compactFields(record.fields);
  }

  function updateSummary(record) {
    const fields = record.fields;
    if (record.category === "classic") {
      updateCard("classic", record, fields.source || fields.mode || fields.online || fields.branch, compactFields(fields, 5));
      if (record.tag === "HEAD" || record.tag === "TUNE") updateCard("heading", record, fields.heading || fields.targetHeading || fields.branch, compactFields(fields));
    } else if (record.category === "gimbal") {
      updateCard("gimbal", record, fields.angle || fields.measured || fields.phase || fields.online, compactFields(fields));
    } else if (record.category === "shoot") {
      updateCard("system", record, fields.rpm || fields.ready || fields.enabled, compactFields(fields));
    } else if (record.tag === "IMU" || record.tag === "SYS") {
      updateCard("system", record, fields.rate_hz || fields.rateHz || fields.heap_free || fields.freeHeap, compactFields(fields));
    }
  }

  function numericField(value) {
    if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(value)) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function refreshWaveformSelectors() {
    const fields = [...state.waveformFields].sort((a, b) => a.localeCompare(b));
    for (let index = 0; index < 3; index += 1) {
      const select = $(`#waveformChannel${index + 1}`);
      const current = state.waveformChannels[index];
      const options = document.createDocumentFragment();
      const off = document.createElement("option");
      off.value = "";
      off.textContent = "关闭";
      options.append(off);
      for (const field of fields) {
        const option = document.createElement("option");
        option.value = field;
        option.textContent = field;
        options.append(option);
      }
      select.replaceChildren(options);
      select.value = current;
    }
  }

  function setWaveformChannels(channels) {
    state.waveformChannels = [channels[0] || "", channels[1] || "", channels[2] || ""];
    for (const field of state.waveformChannels) if (field) state.waveformFields.add(field);
    refreshWaveformSelectors();
    scheduleWaveformDraw();
  }

  function recordWaveform(record) {
    if (state.waveformPaused || record.direction !== "rx") return;
    const added = [];
    let discovered = false;
    for (const [name, raw] of Object.entries(record.fields)) {
      const value = numericField(raw);
      if (value === null) continue;
      const key = `${record.tag}.${name}`;
      if (!state.waveformFields.has(key)) discovered = true;
      state.waveformFields.add(key);
      const points = state.waveformSeries.get(key) || [];
      points.push({ time: record.timestamp, value });
      while (points.length > 3600 || (points[0] && record.timestamp - points[0].time > 300000)) points.shift();
      state.waveformSeries.set(key, points);
      added.push(key);
    }
    if (added.length && readOption("waveformPreset") === "auto" && state.waveformChannels.every(field => !state.waveformSeries.has(field))) {
      setWaveformChannels(added.slice(0, 3));
    } else if (discovered) {
      refreshWaveformSelectors();
    }
    $("#waveformStatus").textContent = `${state.waveformFields.size} 个数值字段`;
    scheduleWaveformDraw();
  }

  function scheduleWaveformDraw() {
    if (state.waveformFrame) return;
    state.waveformFrame = requestAnimationFrame(() => {
      state.waveformFrame = 0;
      drawWaveform();
    });
  }

  function drawWaveform() {
    const canvas = $("#rmWaveform");
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = rect.width;
    const height = rect.height;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const context = canvas.getContext("2d");
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = "rgba(9, 16, 19, .72)";
    context.fillRect(0, 0, width, height);

    const padding = { left: 52, right: 14, top: 16, bottom: 28 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    const end = Date.now();
    const start = end - state.waveformWindowMs;
    const channels = state.waveformChannels.map((key, index) => ({ key, index,
      points: key ? (state.waveformSeries.get(key) || []).filter(point => point.time >= start) : []
    })).filter(channel => channel.key);
    const values = channels.flatMap(channel => channel.points.map(point => point.value));

    context.strokeStyle = "rgba(154, 171, 167, .16)";
    context.fillStyle = "rgba(154, 171, 167, .78)";
    context.font = "10px Cascadia Code, monospace";
    context.lineWidth = 1;
    for (let index = 0; index <= 5; index += 1) {
      const x = padding.left + plotWidth * index / 5;
      context.beginPath(); context.moveTo(x, padding.top); context.lineTo(x, padding.top + plotHeight); context.stroke();
      const seconds = Math.round((state.waveformWindowMs / 1000) * (index / 5 - 1));
      context.fillText(`${seconds}s`, x - 12, height - 9);
    }

    if (!values.length) {
      context.fillStyle = "rgba(154, 171, 167, .85)";
      context.font = "12px sans-serif";
      context.fillText("等待已选字段的数值遥测…", padding.left + 12, padding.top + plotHeight / 2);
      $("#waveformLegend").textContent = "可使用预设，或从三个通道中选择已识别的 TAG.field。";
      return;
    }

    let minimum = Math.min(...values);
    let maximum = Math.max(...values);
    if (minimum === maximum) {
      const margin = Math.max(Math.abs(minimum) * .1, 1);
      minimum -= margin;
      maximum += margin;
    } else {
      const margin = (maximum - minimum) * .08;
      minimum -= margin;
      maximum += margin;
    }
    for (let index = 0; index <= 4; index += 1) {
      const y = padding.top + plotHeight * index / 4;
      context.beginPath(); context.moveTo(padding.left, y); context.lineTo(padding.left + plotWidth, y); context.stroke();
      const label = maximum - (maximum - minimum) * index / 4;
      context.fillText(label.toPrecision(4), 4, y + 3);
    }

    const legend = [];
    for (const channel of channels) {
      if (!channel.points.length) continue;
      context.strokeStyle = waveformColors[channel.index];
      context.lineWidth = 1.6;
      context.beginPath();
      channel.points.forEach((point, pointIndex) => {
        const x = padding.left + (point.time - start) / state.waveformWindowMs * plotWidth;
        const y = padding.top + (maximum - point.value) / (maximum - minimum) * plotHeight;
        if (pointIndex === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      context.stroke();
      const latest = channel.points[channel.points.length - 1].value;
      legend.push(`${channel.key}=${Number(latest.toPrecision(6))}`);
    }
    $("#waveformLegend").textContent = legend.join("   |   ");
  }

  function clearWaveform() {
    state.waveformSeries.clear();
    $("#waveformStatus").textContent = "等待数值遥测";
    scheduleWaveformDraw();
  }

  function emptyLog(node, title, text) {
    const empty = document.createElement("div");
    empty.className = "empty";
    const content = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = title;
    content.append(strong, document.createTextNode(text));
    empty.append(content);
    node.append(empty);
  }

  function appendRows(node, records, mode) {
    const fragment = document.createDocumentFragment();
    for (const record of records) {
      const row = document.createElement("div");
      const time = document.createElement("span");
      const tag = document.createElement("span");
      const message = document.createElement("span");
      row.className = "row";
      time.className = "time";
      tag.className = "tag";
      message.className = "message";
      time.textContent = record.time;
      tag.textContent = mode === "general" ? record.direction.toUpperCase() : record.tag;
      if (record.direction === "tx") tag.classList.add("tx");
      if (/fault=(?!0(?:\s|$))/.test(record.line)) tag.classList.add("error");
      message.textContent = record.line;
      row.append(time, tag, message);
      fragment.append(row);
    }
    node.append(fragment);
    node.scrollTop = node.scrollHeight;
  }

  function renderGeneral() {
    const query = state.generalQuery;
    const records = state.lines.filter(record =>
      (state.generalFilter === "all" || record.direction === state.generalFilter) &&
      (!query || record.line.toLocaleLowerCase().includes(query))
    ).slice(-1200);
    const log = $("#generalLog");
    log.replaceChildren();
    if (records.length) appendRows(log, records, "general");
    else emptyLog(log, "连接任意串口设备", "接收与发送的数据会按时间显示，可搜索并保存日志。");
  }

  function renderRm() {
    const query = state.rmQuery;
    const records = state.lines.filter(record =>
      (state.rmFilter === "all" || record.category === state.rmFilter) &&
      (!query || record.line.toLocaleLowerCase().includes(query))
    ).slice(-1200);
    const log = $("#rmLog");
    log.replaceChildren();
    if (records.length) appendRows(log, records, "rm");
    else emptyLog(log, "连接 RoboMaster 调试串口", "状态数据会自动分类，也可以搜索、筛选和保存。");
  }

  function updateStats() {
    $("#generalStats").textContent = `${state.lines.length} 行 · ${state.byteCount.toLocaleString()} B`;
    $("#rmLineCount").textContent = `${state.rxLines} 行`;
    $("#rmByteCount").textContent = `${state.byteCount.toLocaleString()} B`;
    $("#save").disabled = state.lines.length === 0;
  }

  function renderVisible() {
    updateStats();
    if (state.paused) return;
    if (state.mode === "rm") renderRm();
    else renderGeneral();
  }

  function addRecord(line, direction = "rx") {
    const clean = line.replaceAll("\0", "").trimEnd();
    if (!clean) return;
    const info = direction === "rx" ? classify(clean) : { tag: "TX", category: "tx" };
    const record = {
      time: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
      timestamp: Date.now(),
      direction,
      tag: info.tag,
      category: info.category,
      line: clean,
      fields: direction === "rx" ? fieldsOf(clean) : {}
    };
    state.lines.push(record);
    if (state.lines.length > 5000) state.lines.shift();
    if (direction === "rx") {
      state.rxLines += 1;
      updateSummary(record);
      recordWaveform(record);
    }
    renderVisible();
  }

  function flushPending() {
    clearTimeout(state.flushTimer);
    state.flushTimer = 0;
    if (!state.pending) return;
    const text = state.pending;
    state.pending = "";
    addRecord(text, "rx");
  }

  function processIncoming(text) {
    state.pending += text;
    const lines = state.pending.split(/\r\n|\n|\r/);
    state.pending = lines.pop() || "";
    for (const line of lines) addRecord(line, "rx");
    clearTimeout(state.flushTimer);
    if (state.pending) state.flushTimer = setTimeout(flushPending, 160);
  }

  function recordJustFloat(values) {
    const names = ["target_deg", "measured_deg", "error_deg", "velocity_cmd", "actual_speed", "torque", "kp", "ki", "kd"];
    const fields = {};
    for (let index = 0; index < names.length; index += 1) fields[names[index]] = String(values[index]);
    recordWaveform({ direction: "rx", tag: "VOFA", fields, timestamp: Date.now() });
  }

  function processJustFloat(bytes) {
    const merged = new Uint8Array(state.justFloatBuffer.length + bytes.length);
    merged.set(state.justFloatBuffer);
    merged.set(bytes, state.justFloatBuffer.length);
    let buffer = merged;
    while (buffer.length >= 40) {
      let tail = -1;
      for (let index = 39; index < buffer.length; index += 1) {
        if (buffer[index - 3] === 0x00 && buffer[index - 2] === 0x00 && buffer[index - 1] === 0x80 && buffer[index] === 0x7f) {
          tail = index;
          break;
        }
      }
      if (tail < 39) break;
      const start = tail - 39;
      const view = new DataView(buffer.buffer, buffer.byteOffset + start, 36);
      const values = Array.from({ length: 9 }, (_, index) => view.getFloat32(index * 4, true));
      if (values.every(value => Number.isFinite(value) && Math.abs(value) < 1e8)) recordJustFloat(values);
      buffer = buffer.slice(tail + 1);
    }
    state.justFloatBuffer = buffer.length > 79 ? buffer.slice(-39) : buffer;
  }

  function setJustFloatMode(enabled) {
    state.justFloatMode = enabled;
    state.pending = "";
    state.justFloatBuffer = new Uint8Array();
    state.decoder = new TextDecoder();
    if (enabled) {
      $("#waveformPreset").value = "vofa";
      setWaveformChannels(waveformPresets.vofa);
      $("#waveformStatus").textContent = "JustFloat 9 通道接收中";
      toast("已切换到 JustFloat 波形解析");
    } else {
      $("#waveformStatus").textContent = `${state.waveformFields.size} 个数值字段`;
      toast("已恢复文本遥测解析");
    }
  }

  async function readSerial() {
    state.decoder = new TextDecoder();
    state.reader = state.port.readable.getReader();
    state.reading = true;
    let unexpected = false;
    try {
      while (state.reading) {
        const { value, done } = await state.reader.read();
        if (done) break;
        state.byteCount += value.byteLength;
        if (state.justFloatMode) processJustFloat(value);
        else processIncoming(state.decoder.decode(value, { stream: true }));
        updateStats();
      }
      unexpected = state.reading;
      if (!state.justFloatMode) {
        processIncoming(state.decoder.decode());
        flushPending();
      }
    } catch (error) {
      unexpected = state.reading;
      if (state.reading) toast(`串口读取失败：${error.message}`);
    } finally {
      state.reading = false;
      if (state.reader) {
        try { state.reader.releaseLock(); } catch { /* 已释放 */ }
        state.reader = null;
      }
      if (unexpected) {
        if (state.port) {
          try { await state.port.close(); } catch { /* 设备已经断开 */ }
        }
        state.port = null;
        setConnected(false);
      }
    }
  }

  async function connect() {
    if (!("serial" in navigator)) {
      toast("此浏览器没有 Web Serial，请使用支持该功能的 Chrome 或 Edge。");
      return;
    }
    try {
      state.port = await navigator.serial.requestPort();
      await state.port.open(serialOptions());
      const info = state.port.getInfo();
      const vendor = info.usbVendorId?.toString(16).padStart(4, "0");
      const product = info.usbProductId?.toString(16).padStart(4, "0");
      const name = vendor ? `USB ${vendor}:${product || "0000"}` : "串口已连接";
      setConnected(true, name);
      toast("串口已连接");
      state.readTask = readSerial();
    } catch (error) {
      state.port = null;
      if (error.name !== "NotFoundError") toast(`连接失败：${error.message}`);
    }
  }

  async function disconnect() {
    state.reading = false;
    clearTimeout(state.flushTimer);
    if (state.reader) {
      try { await state.reader.cancel(); } catch { /* 设备可能已断开 */ }
    }
    if (state.readTask) {
      try { await state.readTask; } catch { /* 读取错误已提示 */ }
      state.readTask = null;
    }
    flushPending();
    if (state.port) {
      try { await state.port.close(); } catch { /* 设备可能已断开 */ }
    }
    state.port = null;
    state.justFloatMode = false;
    state.justFloatBuffer = new Uint8Array();
    state.decoder = new TextDecoder();
    setConnected(false);
    toast("串口已断开");
  }

  async function send(value, input) {
    if (!state.port?.writable || value === "") return;
    const ending = endingValues[readOption("ending")] ?? "";
    let writer;
    try {
      writer = state.port.writable.getWriter();
      await writer.write(encoder.encode(value + ending));
      addRecord(value, "tx");
      if (readOption("target") === "neck-tune" && value.trim().toLowerCase() === "v") {
        if (state.justFloatMode) setTimeout(() => setJustFloatMode(false), 80);
        else setJustFloatMode(true);
      }
      if (input) input.value = "";
    } catch (error) {
      toast(`发送失败：${error.message}`);
    } finally {
      writer?.releaseLock();
    }
  }

  function sendFrom(id) {
    const input = $(`#${id}`);
    send(input.value, input);
  }

  function download() {
    const text = state.lines.map(record => `${record.time}\t${record.direction.toUpperCase()}\t${record.line}`).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    const prefix = state.mode === "rm" ? "robomaster-serial" : "serial";
    link.href = url;
    link.download = `${prefix}-${new Date().toISOString().replaceAll(":", "-")}.log`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function clearSummary() {
    const defaults = { classic: "ET08 / LOWER", heading: "HEAD / TUNE", gimbal: "FOLD / PITCH", system: "IMU / SHOOT / SYS" };
    for (const key of Object.keys(defaults)) {
      $(`#tag-${key}`).textContent = "—";
      $(`#value-${key}`).textContent = "等待数据";
      $(`#detail-${key}`).textContent = defaults[key];
    }
  }

  function clearLogs() {
    state.lines = [];
    state.byteCount = 0;
    state.rxLines = 0;
    state.pending = "";
    clearWaveform();
    clearSummary();
    renderGeneral();
    renderRm();
    updateStats();
  }

  function firmwareCommands() {
    const profile = readOption("target");
    const dual = readOption("boardMode") === "dual";
    const lower = readOption("lowerDapSerial").trim();
    const upper = readOption("upperDapSerial").trim();
    const validSerial = /^[A-Za-z0-9_-]+$/;
    const canUpload = !dual || (validSerial.test(lower) && validSerial.test(upper) && lower !== upper);
    const entry = dual ? "./flash dual" : "./flash";
    const selection = dual || profile !== "default" ? ` --profile ${profile}` : "";
    const build = `${entry} check${selection}`;
    const probes = dual && canUpload ? ` --lower-serial=${lower} --upper-serial=${upper}` : "";
    return { build, upload: canUpload ? `${entry}${selection}${probes}` : "" };
  }

  function updateCommands() {
    const { build, upload } = firmwareCommands();
    const dual = readOption("boardMode") === "dual";
    const [, , note] = firmwareProfiles.find(([value]) => value === readOption("target"));
    $("#dapSerials").hidden = !dual;
    $("#copyUpload").disabled = !upload;
    $("#commands").textContent = `编译与打包
${build}

烧录
${upload || "请填写两只不同的 DAP USB 序列号"}`;
    const wiring = dual ? "两只 DAP 的 SWD 分别接对应板卡。" : "DAP 的 SWD 和 UART1 接下板，两板 CAN1 相连。";
    $("#firmwareNote").textContent = `${wiring}${note}`;
    updateQuickCommands();
  }

  function updateQuickCommands() {
    const profile = readOption("target");
    const commands = Object.hasOwn(profileQuickCommands, profile) ? profileQuickCommands[profile] : defaultQuickCommands;
    const fragment = document.createDocumentFragment();
    for (const [value, label] of commands) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "filter quick";
      button.dataset.value = value;
      button.textContent = label;
      button.disabled = !state.port;
      button.addEventListener("click", () => send(value));
      fragment.append(button);
    }
    $("#quickCommands").replaceChildren(fragment);
  }

  function initFirmwareTargets() {
    const options = document.createDocumentFragment();
    for (const [value, label] of firmwareProfiles) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      options.append(option);
    }
    $("#target").replaceChildren(options);
    updateCommands();
  }

  async function copyCommand(uploadSelected) {
    const { build, upload } = firmwareCommands();
    const command = uploadSelected ? upload : build;
    if (!command) return;
    try {
      await navigator.clipboard.writeText(command);
      toast(uploadSelected ? "烧录命令已复制" : "编译命令已复制");
    } catch {
      toast("复制失败，请手动选择命令");
    }
  }

  $("#connect").addEventListener("click", connect);
  $("#disconnect").addEventListener("click", disconnect);
  $("#assistantMode").addEventListener("change", event => switchMode(event.target.value));
  for (const field of $$(".setup select")) field.addEventListener("change", updateConfigSummary);

  $("#generalSend").addEventListener("click", () => sendFrom("generalCommand"));
  $("#rmSend").addEventListener("click", () => sendFrom("rmCommand"));
  $("#generalCommand").addEventListener("keydown", event => { if (event.key === "Enter") sendFrom("generalCommand"); });
  $("#rmCommand").addEventListener("keydown", event => { if (event.key === "Enter") sendFrom("rmCommand"); });

  $("#clear").addEventListener("click", clearLogs);
  $("#save").addEventListener("click", download);
  $("#pause").addEventListener("click", event => {
    state.paused = !state.paused;
    event.currentTarget.textContent = state.paused ? "继续显示" : "暂停显示";
    if (!state.paused) renderVisible();
  });

  $("#generalSearch").addEventListener("input", event => { state.generalQuery = event.target.value.toLocaleLowerCase(); renderGeneral(); });
  $("#rmSearch").addEventListener("input", event => { state.rmQuery = event.target.value.toLocaleLowerCase(); renderRm(); });
  for (const button of $$("[data-general-filter]")) {
    button.addEventListener("click", () => {
      state.generalFilter = button.dataset.generalFilter;
      for (const item of $$("[data-general-filter]")) item.classList.toggle("active", item === button);
      renderGeneral();
    });
  }
  for (const button of $$("[data-rm-filter]")) {
    button.addEventListener("click", () => {
      state.rmFilter = button.dataset.rmFilter;
      for (const item of $$("[data-rm-filter]")) item.classList.toggle("active", item === button);
      renderRm();
    });
  }

  $("#boardMode").addEventListener("change", updateCommands);
  $("#lowerDapSerial").addEventListener("input", updateCommands);
  $("#upperDapSerial").addEventListener("input", updateCommands);
  $("#target").addEventListener("change", updateCommands);
  $("#copyBuild").addEventListener("click", () => copyCommand(false));
  $("#copyUpload").addEventListener("click", () => copyCommand(true));
  $("#waveformPreset").addEventListener("change", event => {
    if (event.target.value === "auto") {
      setWaveformChannels(["", "", ""]);
    } else {
      setWaveformChannels(waveformPresets[event.target.value]);
    }
  });
  $("#waveformWindow").addEventListener("change", event => {
    state.waveformWindowMs = Number(event.target.value) * 1000;
    scheduleWaveformDraw();
  });
  for (let index = 0; index < 3; index += 1) {
    $(`#waveformChannel${index + 1}`).addEventListener("change", event => {
      state.waveformChannels[index] = event.target.value;
      $("#waveformPreset").value = "auto";
      scheduleWaveformDraw();
    });
  }
  $("#waveformPause").addEventListener("click", event => {
    state.waveformPaused = !state.waveformPaused;
    event.currentTarget.textContent = state.waveformPaused ? "继续波形" : "暂停波形";
    $("#waveformStatus").textContent = state.waveformPaused ? "波形已暂停" : `${state.waveformFields.size} 个数值字段`;
  });
  $("#waveformClear").addEventListener("click", clearWaveform);
  window.addEventListener("resize", scheduleWaveformDraw);

  setConnected(false);
  updateConfigSummary();
  refreshWaveformSelectors();
  initFirmwareTargets();
  clearSummary();
  renderGeneral();
  renderRm();
  updateStats();
  switchMode(state.mode, false);
  scheduleWaveformDraw();
})();
