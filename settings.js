$("#newuser").onclick = () => $("#reg").showModal();
document.querySelectorAll(".shut").forEach(b => b.onclick = () => b.closest("dialog").close());
$("#signup").onsubmit = async e => {
  e.preventDefault();
  const {again, ...data} = Object.fromEntries(new FormData(e.target));
  if (data.password !== again) return fail(Error("The two passwords don't match"));
  try {
    await api("register", data);
    e.target.reset(); $("#reg").close();
    $("#msg").textContent = "Done. Log in after your admin approves it.";
  } catch (x) { fail(x); }
};

function openSettings() {
  const s = D.settings, others = D.all.filter(t => t.id !== D.me.id).map(t => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.id)})</option>`).join("");
  $("#set").innerHTML = `<h2>Settings</h2>
  <section><label class="check"><input type="checkbox" id="inc" ${s.includeAdmin ? "checked" : ""}> Include admin in the shift plan</label>
  <label class="check"><input type="checkbox" id="allow" ${s.registration ? "checked" : ""}> Allow new user registration</label></section>
  <section><b>Team member</b><select id="who2" aria-label="Team member">${others}</select>
  <input type="password" id="newpw" maxlength="8" placeholder="New password" autocomplete="new-password">
  <button id="reset">Reset password</button> <button id="drop">Remove member</button> <button id="give">Make admin instead of me</button></section>
  <button id="done" class="main">Close</button>`;
  $("#set").open || $("#set").showModal();
  $("#done").onclick = () => $("#set").close();
  $("#inc").onchange = $("#allow").onchange = () => change("settings", {includeAdmin: $("#inc").checked, registration: $("#allow").checked});
  const member = () => $("#who2").value, label = () => $("#who2").selectedOptions[0]?.text;
  $("#reset").onclick = () => $("#newpw").value && confirm(`Reset the password of ${label()}?`) && change("reset", {member: member(), password: $("#newpw").value});
  $("#drop").onclick = () => confirm(`Remove ${label()} from the team?`) && change("remove", {member: member()});
  $("#give").onclick = () => confirm(`Give admin control to ${label()}? You will lose admin access.`) && change("transfer", {member: member()});
}

async function change(action, data) {
  try {
    await api(action, data);
    $("#set").close();
    if (action === "transfer") tab = "Today";
    await load();
    $("#msg").textContent = "Done";
    if (action === "settings") openSettings();
  } catch (x) { $("#set").close(); fail(x); }
}
$("#setbtn").onclick = () => { $("#me").open = false; openSettings(); };
