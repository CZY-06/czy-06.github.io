(() => {
  const assetRoot = new URL("WallPaper/web/", document.currentScript.src);
  const pages = {
    home: { label: "首页", id: "3812039068", title: "Gateway to the Unknown", scene: "mist" },
    notes: { label: "文章页", id: "3537016317", title: "富士山与河口湖" },
    articles: { label: "文章", id: "3537016317", title: "富士山与河口湖" },
    projects: { label: "项目", id: "3537016317", title: "富士山与河口湖" },
    about: { label: "关于", id: "3537016317", title: "富士山与河口湖" },
    serial: { label: "串口助手", id: "3660373677", title: "Spider-Man" }
  };
  const body = document.body;
  const page = body.dataset.appearance;
  const defaults = pages[page];
  const wallpaperKey = page === "home" ? "czy-blog-wallpaper" : `czy-blog-wallpaper:${page}`;
  const blurKey = `czy-blog-wallpaper-blur:${page}`;
  const motionKey = `czy-blog-wallpaper-motion:${page}`;
  const defaultBlur = 0;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const constrainedDevice = (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  const title = document.querySelector("#wallpaper-title");
  const buttons = new Map();
  const storedWallpaperId = readPreference(wallpaperKey);
  let initialWallpaperId = /^\d+$/.test(storedWallpaperId || "") ? storedWallpaperId : defaults.id;
  let selected = initialWallpaperId === defaults.id ? defaults : {
    id: initialWallpaperId, title: "已保存壁纸"
  };
  let pendingImage;
  let catalog;
  let activeImageLayer = 0;
  let transitionTimer;
  const warmedWallpapers = new Set();

  body.insertAdjacentHTML("beforeend", `
    <div class="wallpaper-stage" aria-hidden="true">
      <div class="wallpaper-image is-active"></div>
      <div class="wallpaper-image"></div>
      <video class="wallpaper-video" muted loop playsinline preload="auto"></video>
      <div class="wallpaper-mist"></div>
      <div class="wallpaper-shade"></div>
    </div>
    <button class="appearance-toggle" id="open-wallpapers" type="button" aria-haspopup="dialog" aria-controls="wallpaper-picker">
      <span aria-hidden="true">⚙</span> 设置
    </button>
    <dialog class="appearance-dialog" id="wallpaper-picker" aria-labelledby="picker-title">
      <header class="picker-header">
        <div>
          <h2 id="picker-title">外观设置</h2>
          <p>${defaults.label} · 外观单独保存</p>
        </div>
        <form method="dialog"><button class="close-button" type="submit" aria-label="关闭设置">×</button></form>
      </header>
      <div class="appearance-controls">
        <label class="motion-control"><input id="wallpaper-motion" type="checkbox"> 播放动态壁纸</label>
        <div class="blur-control">
          <label for="wallpaper-blur">背景模糊</label>
          <input id="wallpaper-blur" type="range" min="0" max="28" value="${defaultBlur}">
          <output for="wallpaper-blur" id="blur-value"></output>
        </div>
      </div>
      <fieldset class="wallpaper-filters">
        <legend>壁纸类型</legend>
        <label><input type="radio" name="wallpaper-filter" value="all" checked><span>全部</span></label>
        <label><input type="radio" name="wallpaper-filter" value="static"><span>静态</span></label>
        <label><input type="radio" name="wallpaper-filter" value="dynamic"><span>动态</span></label>
      </fieldset>
      <div class="wallpaper-grid" id="wallpaper-grid" aria-label="壁纸列表"></div>
      <footer class="picker-footer">
        <span id="wallpaper-status" role="status"></span>
        <button class="reset-button" id="reset-wallpaper" type="button">恢复本页默认</button>
      </footer>
    </dialog>
    <div class="navigation-cover" aria-hidden="true"></div>`);

  const picker = document.querySelector("#wallpaper-picker");
  const grid = document.querySelector("#wallpaper-grid");
  const status = document.querySelector("#wallpaper-status");
  const blur = document.querySelector("#wallpaper-blur");
  const blurValue = document.querySelector("#blur-value");
  const motion = document.querySelector("#wallpaper-motion");
  const filters = document.querySelector(".wallpaper-filters");
  const imageLayers = [...document.querySelectorAll(".wallpaper-image")];
  const video = document.querySelector(".wallpaper-video");
  video.muted = true;
  let currentVideo;
  let pickerOpening = false;

  imageLayers[0].style.backgroundImage = `url("${wallpaperPath(initialWallpaperId)}")`;

  function readPreference(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function savePreference(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      status.textContent = "已应用。当前浏览器未允许保存设置。";
    }
  }

  function applyBlur(value, remember) {
    blur.value = value;
    const amount = blur.valueAsNumber;
    blurValue.textContent = `${amount} px`;
    body.style.setProperty("--wallpaper-blur", `${amount}px`);
    body.dataset.wallpaperBlur = amount > 0 ? "on" : "off";
    if (remember) savePreference(blurKey, amount);
  }

  function wallpaperPath(id, thumbnail = false) {
    return new URL(`${id}${thumbnail ? "-thumb" : ""}.webp`, assetRoot).href;
  }

  function markWallpaperReady() {
    body.dataset.wallpaperReady = "true";
    const root = document.documentElement;
    if (root.dataset.navigationEntry === "true") {
      requestAnimationFrame(() => {
        root.dataset.navigationReady = "true";
        setTimeout(() => {
          delete root.dataset.navigationEntry;
          delete root.dataset.navigationReady;
        }, 260);
      });
    }
  }

  function prepareInitialWallpaper(id) {
    const image = new Image();
    image.decoding = "async";
    image.addEventListener("load", async () => {
      try { await image.decode(); } catch { /* load 已确认可用 */ }
      if (selected.id === id) markWallpaperReady();
    });
    image.addEventListener("error", () => {
      if (selected.id !== id) return;
      if (id !== defaults.id) {
        initialWallpaperId = defaults.id;
        selected = defaults;
        imageLayers[0].style.backgroundImage = `url("${wallpaperPath(defaults.id)}")`;
        savePreference(wallpaperKey, defaults.id);
        prepareInitialWallpaper(defaults.id);
      } else {
        markWallpaperReady();
      }
    });
    image.src = wallpaperPath(id);
  }

  function warmWallpaper(wallpaper) {
    if (warmedWallpapers.has(wallpaper.id)) return;
    warmedWallpapers.add(wallpaper.id);
    const image = new Image();
    image.decoding = "async";
    image.src = wallpaperPath(wallpaper.id);
  }

  function playVideo() {
    const source = currentVideo;
    if (!source || document.hidden || picker.open) return;
    video.play().catch(() => {
      if (source === currentVideo) {
        video.classList.remove("is-playing");
        body.dataset.motion = "off";
        if (!document.hidden) status.textContent = `${selected.title} · 视频暂未播放，显示静态底图`;
      }
    });
  }

  function updateMotion() {
    body.dataset.wallpaperId = selected.id;
    const nextVideo = motion.checked && selected.video &&
      new URL(`${selected.id}.webm`, assetRoot).href;
    body.dataset.motion = motion.checked && selected.scene === "mist" ? "mist" : "off";
    if (nextVideo && nextVideo === currentVideo && video.classList.contains("is-playing")) body.dataset.motion = "video";
    if (nextVideo === currentVideo) return;
    currentVideo = nextVideo;
    video.classList.remove("is-playing");
    if (nextVideo) {
      video.src = nextVideo;
      video.load();
    } else if (video.hasAttribute("src")) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  }

  function filterPicker() {
    const type = filters.querySelector(":checked").value;
    for (const button of buttons.values()) {
      button.hidden = type !== "all" && button.dataset.type !== type;
    }
  }

  function applyWallpaper(wallpaper, remember) {
    const url = wallpaperPath(wallpaper.id);
    const image = new Image();
    pendingImage = image;
    status.textContent = `正在加载 ${wallpaper.title}…`;
    image.addEventListener("load", async () => {
      if (pendingImage !== image) return;
      try {
        await image.decode();
      } catch {
        // load 事件已确认图片可用，旧浏览器可继续切换。
      }
      if (pendingImage !== image) return;
      selected = wallpaper;
      const previousLayer = imageLayers[activeImageLayer];
      const nextLayerIndex = activeImageLayer === 0 ? 1 : 0;
      const nextLayer = imageLayers[nextLayerIndex];
      nextLayer.style.backgroundImage = `url("${url}")`;
      nextLayer.getBoundingClientRect();
      previousLayer.classList.add("is-transitioning");
      nextLayer.classList.add("is-transitioning");
      nextLayer.classList.add("is-active");
      previousLayer.classList.remove("is-active");
      activeImageLayer = nextLayerIndex;
      markWallpaperReady();
      clearTimeout(transitionTimer);
      transitionTimer = setTimeout(() => {
        if (!previousLayer.classList.contains("is-active")) previousLayer.style.backgroundImage = "none";
        previousLayer.classList.remove("is-transitioning");
        nextLayer.classList.remove("is-transitioning");
      }, 650);
      updateMotion();
      if (title) title.textContent = wallpaper.title;
      status.textContent = `当前壁纸：${wallpaper.title}`;
      for (const [id, button] of buttons) {
        button.setAttribute("aria-pressed", String(id === selected.id));
      }
      if (remember) savePreference(wallpaperKey, wallpaper.id);
    });
    image.addEventListener("error", () => {
      if (pendingImage === image) status.textContent = "壁纸加载失败，请重新选择。";
    });
    image.src = url;
  }

  function populatePicker(wallpapers) {
    const choices = document.createDocumentFragment();
    for (const wallpaper of wallpapers) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wallpaper-card";
      button.dataset.type = wallpaper.video || wallpaper.scene ? "dynamic" : "static";
      button.setAttribute("aria-pressed", String(wallpaper.id === selected.id));
      button.addEventListener("click", () => applyWallpaper(wallpaper, true));
      button.addEventListener("pointerenter", () => warmWallpaper(wallpaper), { once: true });
      button.addEventListener("focus", () => warmWallpaper(wallpaper), { once: true });

      const thumbnail = document.createElement("img");
      thumbnail.src = wallpaperPath(wallpaper.id, true);
      thumbnail.alt = "";
      thumbnail.loading = "lazy";
      thumbnail.width = 280;
      thumbnail.height = 160;
      const info = document.createElement("div");
      info.className = "wallpaper-info";
      const label = document.createElement("span");
      label.textContent = wallpaper.title;
      info.append(label);
      const kind = document.createElement("span");
      kind.className = "wallpaper-kind";
      kind.textContent = button.dataset.type === "dynamic" ? "动态" : "静态";
      info.append(kind);
      button.append(thumbnail, info);
      buttons.set(wallpaper.id, button);
      choices.append(button);
    }
    grid.replaceChildren(choices);
    filterPicker();
  }

  function loadCatalog() {
    catalog ??= fetch(new URL("catalog.json", assetRoot), { cache: "no-cache" })
      .then(response => {
        if (!response.ok) throw new Error("Wallpaper catalog unavailable");
        return response.json();
      })
      .then(wallpapers => wallpapers.filter(wallpaper => !wallpaper.previewOnly && /^\d+$/.test(wallpaper.id)))
      .catch(error => {
        catalog = undefined;
        throw error;
      });
    return catalog;
  }

  async function openPicker() {
    if (picker.open || pickerOpening) return;
    pickerOpening = true;
    body.dataset.settingsOpen = "true";
    if (currentVideo) video.pause();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      picker.showModal();
    } finally {
      pickerOpening = false;
    }
    if (buttons.size > 0) return;
    status.textContent = "正在加载壁纸…";
    try {
      const wallpapers = await loadCatalog();
      if (buttons.size === 0) populatePicker(wallpapers);
      status.textContent = `当前壁纸：${selected.title}`;
    } catch {
      status.textContent = "壁纸列表加载失败。请通过本地 HTTP 服务或网站访问后重试。";
    }
  }

  document.querySelector("#open-wallpapers").addEventListener("click", openPicker);
  for (const button of document.querySelectorAll("[data-open-appearance]")) {
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", picker.id);
    button.addEventListener("click", openPicker);
  }
  picker.addEventListener("close", () => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      delete body.dataset.settingsOpen;
      if (currentVideo) playVideo();
    }));
  });

  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest("a[href]");
    if (!link || link.target || link.hasAttribute("download")) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname && url.search === location.search) return;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    event.preventDefault();
    try { sessionStorage.setItem("hero-page-transition", "1"); } catch { /* 继续跳转 */ }
    body.dataset.navigating = "true";
    setTimeout(() => location.assign(url.href), 150);
  }, { capture: true });
  window.addEventListener("pageshow", () => {
    delete body.dataset.navigating;
  });

  blur.addEventListener("input", () => applyBlur(blur.value, true));
  filters.addEventListener("change", filterPicker);
  motion.addEventListener("change", () => {
    updateMotion();
    savePreference(motionKey, motion.checked ? "on" : "off");
  });
  reducedMotion.addEventListener("change", () => {
    if (readPreference(motionKey) === null) {
      motion.checked = !reducedMotion.matches && !constrainedDevice;
      updateMotion();
    }
  });
  video.addEventListener("canplay", () => {
    if (currentVideo && video.currentSrc === currentVideo) playVideo();
  });
  video.addEventListener("playing", () => {
    if (!currentVideo || video.currentSrc !== currentVideo) return;
    video.classList.add("is-playing");
    body.dataset.motion = "video";
    status.textContent = `当前壁纸：${selected.title}`;
  });
  video.addEventListener("waiting", () => {
    if (currentVideo && video.classList.contains("is-playing")) {
      status.textContent = `${selected.title} · 视频正在缓冲`;
    }
  });
  video.addEventListener("error", () => {
    if (currentVideo && video.error) {
      video.classList.remove("is-playing");
      body.dataset.motion = "off";
      status.textContent = `${selected.title} · 视频加载失败，显示静态底图`;
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!currentVideo) return;
    if (document.hidden) video.pause();
    else playVideo();
  });
  document.querySelector("#reset-wallpaper").addEventListener("click", () => {
    applyBlur(defaultBlur, true);
    motion.checked = !reducedMotion.matches && !constrainedDevice;
    try {
      localStorage.removeItem(motionKey);
    } catch {
      // The setting still applies for this visit.
    }
    updateMotion();
    applyWallpaper(defaults, true);
  });

  const savedMotion = readPreference(motionKey);
  motion.checked = savedMotion === null ? !reducedMotion.matches && !constrainedDevice : savedMotion === "on";
  if (savedMotion === null && constrainedDevice) {
    status.textContent = "已根据设备性能默认使用静态背景，可在设置中开启动态效果。";
  }
  applyBlur(readPreference(blurKey) ?? defaultBlur, false);
  prepareInitialWallpaper(initialWallpaperId);
  updateMotion();
  if (initialWallpaperId !== defaults.id) {
    loadCatalog().then(wallpapers => {
      const saved = wallpapers.find(wallpaper => wallpaper.id === initialWallpaperId);
      if (selected.id !== initialWallpaperId) return;
      if (saved) {
        selected = saved;
        if (title) title.textContent = saved.title;
        status.textContent = `当前壁纸：${saved.title}`;
        updateMotion();
      } else {
        applyWallpaper(defaults, false);
        savePreference(wallpaperKey, defaults.id);
      }
    }).catch(() => {});
  }
})();
