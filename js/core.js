// ITC Hub. Classic scripts share one global scope; index.html loads them in this order: core, list, plan, home, views, brief, control, boot.
const SECTIONS = { now: "Now", meetings: "Meetings", outreach: "Outreach", personal: "Personal", later: "Everything else" };
const $ = (id) => document.getElementById(id);
let tasks = [], allTasks = [], col = null, addingUnder = null, showDone = {}, editingDate = null;
let ME = null, briefDocs = {};
const PEOPLE = ["Emmet", "Roman"], PERSON_VIEWS = ["list", "week", "month"];
let DB = null, handles = {}, lastBrief = null, allChecks = {}, briefOpen = {};
let canCtl = false, ctlJobs = [], ctlScheds = [], ctlBuilt = false, ASSETS = null;
let ui = {};
try { ui = JSON.parse(localStorage.getItem("hub-ui") || "{}"); } catch (e) { ui = {}; }
ui.sec = ui.sec || {}; ui.item = ui.item || {}; ui.view = ui.view || "home"; ui.pview = PERSON_VIEWS.includes(ui.pview) ? ui.pview : "list";
const startView = ui.view;
const saveUi = () => { try { localStorage.setItem("hub-ui", JSON.stringify(ui)); } catch (e) {} };

// Theme
const root = document.documentElement;
const sysDark = () => window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
const isDark = () => root.dataset.theme !== "light";
function paintThemeBtn() { $("theme").textContent = isDark() ? "Light mode" : "Dark mode"; }
if (ui.theme === "light" || ui.theme === "dark") root.dataset.theme = ui.theme;
$("theme").addEventListener("click", () => { const next = isDark() ? "light" : "dark"; root.dataset.theme = next; ui.theme = next; saveUi(); paintThemeBtn(); });
paintThemeBtn();
// Header menu: Light mode and Sign out
const menuBtn = $("menu-btn"), menuPop = $("menu-pop");
const closeMenu = () => { menuPop.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); };
menuBtn.addEventListener("click", (e) => { e.stopPropagation(); const open = menuPop.hidden; menuPop.hidden = !open; menuBtn.setAttribute("aria-expanded", String(open)); });
menuPop.addEventListener("click", (e) => { if (e.target.closest("button")) closeMenu(); });
document.addEventListener("click", (e) => { if (!menuPop.hidden && !e.target.closest("#menu")) closeMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menuPop.hidden) { closeMenu(); menuBtn.focus(); } });

const pad2 = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
// The hub's clock. window.HUB_NOW (an ISO time, set before this file loads) pins it, for previews and tests.
const now = () => (window.HUB_NOW ? new Date(window.HUB_NOW) : new Date());
const today = () => ymd(now());
const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return ymd(new Date(y, m - 1, d + n)); };
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
function fmtWhen(t) {
  if (!t.due) return t.time || "";
  const dt = parse(t.due);
  const diff = Math.round((dt - parse(today())) / 86400000);
  const s = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : dt.toLocaleDateString(undefined, { weekday: "short" }) + " " + (dt.getMonth() + 1) + "/" + dt.getDate();
  return t.time ? s + ", " + t.time : s;
}
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || "").localeCompare(b.createdAt || "");
const kids = (id) => tasks.filter((t) => t.parent === id).sort(byOrder);
const byId = (id) => tasks.find((t) => t.id === id);
const isOpen = (t) => (t.id in ui.item) ? ui.item[t.id] : t.section !== "later";
