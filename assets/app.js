import {
  buildFilterParams,
  matchesQuery,
  nextThemeState,
  readFilterParams,
} from "./status-core.js";

const THEME_KEY = "status-theme";
const themeMeta = document.querySelector('meta[name="color-scheme"]');
const themeToggle = document.querySelector("[data-theme-toggle]");
const themeLabel = document.querySelector("[data-theme-label]");
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

const readStoredTheme = () => {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
};

if (themeToggle && themeMeta && themeLabel) {
  let storedTheme = readStoredTheme();
  const systemTheme = () => (darkQuery.matches ? "dark" : "light");

  const applyStoredTheme = () => {
    if (storedTheme) {
      themeMeta.content = storedTheme;
      document.documentElement.dataset.theme = storedTheme;
    } else {
      themeMeta.content = "light dark";
      delete document.documentElement.dataset.theme;
    }
  };

  const reflectTheme = () => {
    const rendered = storedTheme ?? systemTheme();
    const state = nextThemeState(rendered, systemTheme());
    themeToggle.dataset.nextTheme = state.target;
    themeToggle.setAttribute("aria-label", `Switch to ${state.target} theme`);
    themeToggle.title = `Switch to ${state.target} theme`;
    themeLabel.textContent = state.target === "dark" ? "Dark" : "Light";
  };

  themeToggle.addEventListener("click", () => {
    const state = nextThemeState(storedTheme ?? systemTheme(), systemTheme());
    storedTheme = state.stored;
    try {
      if (storedTheme) localStorage.setItem(THEME_KEY, storedTheme);
      else localStorage.removeItem(THEME_KEY);
    } catch {
      // The theme still switches for this page view when storage is unavailable.
    }
    applyStoredTheme();
    reflectTheme();
  });

  darkQuery.addEventListener("change", reflectTheme);
  window.addEventListener("storage", (event) => {
    if (event.key !== THEME_KEY) return;
    storedTheme = readStoredTheme();
    applyStoredTheme();
    reflectTheme();
  });

  applyStoredTheme();
  reflectTheme();
}

const controls = document.querySelector("[data-feature-filters]");
if (controls) {
  const rows = [...document.querySelectorAll("[data-feature-row]")];
  const sections = [...document.querySelectorAll("[data-category-section]")];
  const trackSections = [...document.querySelectorAll("[data-track-section]")];
  const searchInput = document.querySelector("#feature-search");
  const statusButtons = [...document.querySelectorAll("[data-status-filter]")];
  const milestoneFilter = document.querySelector("#milestone-filter");
  const resultCount = document.querySelector("#result-count");
  const emptyState = document.querySelector("#feature-empty");
  const resetButtons = [...document.querySelectorAll("[data-reset-filters]")];
  const total = rows.length;
  let activeStatus = "all";
  let activeMilestone = "all";
  const validStatuses = statusButtons.map((button) => button.dataset.statusFilter);
  const validMilestones = milestoneFilter
    ? [...milestoneFilter.options].map((option) => option.value)
    : ["all"];

  const plural = (count) => `${count} ${count === 1 ? "feature" : "features"}`;

  const setStatus = (status) => {
    activeStatus = status;
    for (const button of statusButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.statusFilter === status));
    }
  };

  const setMilestone = (milestone) => {
    activeMilestone = milestone;
    if (milestoneFilter) milestoneFilter.value = milestone;
  };

  const initial = readFilterParams(window.location.search, { validStatuses, validMilestones });
  searchInput.value = initial.query;
  setStatus(initial.status);
  setMilestone(initial.milestone);

  const applyFilters = ({ preserveHash = false } = {}) => {
    const query = searchInput.value;
    const visibleRows = new Set();

    for (const row of rows) {
      const matchesMilestone =
        activeMilestone === "all" ||
        (activeMilestone === "released"
          ? row.dataset.available === "true"
          : row.dataset.milestone === activeMilestone);
      const visible =
        (activeStatus === "all" || row.dataset.status === activeStatus) &&
        matchesMilestone &&
        matchesQuery(row.dataset.search ?? "", query);
      row.hidden = !visible;
      if (visible) visibleRows.add(row);
    }

    for (const section of sections) {
      const sectionRows = [...section.querySelectorAll("[data-feature-row]")];
      section.hidden = !sectionRows.some((row) => visibleRows.has(row));
    }

    for (const track of trackSections) {
      const trackCategories = [...track.querySelectorAll("[data-category-section]")];
      track.hidden = !trackCategories.some((section) => !section.hidden);
    }

    const visibleCount = visibleRows.size;
    resultCount.textContent =
      visibleCount === total ? plural(total) : `${visibleCount} of ${total} features`;
    emptyState.hidden = visibleCount !== 0;

    const isFiltered = activeStatus !== "all" || activeMilestone !== "all" || query.trim() !== "";
    for (const button of resetButtons) button.hidden = !isFiltered;

    const params = buildFilterParams({
      query,
      status: activeStatus,
      milestone: activeMilestone,
    });
    const hash = preserveHash ? window.location.hash : "";
    const nextUrl = `${window.location.pathname}${params ? `?${params}` : ""}${hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) window.history.replaceState(null, "", nextUrl);
  };

  searchInput.addEventListener("input", applyFilters);

  if (milestoneFilter) {
    milestoneFilter.addEventListener("change", () => {
      setMilestone(milestoneFilter.value);
      applyFilters();
    });
  }

  for (const button of statusButtons) {
    button.addEventListener("click", () => {
      setStatus(button.dataset.statusFilter);
      applyFilters();
    });
  }

  for (const button of resetButtons) {
    button.addEventListener("click", () => {
      searchInput.value = "";
      setStatus("all");
      setMilestone("all");
      applyFilters();
      searchInput.focus();
    });
  }

  for (const link of document.querySelectorAll("[data-feature-link]")) {
    link.addEventListener("click", () => {
      const row = document.getElementById(`feature-${link.dataset.featureLink}`);
      if (!row || !row.hidden) return;
      searchInput.value = "";
      setStatus("all");
      setMilestone("all");
      applyFilters();
    });
  }

  for (const button of document.querySelectorAll("[data-milestone-jump]")) {
    button.addEventListener("click", () => {
      searchInput.value = "";
      setStatus("all");
      setMilestone(button.dataset.milestoneJump);
      applyFilters();
      document.querySelector("#features")?.scrollIntoView({ block: "start" });
      milestoneFilter?.focus({ preventScroll: true });
    });
  }

  applyFilters({ preserveHash: true });
}
