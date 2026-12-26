(() => {
  document.documentElement.classList.add("js");
  const KEY = "status-theme";
  let stored = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    return;
  }
  if (stored !== "light" && stored !== "dark") return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = stored;
  document.documentElement.dataset.theme = stored;
})();
