const mine = r => (r.status === "Waiting for colleague" && r.with === D.me.id) || (["Waiting for admin","Informed"].includes(r.status) && D.me.admin);
const nameOf = id => esc(D.team.find(t => t.id === id)?.name || id);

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
  return `<h3>Active requests</h3>` +
  (D.requests.map((r,i) => { if (r.status === "Informed") return coverCard(r);
    const swap = r.type === "swap";
    if (swap) return `<div class="row item swap"><div><span class="tag">🔁 Shift swap</span> <b>${esc(r.date)}</b>
    <p>${nameOf(r.from)}'s actual shift: ${chip(r.mine)}</p><p>Asking to swap with ${nameOf(r.with)}'s shift: ${chip(r.theirs)}</p>
    <p>After approval: ${nameOf(r.from)} works ${chip(r.theirs)}, ${nameOf(r.with)} works ${chip(r.mine)}</p><small>${esc(r.note)}</small><small class="status">${esc(r.status)}</small></div>
    ${mine(r) && r.status.startsWith("Waiting") ? btn(r,"yes",r.status === "Waiting for admin" ? "Approve" : "Accept") + btn(r,"no","Decline") : ""}${r.from === D.me.id && r.status.startsWith("Waiting") ? btn(r,"cancel","Cancel") : ""}</div>`;
    return `<div class="row item ${swap ? "swap" : "leave"}" style="animation-delay:${Math.min(i,10)*60}ms"><div><span class="tag">${swap ? "🔁 Shift swap" : "🌴 Leave"}</span>
    <b>${swap ? `${nameOf(r.from)} with ${nameOf(r.with)}` : nameOf(r.from)}</b><small>${esc(r.date)}${swap ? "" : " to " + esc(r.to)} ${esc(r.note)}</small><small class="status">${esc(r.status)}</small></div>
    ${mine(r) && r.status.startsWith("Waiting") ? btn(r,"yes",r.status === "Waiting for admin" ? "Approve" : "Accept") + btn(r,"no","Decline") : ""}${r.from === D.me.id && r.status.startsWith("Waiting") ? btn(r,"cancel","Cancel") : ""}</div>`; }).join("") || "<p>No active requests.</p>");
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
        send("cover", {key: e.target.dataset.cover, items});
    };
  });
  document.querySelectorAll("[data-answer]").forEach(b => b.onclick = () => { b.disabled = true; send("respond", {...b.dataset}); });
}

function coverCard(r) {
  const code = r.type === "training" ? "T" : "L", word = code === "T" ? "Training" : "Leave";
  const choose = (d,i) => `<td><small>${esc(r.was[i] || "–")}</small><select data-k="${esc(d+"_"+r.from)}" data-old="${esc(r.grid[d+"_"+r.from])}" aria-label="${word} on ${esc(d)}"><option value="${code}">✓ ${word}</option><option value="${esc(r.was[i])}">✗ Not given</option></select></td>`;
  return `<div class="cover leave"><span class="tag">${word} cover</span> <b>${nameOf(r.from)}</b> <small>${esc(r.date)} to ${esc(r.to)} ${esc(r.note)}</small>
  <p>Mark each day as confirmed or not given, adjust the others, then save.</p>
  <div class="scroll"><table><tr><th>Name</th>${r.days.map(d => `<th>${esc(d.slice(5))}</th>`).join("")}</tr>
  <tr><th>${nameOf(r.from)}</th>${r.days.map(choose).join("")}</tr>` +
  D.team.filter(t => t.id !== r.from).map(t => `<tr><th>${esc(t.name)}</th>${r.days.map(d => `<td><input maxlength="3" data-k="${esc(d+"_"+t.id)}" data-old="${esc(r.grid[d+"_"+t.id])}" value="${esc(r.grid[d+"_"+t.id])}" aria-label="${esc(t.name+" "+d)}"></td>`).join("")}</tr>`).join("") +
  sumRows(r.days, "", sumBlank) + `</table></div><button class="main" data-cover="${esc(r.key)}">Save cover plan</button></div>`;
}
