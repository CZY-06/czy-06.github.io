(() => {
  const path = location.pathname.replace(/\/index\.html$/, "/");
  let page = "home";
  if (/\/hero-home\/$/.test(path)) page = "serial";
  else if (/\/projects\/$/.test(path)) page = "projects";
  else if (/\/about\/$/.test(path)) page = "about";
  else if (/\/articles\/$/.test(path)) page = "articles";
  else if (/\/articles\/[^/]+\/$/.test(path) || /\/notes\//.test(path)) page = "notes";

  const wallpaperKey = page === "home" ? "czy-blog-wallpaper" : `czy-blog-wallpaper:${page}`;
  const blurKey = `czy-blog-wallpaper-blur:${page}`;
  try {
    const id = localStorage.getItem(wallpaperKey);
    if (/^\d+$/.test(id || "")) {
      const url = new URL(`/WallPaper/web/${id}.webp`, location.origin).href;
      document.documentElement.style.setProperty("--initial-wallpaper", `url("${url}")`);
      document.documentElement.dataset.initialWallpaperId = id;
    }
    const blur = Number(localStorage.getItem(blurKey));
    if (Number.isFinite(blur) && blur >= 0 && blur <= 28) {
      document.documentElement.style.setProperty("--initial-wallpaper-blur", `${blur}px`);
    }
  } catch {
    // 本地存储不可用时由各页默认背景接管。
  }
})();
