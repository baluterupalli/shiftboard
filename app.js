const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const STATUS = {A:"A",B:"B",C:"C",G:"G",Off:"O",Leave:"LV",SL:"SL",Training:"T"};
let auth, D, tab = "Today", day, target;
try { auth = JSON.parse(localStorage.getItem("sb")); } catch {}

async function api(action, extra = {}) {
  if (!API_URL) throw Error("Setup needed: add your web app URL in config.js");
  $("#msg").textContent = "Loading…";
  const r = await (await fetch(API_URL, {method:"POST", body:JSON.stringify({action, uid:auth.id, pin:auth.pin, ...extra})})).json();
  if (r.error) throw Error(r.error);
  $("#msg").textContent = "";
  return r;
}
const fail = e => $("#msg").textContent = e.message;

async function load(month) {
  try {
    D = await api("data", {month});
    day = month && !D.today.startsWith(month) ? month + "-01" : D.today;
    $("#login").hidden = true; $("#nav").hidden = $("#out").hidden = $("#refresh").hidden = false;
    render();
    if (!month && !D.att[D.today + "_" + D.me.id] && D.plan[D.today + "_" + D.me.id] !== "L") openMark(D.me.id, D.today);
  } catch (e) {
    fail(e);
    if (!D) $("#login").hidden = false;
  }
}
const dayCell = (k, i) => { const x = D.att[k]; return i === 0 ? D.plan[k] || "" : i === 1 ? (x ? STATUS[x.status] || x.status : "") : x?.ot || ""; };
const shift = c => D.shifts.find(s => s.code === c);
const chip = c => `<span class="chip ${esc(c)}">${esc(c || "–")}</span>`;

function openMark(id, date) {
  target = {id, date};
  const code = D.plan[date + "_" + id], s = shift(code), a = D.att[date + "_" + id];
  $("#who").textContent = `${D.team.find(t => t.id === id).name}, ${date}`;
  $("#mark h3").textContent = date === D.today ? "Which shift today?" : "Which shift on this day?";
  $("#plan").textContent = s ? `Planned: ${s.name} ${s.start ? s.start + " to " + s.end : ""}` : "No shift planned";
  $("#opts").innerHTML = Object.keys(STATUS).map(k => `<label><input type="radio" name="st" value="${k}" required ${(a ? a.status === k : code === k) ? "checked" : ""}><span>${k}</span></label>`).join("");
  const otList = () => {
    const sel = $("[name=st]:checked")?.value, keep = $("[name=ot]:checked")?.value ?? a?.ot ?? "";
    const list = ["", ...(["Leave","SL"].includes(sel) ? [] : ["A","B","C"].filter(x => x !== sel))];
    $("#ot").innerHTML = list.map(x => `<label><input type="radio" name="ot" value="${x}" ${x === (list.includes(keep) ? keep : "") ? "checked" : ""}><span>${x || "No"}</span></label>`).join("");
  };
  $("#otq").textContent = date === D.today ? "Doing overtime today?" : "Overtime on this day?";
  $("#ot").innerHTML = "";
  $("#opts").onchange = otList;
  otList();
  $("#note").value = a?.note || "";
  $("#dlg").showModal();
}

