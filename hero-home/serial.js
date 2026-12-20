(() => {
  const firmwareProfiles = [
    ["default", "日常 · 遥控与折叠联调", "遥控桥接下板配对折叠角度环上板，从下板 UART1 查看状态。"],
    ["integrated", "整车 · 航向与云台联调", "航向遥控下板配对折叠角度环上板。"],
    ["classic", "Classic · 基础上下板", "基础底盘下板配对基础上板。"],
    ["imu", "Classic · IMU 只读", "从下板 UART1 读取 BMI088 的采样和静止漂移。"],
    ["imu-rc", "Classic · 遥控与 IMU", "观察下板轮速和 IMU 反馈，HEAD branch=0。"],
    ["heading", "Classic · 航向闭环", "从下板 UART1 查看 HEAD 航向状态和四轮反馈。"],
    ["tune", "Classic · T/H/R 调参", "从下板 UART1 采集 TUNE，T、H、R 是动作测试命令。"],
    ["rate-step", "Classic · R 角速度阶跃", "从下板 UART1 采集角速度阶跃响应。"],
    ["gimbal", "Gimbal · 双轴位置回传", "上板在失能状态下读折叠与俯仰位置，经 CAN1 转给下板 UART1，观察 FOLD 和 PITCH。"],
    ["gimbal-angle", "Gimbal · 折叠角度环", "从下板 UART1 查看 FOLD_CTL。该方案使用当前工程的角度环标定。"],
    ["shoot", "Shoot · 上下板反馈观察", "下板 UART1 查看拨盘反馈，上板 UART1 查看摩擦轮反馈。"],
    ["remote", "Remote_Control · 遥控桥接", "遥控桥接下板配对折叠角度环上板，从下板 UART1 观察接管和回传。"]
  ];

  const typeCategory = {
    SYS: "system", IMU: "system", ET08: "classic", LOWER: "classic", CLASSIC: "classic",
    HEAD: "classic", TUNE: "classic", FOLD: "gimbal", FOLD_CTL: "gimbal", PITCH: "gimbal",
    UPPER: "gimbal", SHOOT: "shoot", FRICTION: "shoot"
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
    decoder: null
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
  }

  function classify(line) {
    const match = line.match(/(?:^|\s)(FOLD_CTL|CLASSIC|FRICTION|SHOOT|UPPER|PITCH|FOLD|ET08|LOWER|HEAD|TUNE|IMU|SYS)\b/);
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
        processIncoming(state.decoder.decode(value, { stream: true }));
        updateStats();
      }
      unexpected = state.reading;
      processIncoming(state.decoder.decode());
      flushPending();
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
  for (const button of $$(".quick")) button.addEventListener("click", () => send(button.dataset.value));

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

  setConnected(false);
  updateConfigSummary();
  initFirmwareTargets();
  clearSummary();
  renderGeneral();
  renderRm();
  updateStats();
  switchMode(state.mode, false);
})();
