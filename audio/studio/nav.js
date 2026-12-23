/* ---------- getting around: one bar, the same on every screen ----------
   Every screen but Home opens with the same bar, in the same place: the way here from Sacristan, as names.
     Sacristan › Game nights › Finish
   The last name is where you are (black). Each name before it goes back there (red, as everything you press), so
   Home is always the first name, and one step back is always the name just before this screen. The browser's Back
   button takes that same one step, never more, and stops at Home. The way is the way you came: the Inbox opened from
   a cartridge reads Sacristan › Game nights › Inbox, and goes back to Game nights.
   While leaving would lose something (a take being recorded, Finish running, a change being saved), a name says
   why instead of going. Every screen is in NAV_WAY: a screen with no way back fails test/nav.test.js. */

const NAV_HOME = "Sacristan";
const navTitle = () => (state.whole && WH.cart ? WH.cart.title : state.readings && RD.cart ? RD.cart.title : state.workouts && WK.cart ? WK.cart.title : DATA ? DATA.title : "");
const navOpen = () => !!(state.root && navTitle());   // a cartridge is open
const navEditing = () => state.screen === "workouts" && !$("wkEdit").classList.contains("hidden");
const navFromCart = () => WH.back === "whole" && state.whole;   // the Inbox, opened from a cartridge's page or its director's view

// Each screen's way here, after Sacristan: [name, how to go there] pairs, the last one this screen (no way to go).
const NAV_WAY = {
  library: () => [[navTitle(), navCart], ["Record"]],
  readings: () => [[navTitle(), navCart], ["Finish"]],
  whole: () => [[navTitle(), navCart], ["Record and finish"]],
  workouts: () => (navEditing() ? [[navTitle(), navCart], ["Edit the workouts"]] : [[navTitle()]]),
  setup: () => [[navTitle(), navCart], ["Set up the mic"]],
  record: () => [[navTitle(), navCart], [state.day ? state.day.title : W.step]],
  done: () => [[navTitle(), navCart], [state.day ? state.day.title : W.step]],
  director: () => (state.workouts ? [[navTitle(), navCart], ["Pictures"]] : [[navTitle()]]),   // the cartridge's own page (a workout cartridge's only page there is Pictures)
  organize: () => [["Organize my recordings"]],
  inbox: () => (navFromCart() ? [[navTitle(), navCart], ["Inbox"]] : [["Inbox"]]),
  newcart: () => (WH.afterNew === "inbox" ? [...NAV_WAY.inbox().slice(0, -1), ["Inbox", navInbox], ["Start a new cartridge"]] : [["Start a new cartridge"]]),
};
function navTrail(id = state.screen) { const way = NAV_WAY[id]; return way ? [[NAV_HOME, navHome], ...way()] : null; }

// Why leaving now would lose something, or "".
function navBusy() {
  if (dvDirty()) return "Save or cancel your edit before leaving.";
  if (eng.recording) return "A take is recording. Press Space to stop it first.";
  if ((WH && WH.running) || (RD && RD.running)) return "Finish is still running. Press Stop for now first; what's finished stays finished.";
  if (LS && LS.running) return "Still writing down the words. Press Stop for now first; what's written stays.";
  if (typeof OR !== "undefined" && OR.busy) return "Still working on your recordings. Press Stop first; what's done stays done.";
  if (typeof PIC !== "undefined" && PIC.busy) return "Still fetching the pictures. Press Stop first; the ones fetched stay.";
  if (dv.busy || whv.busy || rdv.busy) return "Still saving the last change. One moment.";
  if (state.busy) return "Sacristan is still working on this. Wait for it to finish.";
  return "";
}
// What leaving this screen puts down, wherever it goes.
function navLeave(to) {
  const from = state.screen;
  if (from === "record") { closeReview(); eng.stopPlay(); }
  if (from === "setup" && to !== "record") { eng.close(); state.session = null; state.pending = null; }   // the checks weren't finished: the next recording does them again
  if (to === "home") {
    // Home puts the studio down: the mic is closed (its light goes off) and the next recording starts with the checks.
    if (eng.stream) eng.close(); state.session = null; state.pending = null;
    WH.back = null; WH.afterNew = null;
  }
  if (from === "inbox") { for (const x of WH.inbox?.recs || []) x.stopPreview?.(); if (to !== "newcart") WH.back = null; }
  if (from === "newcart") { WH.afterNew = null; WH.pendingFiling = null; }
  closeFinished();
}
function navGo(to, open) {
  const why = navBusy(); if (why) { toast(why); return false; }
  navLeave(to); open(); return true;
}
function navHome() { return navGo("home", navHomeShown); }
// The cartridge's own page: how it's built, every piece in it, and its next step (a workout cartridge keeps its own).
function openCartPage() { return state.workouts ? showWorkouts() : openDirector(); }
function navCart() { return navGo("cart", openCartPage); }
function navInbox() { return navGo("inbox", () => { WH.afterNew = null; openInbox(); }); }
function navUp() { const t = navTrail(); if (t && t.length > 1) return t[t.length - 2][1](); return false; }

