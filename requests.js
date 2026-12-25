const mine = r => (r.status === "Waiting for colleague" && r.with === D.me.id) || (r.status === "Waiting for admin" && D.me.admin);
const nameOf = id => esc(D.team.find(t => t.id === id)?.name || id);

function requestsView() {
  const btn = (r, a, label) => `<button data-key="${esc(r.key)}" data-answer="${a}">${label}</button>`;
  return `<form id="leave" class="card leave"><h3>🌴 Inform leave</h3><p>No approval needed. The admin gets an email.</p><label>From<input type="date" name="date" min="${D.today}" required></label>
  <label>To<input type="date" name="to" min="${D.today}" required></label><label>Note<input name="note"></label><button class="main">Inform admin</button></form>
  <form id="swap" class="card swap"><h3>🔁 Swap a shift</h3><label>Date<input type="date" name="date" min="${D.today}" required></label>
  <label>With<select name="other">${D.team.filter(t => t.id !== D.me.id).map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>
  <label>Note<input name="note"></label><button class="main">Send to colleague</button></form><h3>History</h3>` +
  (D.requests.map((r,i) => { const swap = r.type === "swap";
    return `<div class="row item ${swap ? "swap" : "leave"}" style="animation-delay:${Math.min(i,10)*60}ms"><div><span class="tag">${swap ? "🔁 Shift swap" : "🌴 Leave"}</span>
    <b>${swap ? `${nameOf(r.from)} with ${nameOf(r.with)}` : nameOf(r.from)}</b><small>${esc(r.date)}${swap ? "" : " to " + esc(r.to)} ${esc(r.note)}</small><small class="status">${esc(r.status)}</small></div>
    ${mine(r) ? btn(r,"yes",r.status === "Waiting for admin" ? "Approve" : "Accept") + btn(r,"no","Decline") : ""}${r.from === D.me.id && r.status.startsWith("Waiting") ? btn(r,"cancel","Cancel") : ""}</div>`; }).join("") || "<p>Nothing here yet.</p>") +
  `<form id="newpin" class="card pin"><h3>🔑 Change my password</h3><label>New password (up to 8 characters)<input name="newPin" type="password" maxlength="8" autocomplete="new-password" required></label><button class="main">Change password</button></form>`;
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
    $("#"+id).onsubmit = e => { e.preventDefault(); e.submitter.disabled = true; send(action, {type, ...Object.fromEntries(new FormData(e.target))}); };
  document.querySelectorAll("[data-answer]").forEach(b => b.onclick = () => { b.disabled = true; send("respond", {...b.dataset}); });
}
