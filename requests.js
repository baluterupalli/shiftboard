const mine = r => (r.status === "Waiting for colleague" && r.with === D.me.id) || (["Waiting for admin","Informed"].includes(r.status) && D.me.admin);
const nameOf = id => esc(D.all.find(t => t.id === id)?.name || id);

function requestsView() {
  return `<form id="leave" class="card leave"><h3>🌴 Inform leave or training</h3><p>No approval needed. The planner sees it in Approvals.</p><label>Type<select name="kind"><option>Leave</option><option>Training</option></select></label><label>From<input type="date" name="date" min="${D.today}" required></label>
  <label>To<input type="date" name="to" min="${D.today}" required></label><label>Note<input name="note"></label><button class="main">Inform the Planner</button></form>
  <form id="swap" class="card swap"><h3>🔁 Swap a shift</h3><label>Date<input type="date" name="date" min="${D.today}" required></label>
  <label>With<select name="other">${D.team.filter(t => t.id !== D.me.id).map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>
  <label>Note<input name="note"></label><button class="main">Send to colleague</button></form>` +
  `<form id="newpin" class="card pin"><h3>🔑 Change my password</h3><label>New password (up to 8 characters)<input name="newPin" type="password" maxlength="8" autocomplete="new-password" required></label><button class="main">Change password</button></form>`;
}

function approvalsView() {
  const btn = (r, a, label) => `<button data-key="${esc(r.key)}" data-answer="${a}">${label}</button>`;
  return `<h3>Active requests</h3>` + signupCards() + coverGroups() +
  (D.requests.filter(x => x.status !== "Informed").map((r,i) => {
    const swap = r.type === "swap";
    if (swap) return `<div class="row item swap"><div><span class="tag">🔁 Shift swap</span> <b>${esc(r.date)}</b>
    <p>${nameOf(r.from)}'s actual shift: ${chip(r.mine)}</p><p>Asking to swap with ${nameOf(r.with)}'s shift: ${chip(r.theirs)}</p>
    <p>After approval: ${nameOf(r.from)} works ${chip(r.theirs)}, ${nameOf(r.with)} works ${chip(r.mine)}</p><small>${esc(r.note)}</small><small class="status">${esc(r.status)}</small></div>
    ${mine(r) && r.status.startsWith("Waiting") ? btn(r,"yes",r.status === "Waiting for admin" ? "Approve" : "Accept") + btn(r,"no","Decline") : ""}${r.from === D.me.id && r.status.startsWith("Waiting") ? btn(r,"cancel","Cancel") : ""}</div>`;
    return `<div class="row item ${swap ? "swap" : "leave"}" style="animation-delay:${Math.min(i,10)*60}ms"><div><span class="tag">${swap ? "🔁 Shift swap" : "🌴 Leave"}</span>
    <b>${swap ? `${nameOf(r.from)} with ${nameOf(r.with)}` : nameOf(r.from)}</b><small>${esc(r.date)}${swap ? "" : " to " + esc(r.to)} ${esc(r.note)}</small><small class="status">${esc(r.status)}</small></div>
    ${mine(r) && r.status.startsWith("Waiting") ? btn(r,"yes",r.status === "Waiting for admin" ? "Approve" : "Accept") + btn(r,"no","Decline") : ""}${r.from === D.me.id && r.status.startsWith("Waiting") ? btn(r,"cancel","Cancel") : ""}</div>`; }).join("") || (D.requests.length || D.signups?.length ? "" : "<p>No active requests.</p>"));
}

async function send(action, data) {
  try {
    await api(action, data);
    if (action === "pin") { auth.pin = data.newPin; localStorage.setItem("sb", JSON.stringify(auth)); }
    await load();
    $("#msg").textContent = "Done";
  } catch (e) { fail(e); }
}