function render() {
  const tabs = ["Today","Month","Report"].concat("Requests", D.me.admin ? "Upload" : []);
  $("#nav").innerHTML = tabs.map(t => `<button class="${t === tab ? "on" : ""}">${t}</button>`).join("");
  const month = day.slice(0,7), [y,m] = month.split("-");
  const days = Array.from({length:new Date(y,m,0).getDate()}, (_,i) => `${month}-${String(i+1).padStart(2,"0")}`);
  const pick = `<input type="month" id="month" value="${month}">`;
  let h = "";
  if (tab === "Today") {
    const list = D.team.map(t => { const k = day + "_" + t.id; return {...t, k, a:D.att[k], c:D.plan[k]}; });
    const pending = list.filter(p => !p.a && (!p.c || shift(p.c)?.start));
    const waiting = D.requests.filter(mine).length;
    list.sort((a,b) => !!a.a - !!b.a);
    h = (!D.att[D.today+"_"+D.me.id] && shift(D.plan[D.today+"_"+D.me.id])?.start ? "<p>Reminder: your attendance for today is not marked yet. Tap your name to mark it.</p>" : "") +
    (waiting ? `<p>${waiting} request(s) waiting for you in Requests.</p>` : "") + `<input type="date" id="date" value="${day}">
    <div class="stats"><span><b>${list.filter(p => p.a && !["Leave","SL","Off"].includes(p.a.status)).length}</b>attending</span>
    <span><b>${list.filter(p => ["Leave","SL"].includes(p.a?.status)).length}</b>on leave</span>
    <span><b>${pending.length}</b>not marked</span></div>` +
    list.map(p => `<div class="row" data-id="${esc(p.id)}">${chip(p.c)}<div>${esc(p.name)}<small>${esc(p.a?.note)}</small></div>
    <span class="${p.a ? "ok" : ""}">${p.a ? esc(/^[ABCG]$/.test(p.a.status) ? "Shift " + p.a.status : p.a.status) + (p.a.ot ? esc(", OT " + p.a.ot) : "") : pending.includes(p) ? "Not marked" : p.c === "L" ? "Leave" : "Off"}</span></div>`).join("");
  } else if (tab === "Month") {
    h = pick + `<p>For each person: planned shift on top, actual below it, then overtime.</p><div class="scroll"><table><tr><th>Name</th><td></td>${days.map(d => `<th>${+d.slice(8)}</th>`).join("")}</tr>` +
    D.team.map(t => `<tbody>` + ["Planned","Actual","OT"].map((label,i) => `<tr>${i ? "" : `<th rowspan="3">${esc(t.name)}</th>`}<td>${label}</td>` +
      days.map(d => `<td>${dayCell(d + "_" + t.id, i) ? chip(dayCell(d + "_" + t.id, i)) : ""}</td>`).join("") + "</tr>").join("") + "</tbody>").join("") + "</table></div>";
  } else if (tab === "Report") {
    h = pick + ` <button id="export">Download Excel</button><div class="scroll"><table id="rep"><tr><th>Name</th><th>Planned</th><th>Attended</th><th>Leave</th><th>SL</th><th>Overtime</th></tr>` +
    D.team.map(t => { const n = [0,0,0,0,0];
      days.filter(d => d <= D.today).forEach(d => { const k = d + "_" + t.id, a = D.att[k], c = D.plan[k];
        if (shift(c)?.start) n[0]++;
        const st = a ? a.status : c === "L" ? "Leave" : "";
        if (st && st !== "Off") n[st === "Leave" ? 2 : st === "SL" ? 3 : 1]++; });
      n[4] = days.filter(d => D.att[d + "_" + t.id]?.ot).length;
      return `<tr><th>${esc(t.name)}</th>${n.map(v => `<td>${v}</td>`).join("")}</tr>`; }).join("") + "</table></div>";
  } else if (tab === "Requests") {
    h = requestsView();
  } else {
    h = pick + `<p>1. Download the template for this month. 2. Fill shift codes (${D.shifts.map(s => esc(s.code)).join(", ")}). 3. Upload it. Blank cells keep the existing plan.</p>
    <button id="tpl">Download template</button><label>Shift plan (.xlsx)<input type="file" id="file" accept=".xlsx,.xls"></label>`;
  }
  $("#view").innerHTML = h;
  if (tab === "Requests") bindRequests();
  $("#month") && ($("#month").onchange = e => e.target.value && load(e.target.value));
  $("#date") && ($("#date").onchange = e => { const v = e.target.value; if (!v) return; if (v.startsWith(month)) { day = v; render(); } else load(v.slice(0,7)).then(() => { day = v; render(); }); });
  $("#export") && ($("#export").onclick = () => {
    const rows = [["ID","Name","",...days.map(d => +d.slice(8))]];
    D.team.forEach(t => ["Planned","Actual","OT"].forEach((label,i) => rows.push([t.id, t.name, label, ...days.map(d => dayCell(d + "_" + t.id, i))])));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Day wise");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.table_to_sheet($("#rep")), "Summary");
    XLSX.writeFile(wb, `attendance-${month}.xlsx`);
  });
  $("#tpl") && ($("#tpl").onclick = () => {
    const rows = [["ID","Name",...days], ...D.team.map(t => [t.id,t.name,...days.map(d => D.plan[d+"_"+t.id] || "")])];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Plan");
    XLSX.writeFile(wb, `shift-plan-${month}.xlsx`);
  });
  $("#file") && ($("#file").onchange = upload);
}

async function upload(e) {
  try {
    const wb = XLSX.read(await e.target.files[0].arrayBuffer());
    const [head, ...rows] = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header:1, defval:""});
    const dates = head.map((v,i) => {
      if (i < 2) return "";
      if (typeof v === "number") { const d = XLSX.SSF.parse_date_code(v); return [d.y,d.m,d.d].map(n => String(n).padStart(2,"0")).join("-"); }
      if (!/^\d{4}-\d\d-\d\d$/.test(v)) throw Error(`Column ${i+1} heading must be a date (YYYY-MM-DD)`);
      return v;
    });
    const items = [];
    rows.forEach(r => dates.forEach((d,i) => { const c = String(r[i] ?? "").trim().toUpperCase(); if (d && r[0] && c) items.push([d, String(r[0]).trim().toUpperCase(), c]); }));
    if (!items.length) throw Error("No shift codes found in the file");
    if (!confirm(`Upload ${items.length} shift entries?`)) return;
    await api("plan", {items});
    await load(dates[2].slice(0,7));
    $("#msg").textContent = "Shift plan uploaded";
  } catch (x) { fail(x); }
  e.target.value = "";
}

$("#login").onsubmit = e => { e.preventDefault(); auth = {id:$("#uid").value.trim().toUpperCase(), pin:$("#pin").value.trim()};
  localStorage.setItem("sb", JSON.stringify(auth)); load(); };
$("#out").onclick = () => { localStorage.removeItem("sb"); location.reload(); };
$("#refresh").onclick = () => load(day.slice(0,7) === D.today.slice(0,7) ? undefined : day.slice(0,7));
$("#close").onclick = () => $("#dlg").close();
$("#nav").onclick = e => { if (e.target.tagName === "BUTTON") { tab = e.target.textContent; render(); } };
$("#view").onclick = e => { const id = e.target.closest(".row")?.dataset.id; if (id && day <= D.today && (D.me.admin || (id === D.me.id && day === D.today))) openMark(id, day); };
$("#mark").onsubmit = async e => {
  e.preventDefault(); const btn = e.submitter; btn.disabled = true;
  try { await api("mark", {target:target.id, date:target.date, status:$("[name=st]:checked").value, ot:$("[name=ot]:checked")?.value || "", note:$("#note").value});
    $("#dlg").close(); tab = "Today"; await load(target.date.slice(0,7)); day = target.date; render(); }
  catch (x) { alert(x.message); }
  btn.disabled = false;
};
// New day while the app stayed in the background: check again
document.onvisibilitychange = () => { if (!document.hidden && D && !$("#dlg").open) load(); };
"serviceWorker" in navigator && navigator.serviceWorker.register("sw.js");
auth ? load() : $("#login").hidden = false;