// Home, with the open cartridge one press away (Continue), and the rest of the Cartridges folder behind Open something else.
function navHomeShown() {
  show("home");
  $("cartPick").classList.add("hidden"); $("cartErr").classList.add("hidden");
  if (navOpen()) {
    $("cartTitle").textContent = navTitle();
    $("resumeBtn").textContent = `Continue “${navTitle()}”`; $("resumeBtn").classList.remove("hidden");
    $("resumeBtn").onclick = () => { if (!state.busy) navCart(); };
    $("startBtn").textContent = "Open something else";
  }
  orgStartMain(!navOpen());
  if (state.lib) homeCardsQuiet(state.lib); else if (typeof fdHome === "function") fdHome().catch(() => {});   // every cartridge, where it stands and its next step
  if (typeof whInboxButtons === "function") whInboxButtons();
}

// Home's start has one main button: Organize my recordings, unless setting up or carrying on comes first.
function orgStartMain(on) { const b = $("orgBtn"); if (b) b.classList.toggle("primary", !!on && $("setupHome").classList.contains("hidden") && $("resumeBtn").classList.contains("hidden")); }

// Draws this screen's bar. show() calls it; so does a screen that changes its own name or part.
function navPaint() {
  const el = state.screen && $(state.screen), bar = el && el.querySelector(".trail");
  if (!bar) return;
  bar.innerHTML = "";
  const t = navTrail() || [];
  t.forEach(([name, go], k) => {
    if (k) bar.append(Object.assign(document.createElement("span"), { className: "sep", textContent: "›" }));
    if (k === t.length - 1) { const b = document.createElement("b"); b.textContent = name; b.setAttribute("aria-current", "page"); b.title = name; bar.append(b); return; }
    const a = document.createElement("a"); a.className = "tr" + (go === navHome ? " home" : go === navCart ? " cart" : "") + (k === t.length - 2 ? " up" : "");
    a.textContent = name; a.href = "#"; a.title = k === 0 ? "Home" : `Back to ${name}`;
    a.onclick = (e) => { e.preventDefault(); go(); };
    bar.append(a);
  });
  shPaint();   // the rest of the header (shell.js)
}

/* ---------- the browser's Back button ----------
   History holds Home and, above it, one entry for "somewhere in Sacristan". Back from any screen pops to Home's
   entry: Sacristan takes the one step back along the bar instead, and puts the entry back unless that step was Home.
   So Back walks the bar one name at a time and stops at Home, and never leaves the page mid-work. */
function navShown(id) {
  navPaint();
  const inside = !!NAV_WAY[id], here = history.state && history.state.sacristan;
  try {
    if (inside && here !== "in") history.pushState({ sacristan: "in" }, "");
    else if (!here) history.replaceState({ sacristan: inside ? "in" : "home" }, "");
  } catch (e) { /* a page that can't keep history still works by the bar */ }
}
window.addEventListener("popstate", (e) => {
  const here = e.state && e.state.sacristan;
  if (!NAV_WAY[state.screen]) { if (here === "in") try { history.replaceState({ sacristan: "home" }, ""); } catch (x) {} return; }
  const why = navBusy();
  if (why) toast(why); else navUp();
  // Still somewhere inside (busy, or the step went to another screen inside): keep Back working from here.
  if (NAV_WAY[state.screen] && !(history.state && history.state.sacristan === "in")) try { history.pushState({ sacristan: "in" }, ""); } catch (x) {}
});

/* ---------- the quality report ----------
   It opens in its own tab, so it gets its own way back: a bar at its top that closes the tab, which leaves Sacristan
   where it was. Only the copy shown gets the bar; the file in Finished stays as it was written. */
async function navReport(bytes) {
  let html = new TextDecoder().decode(bytes);
  const bar = `<div style="position:sticky;top:0;margin:-32px -18px 24px;padding:12px 18px;background:#fff;border-bottom:1px solid #e3e3e3;font:600 15px/1.4 -apple-system,system-ui,sans-serif">` +
    `<a href="#" onclick="window.close();return false" style="color:#b3261e;text-decoration:none">‹ Back to Sacristan</a>` +
    `<span style="color:#777;font-weight:400"> · this report opened in its own tab; this closes it</span></div>`;
  const at = html.indexOf("</style>");
  html = at < 0 ? bar + html : html.slice(0, at + 8) + "\n" + bar + html.slice(at + 8);
  window.open(URL.createObjectURL(new Blob([html], { type: "text/html" })), "_blank");
}