function bindRequests() {
  for (const [id, action, type] of [["leave","request","leave"],["swap","request","swap"],["newpin","pin"]])
    if ($("#"+id)) $("#"+id).onsubmit = e => { e.preventDefault(); e.submitter.disabled = true; send(action, {type, ...Object.fromEntries(new FormData(e.target))}); };
  document.querySelectorAll(".cover").forEach(card => {
    recount(card);
    card.oninput = card.onchange = () => recount(card);
    card.querySelector("[data-cover]").onclick = e => {
      const items = [...card.querySelectorAll("[data-k]")].map(i => [i, i.value.trim().toUpperCase()]).filter(([i,c]) => c !== i.dataset.old)
        .map(([i,c]) => [i.dataset.k.slice(0,10), i.dataset.k.slice(11), c]);
      if (confirm(items.length ? `Save ${items.length} shift change(s)?` : "Close this leave without changing any shift?"))
        send("cover", {keys: e.target.dataset.cover.split(","), items});
    };
  });
  document.querySelectorAll("[data-signup]").forEach(b => b.onclick = () => { b.disabled = true; send("signup", {member: b.dataset.signup, approve: !!b.dataset.ok}); });
  document.querySelectorAll("[data-answer]").forEach(b => b.onclick = () => { b.disabled = true; send("respond", {...b.dataset}); });
}

function signupCards() {
  return (D.signups || []).map(w => `<div class="row item pin"><div><span class="tag">👤 New user</span> <b>${esc(w.name)}</b><small>Employee number ${esc(w.id)}</small></div>
  <button data-signup="${esc(w.id)}" data-ok="1">Approve</button><button data-signup="${esc(w.id)}">Reject</button></div>`).join("");
}
// Leave and training with overlapping dates share one card
function coverGroups() {
  const groups = [];
  D.requests.filter(r => r.status === "Informed").sort((x,y) => x.date.localeCompare(y.date)).forEach(r => {
    const g = groups.at(-1);
    if (g && r.date <= g.to) { g.list.push(r); if (r.to > g.to) g.to = r.to; } else groups.push({to:r.to, list:[r]});
  });
  return groups.map(g => coverCard(g.list)).join("");
}
function coverCard(list) {
  const days = [...new Set(list.flatMap(r => r.days))].sort(), grid = Object.assign({}, ...list.map(r => r.grid));
  const away = [...new Set(list.map(r => r.from))];
  const input = (d, id, name) => `<td><input maxlength="5" data-k="${esc(d+"_"+id)}" data-old="${esc(grid[d+"_"+id])}" value="${esc(grid[d+"_"+id])}" aria-label="${esc(name+" "+d)}"></td>`;
  const cell = (d, id) => {
    const r = list.find(x => x.from === id && d >= x.date && d <= x.to);
    if (!r) return input(d, id, nameOf(id));
    const code = r.type === "training" ? "T" : "L", was = r.was[r.days.indexOf(d)] || "";
    return `<td><small>${esc(was || "–")}</small><select data-k="${esc(d+"_"+id)}" data-old="${esc(grid[d+"_"+id])}" aria-label="${esc(d)}"><option value="${code}">✓ ${code === "T" ? "Training" : "Leave"}</option><option value="${esc(was)}">✗ Not given</option></select></td>`;
  };
  return `<div class="cover leave"><span class="tag">Cover: ${list.length} request(s)</span>
  ${list.map(r => `<p><b>${nameOf(r.from)}</b> ${esc(r.type)} ${esc(r.date)} to ${esc(r.to)} ${esc(r.note)}</p>`).join("")}
  <div class="scroll"><table><tr><th>Name</th>${days.map(d => `<th>${esc(d.slice(5))}</th>`).join("")}</tr>` +
  away.map(id => `<tr><th>${nameOf(id)} (away)</th>${days.map(d => cell(d, id)).join("")}</tr>`).join("") +
  D.team.filter(t => !away.includes(t.id)).map(t => `<tr><th>${esc(t.name)}</th>${days.map(d => input(d, t.id, t.name)).join("")}</tr>`).join("") +
  sumRows(days, "", sumBlank) + `</table></div><button class="main" data-cover="${esc(list.map(r => r.key).join())}">Save cover plan</button></div>`;
}
