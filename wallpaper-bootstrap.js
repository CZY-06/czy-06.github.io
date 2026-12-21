(() => {
  const path = location.pathname.replace(/\/index\.html$/, "/");
  let page = "home";
  if (/\/hero-home\/$/.test(path)) page = "serial";
  else if (/\/projects\/$/.test(path)) page = "projects";
  else if (/\/about\/$/.test(path)) page = "about";
  else if (/\/articles\/$/.test(path)) page = "articles";
  else if (/\/articles\/[^/]+\/$/.test(path) || /\/notes\//.test(path)) page = "notes";

  const defaults = {
    home: "3812039068", notes: "3537016317", articles: "3537016317",
    projects: "3537016317", about: "3537016317", serial: "3660373677"
  };
  const wallpaperKey = page === "home" ? "czy-blog-wallpaper" : `czy-blog-wallpaper:${page}`;
  const blurKey = `czy-blog-wallpaper-blur:${page}`;
  document.documentElement.style.backgroundColor = "#161923";
  document.documentElement.style.colorScheme = "dark";
  try {
    const saved = localStorage.getItem(wallpaperKey);
    const id = /^\d+$/.test(saved || "") ? saved : defaults[page];
    const url = new URL(`/WallPaper/web/${id}.webp`, location.origin).href;
    document.documentElement.style.setProperty("--initial-wallpaper", `url("${url}")`);
    document.documentElement.style.backgroundImage = `url("${url}")`;
    document.documentElement.style.backgroundPosition = "center";
    document.documentElement.style.backgroundSize = "cover";
    document.documentElement.style.backgroundRepeat = "no-repeat";
    document.documentElement.style.backgroundAttachment = "fixed";
    document.documentElement.dataset.initialWallpaperId = id;
    const blur = Number(localStorage.getItem(blurKey));
    if (Number.isFinite(blur) && blur >= 0 && blur <= 28) {
      document.documentElement.style.setProperty("--initial-wallpaper-blur", `${blur}px`);
    }
  } catch {
    // 本地存储不可用时由各页默认背景接管。
  }
})();
