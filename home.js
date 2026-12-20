const search = document.querySelector(".site-search");
const query = search.querySelector("input");
const results = search.querySelector(".search-results");
const status = results.querySelector("[role='status']");
const list = results.querySelector("ul");
const entries = [...document.querySelectorAll("[data-search]")].map(card => {
  const title = card.querySelector("h2").textContent;
  const description = card.querySelector(".search-description").textContent;
  return {
    url: card.href,
    title,
    description,
    searchable: `${title} ${description} ${card.dataset.search}`.toLocaleLowerCase()
  };
});

async function loadCommitAnnouncement() {
  const message = document.querySelector("#commit-message");
  if (!message) return;
  try {
    const response = await fetch("https://api.github.com/repos/CZY-06/czy-06.github.io/commits?per_page=1", {
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" }
    });
    if (!response.ok) throw new Error("Commit unavailable");
    const commits = await response.json();
    const latest = commits[0]?.commit?.message?.trim();
    if (latest) message.textContent = latest;
  } catch {
    // 保留 HTML 中的最近提交说明，避免接口限流时公告变空。
  }
}

function renderSearch() {
  const words = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  results.hidden = words.length === 0;
  list.replaceChildren();
  if (!words.length) return;

  const matches = entries.filter(entry => words.every(word => entry.searchable.includes(word)));
  status.textContent = matches.length ? `找到 ${matches.length} 项` : "没有找到匹配的内容。";
  for (const entry of matches) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    const label = document.createElement("strong");
    const description = document.createElement("span");
    link.href = entry.url;
    label.textContent = entry.title;
    description.textContent = entry.description;
    link.append(label, description);
    item.append(link);
    list.append(item);
  }
}

query.addEventListener("input", renderSearch);
search.addEventListener("submit", event => {
  event.preventDefault();
  list.querySelector("a")?.click();
});
search.addEventListener("keydown", event => {
  if (event.key === "Escape" && !results.hidden) {
    query.value = "";
    renderSearch();
    query.focus();
  }
});
document.addEventListener("click", event => {
  if (!search.contains(event.target)) results.hidden = true;
});
query.addEventListener("focus", renderSearch);
loadCommitAnnouncement();
