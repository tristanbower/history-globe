// "Report a mistake" form. Sends to /api/report; nobody needs an account.
const REPO = "https://github.com/tristanbower/history-globe", KEYS = ["wrong", "subject", "year", "fix", "name"];
let draft = null; // survives closing the dialog by accident

/** about: { subject, year } to prefill. ui: the UI instance, app: the app */
export function openReport(ui, app, about = {}, yearText = "") {
  const w = ui.open(`<h2 id="rpt">Report a mistake</h2><p>Wrong date, wrong border, someone missing? Tell us. You do not need an account.</p>
  <form class="report" novalidate>
    <label for="r-wrong">What is wrong?</label><textarea id="r-wrong" name="wrong" rows="4" maxlength="2000" required aria-describedby="r-err"></textarea><p class="err" id="r-err" hidden>Please say what is wrong.</p>
    <div class="two"><div><label for="r-subject">Empire, people or event</label><input id="r-subject" name="subject" maxlength="160" list="r-names" autocomplete="off"><datalist id="r-names"></datalist></div>
    <div><label for="r-year">Year</label><input id="r-year" name="year" maxlength="40" autocomplete="off"></div></div>
    <label for="r-fix">What should it say? <small>optional</small></label><textarea id="r-fix" name="fix" rows="3" maxlength="2000"></textarea>
    <label for="r-name">Your name <small>optional</small></label><input id="r-name" name="name" maxlength="80" autocomplete="given-name" aria-describedby="r-note">
    <p class="note" id="r-note">Your name is only seen by the people who run the globe. The rest goes on the project’s public to-do list.</p>
    <div class="hp" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>
    <div class="acts"><button class="pb" type="submit">Send report</button></div><div class="status" role="status"></div>
  </form>`);
  const f = w.querySelector("form"), E = f.elements, st = f.querySelector(".status"), btn = f.querySelector("[type=submit]"), err = f.querySelector("#r-err");
  const names = [...app.data.empires, ...app.data.peoples].map(o => o.name).concat(app.data.events.map(e => e.title), (app.WONDERS || []).map(x => x.name));
  f.querySelector("datalist").append(...[...new Set(names)].map(n => Object.assign(document.createElement("option"), { value: n })));
  const start = { subject: about.subject || "", year: yearText }; for (const k of KEYS) E[k].value = start[k] || draft?.[k] || "";
  if (draft?.wrong && !about.subject) { E.subject.value = draft.subject; E.year.value = draft.year; }
  const view = new URL(app.link()).hash, values = () => Object.fromEntries(KEYS.map(k => [k, E[k].value.trim()]));
  f.oninput = () => { draft = values(); if (draft.wrong) { err.hidden = true; E.wrong.removeAttribute("aria-invalid"); } };
  f.onkeydown = e => { if (e.key === "Escape") { e.stopPropagation(); ui.close(); } };
  E.wrong.focus({ preventScroll: true });
  f.onsubmit = async e => {
    e.preventDefault(); if (btn.disabled) return; const v = values();
    if (v.wrong.length < 3) { err.hidden = false; E.wrong.setAttribute("aria-invalid", "true"); E.wrong.focus(); return; }
    btn.disabled = true; btn.textContent = "Sending…"; st.textContent = "";
    let why = "Check your connection and try again.";
    try {
      const r = await fetch("/api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...v, view, website: E.website.value }), signal: AbortSignal.timeout(20000) });
      if (r.ok) { draft = null; return sent(ui, app, v.name); }
      why = (await r.json().catch(() => ({}))).error || why;
    } catch { /* offline or timed out: keep the default message */ }
    btn.disabled = false; btn.textContent = "Send report";
    const body = `What is wrong\n${v.wrong}\n\nAbout: ${v.subject}\nYear: ${v.year}\n\nSuggested fix\n${v.fix}`;
    st.innerHTML = `<b>That did not send.</b> <span></span> Your text is still here. If it keeps failing, <a target="_blank" rel="noopener">post it on GitHub</a> (needs a free account).`;
    st.querySelector("span").textContent = why; st.querySelector("a").href = `${REPO}/issues/new?title=${encodeURIComponent(`Mistake: ${v.subject || v.wrong.slice(0, 60)}`)}&body=${encodeURIComponent(body.slice(0, 5000))}`;
  };
}

function sent(ui, app, name) {
  const w = ui.open(`<h2>Report sent</h2><p role="status"></p><div class="acts sent"><button class="pb" data-r="b">Back to the globe</button><button class="pb lt" data-r="a" style="color:var(--gold)">Report another</button></div>`);
  w.querySelector("[role=status]").textContent = `Thank you${name ? `, ${name}` : ""}. It is saved and waiting for review.`;
  w.querySelector("[data-r=b]").onclick = () => ui.close(); w.querySelector("[data-r=a]").onclick = () => openReport(ui, app, {}, ""); w.querySelector("[data-r=b]").focus();
}
