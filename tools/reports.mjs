// Reader reports waiting in the private store.
// node --env-file=.env.local tools/reports.mjs           list waiting reports, with names
// node --env-file=.env.local tools/reports.mjs filed     list the ones already turned into issues
// node --env-file=.env.local tools/reports.mjs discard ID
// node tools/reports.mjs file                            open a GitHub issue for each (run by .github/workflows/reports.yml)
const SITE = process.env.REPORTS_SITE || "https://history-of-the-globe.vercel.app", KEY = process.env.REPORTS_KEY, REPO = process.env.GITHUB_REPOSITORY || "tristanbower/history-globe", [cmd = "list", id] = process.argv.slice(2);
if (!KEY) { console.error("REPORTS_KEY is not set."); process.exit(1); }
const call = async (url, opt = {}, token = KEY) => { const r = await fetch(url, { ...opt, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...opt.headers } }); if (!r.ok) throw new Error(`${opt.method || "GET"} ${new URL(url).pathname}: ${r.status} ${await r.text()}`); return r.json(); };
const api = `${SITE}/api/report`;

// Visitors typed this text and the issue is public: escape markdown, and break @mentions and #links.
export const safe = s => String(s || "").replace(/[\\`*_[\]<>~|!]/g, "\\$&").replace(/[@#]/g, "$&\u200b");
const quote = s => safe(s).split("\n").map(l => `> ${l}`).join("\n");
export const issue = r => ({
  title: `Reader report: ${safe(r.subject || r.wrong.split("\n")[0]).replace(/\\/g, "").slice(0, 90)}${r.year ? ` (${safe(r.year)})` : ""}`,
  body: `**What is wrong**\n${quote(r.wrong)}\n\n**Suggested fix**\n${r.fix ? quote(r.fix) : "None given."}\n\n**About:** ${safe(r.subject) || "not given"}\n**Year:** ${safe(r.year) || "not given"}\n${r.view ? `**What they were looking at:** ${SITE}/${r.view}\n` : ""}\nSent ${r.at} from the form on the site. The quoted text was typed by a visitor and has not been checked.${r.name ? " They left a name, kept private: run `tools/reports.mjs filed`." : ""}\nReport ${r.id}`,
  labels: ["reader report"], assignees: [REPO.split("/")[0]],
});

if (cmd === "discard") { await call(`${api}?id=${encodeURIComponent(id)}&discard=1`, { method: "DELETE" }); console.log("Discarded", id); }
else {
  const { reports, hasMore } = await call(cmd === "filed" ? `${api}?box=filed` : api);
  if (cmd === "file") for (const r of reports) { const i = await call(`https://api.github.com/repos/${REPO}/issues`, { method: "POST", body: JSON.stringify(issue(r)) }, process.env.GITHUB_TOKEN); await call(`${api}?id=${r.id}&issue=${i.number}`, { method: "DELETE" }); console.log(`Report ${r.id} is now issue ${i.number}`); }
  else if (cmd === "preview") for (const r of reports) { const i = issue(r); console.log(`${i.title}\n${i.body}\n`); }
  else for (const r of reports) console.log(`${r.id}${r.issue ? `  issue ${r.issue}` : ""}\n  From:  ${r.name || "no name"}\n  About: ${r.subject || "-"}  ${r.year}\n  Wrong: ${r.wrong}\n  Fix:   ${r.fix || "-"}\n${r.view ? `  View:  ${SITE}/${r.view}\n` : ""}`);
  console.log(`${reports.length} report${reports.length === 1 ? "" : "s"}${hasMore ? ", more waiting" : ""}.`);
}
