const mine = r => (r.status === "Waiting for colleague" && r.with === D.me.id) || (r.status === "Waiting for admin" && D.me.admin);
const nameOf = id => esc(D.team.find(t => t.id === id)?.name || id);

function requestsView() {
  const btn = (r, a, label) => `<button data-key="${esc(r.key)}" data-answer="${a}">${label}</button>`;
  return `<form id="leave"><h3>Request leave</h3><label>From<input type="date" name="date" min="${D.today}" required></label>
  <label>To<input type="date" name="to" min="${D.today}" required></label><label>Note<input name="note"></label><button class="main">Send leave request</button></form>
  <form id="swap"><h3>Swap a shift</h3><label>Date<input type="date" name="date" min="${D.today}" required></label>
  <label>With<select name="other">${D.team.filter(t => t.id !== D.me.id).map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>
  <label>Note<input name="note"></label><button class="main">Send swap request</button></form><h3>Requests</h3>` +
  (D.requests.map(r => `<div class="row"><div>${r.type === "swap" ? `Swap: ${nameOf(r.from)} with ${nameOf(r.with)}, ${esc(r.date)}` : `Leave: ${nameOf(r.from)}, ${esc(r.date)} to ${esc(r.to)}`}<small>${esc(r.status)} ${esc(r.note)}</small></div>
  ${mine(r) ? btn(r,"yes",r.status === "Waiting for admin" ? "Approve" : "Accept") + btn(r,"no","Decline") : ""}${r.from === D.me.id && r.status.startsWith("Waiting") ? btn(r,"cancel","Cancel") : ""}</div>`).join("") || "<p>No requests yet. Use the forms to send one.</p>") +
  `<form id="newpin"><h3>Change my PIN</h3><label>New 6-digit PIN<input name="newPin" type="password" inputmode="numeric" pattern="\\d{6}" required></label><button class="main">Change PIN</button></form>`;
}

async function send(action, data) {
  try {
    await api(action, data);
    if (action === "pin") { auth.pin = data.newPin; localStorage.setItem("sb", JSON.stringify(auth)); }
    await load();
    $("#msg").textContent = "Done";
  } catch (e) { fail(e); alert(e.message); }
}

function bindRequests() {
  for (const [id, action, type] of [["leave","request","leave"],["swap","request","swap"],["newpin","pin"]])
    $("#"+id).onsubmit = e => { e.preventDefault(); e.submitter.disabled = true; send(action, {type, ...Object.fromEntries(new FormData(e.target))}); };
  document.querySelectorAll("[data-answer]").forEach(b => b.onclick = () => { b.disabled = true; send("respond", {...b.dataset}); });
}
