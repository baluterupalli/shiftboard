const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const STATUS = {A:"A",B:"B",C:"C",G:"G",Off:"N",Leave:"LV",SL:"SL",Training:"T"};
let auth, D, tab = "Today", day, target;
try { auth = JSON.parse(localStorage.getItem("sb")); } catch {}

async function api(action, extra = {}, quiet) {
  if (!API_URL) throw Error("Setup needed: add your web app URL in config.js");
  if (!quiet) $("#msg").textContent = action === "data" ? "Loading…" : "Updating…";
  const r = await (await fetch(API_URL, {method:"POST", body:JSON.stringify({action, uid:auth.id, pin:auth.pin, ...extra})})).json();
  if (r.error) throw Error(r.error);
  if (!quiet) $("#msg").textContent = "";
  return r;
}
const fail = e => $("#msg").textContent = e.message;

async function load(month, quiet) {
  try {
    D = await api("data", {month}, quiet);
    day = month && !D.today.startsWith(month) ? month + "-01" : D.today;
    $("#login").hidden = true; $("#nav").hidden = $("#out").hidden = $("#refresh").hidden = false;
    $("#me").hidden = false; $("#name").textContent = D.me.name;
    render();
    if (!month && !D.att[D.today + "_" + D.me.id] && D.plan[D.today + "_" + D.me.id] !== "L") openMark(D.me.id, D.today);
  } catch (e) {
    if (!quiet) fail(e);
    if (!D) $("#login").hidden = false;
  }
}
const dayCell = (k, i) => { const x = D.att[k]; return i === 0 ? D.plan[k] || "" : i === 1 ? (x ? STATUS[x.status] || x.status : "") : x?.ot || ""; };
const parts = c => { const [s = "", o = ""] = String(c || "").split(/[+\/]/); return {s, o}; };
const duty = c => parts(c).s === "N" ? parts(c).o : parts(c).s;
const shift = c => D.shifts.find(s => s.code === parts(c).s);
let view = "all";
const VIEWS = {plan:"Shift plan", att:"Attendance report", all:"Everything combined"};
const chip = c => `<span class="chip ${esc(parts(c).s)}">${esc(c || "–")}</span>`;

function openMark(id, date) {
  target = {id, date};
  const code = D.plan[date + "_" + id], s = shift(code), a = D.att[date + "_" + id];
  $("#who").textContent = `${D.team.find(t => t.id === id).name}, ${date}`;
  $("#mark h3").textContent = date === D.today ? "Which shift today?" : "Which shift on this day?";
  $("#plan").textContent = s ? `Planned: ${s.name} ${s.start ? s.start + " to " + s.end : ""}${parts(code).o ? ", OT " + parts(code).o : ""}` : "No shift planned";
  $("#opts").innerHTML = Object.keys(STATUS).map(k => `<label><input type="radio" name="st" value="${k}" required ${(a ? a.status === k : ({N:"Off",L:"Leave"}[code] || parts(code).s) === k) ? "checked" : ""}><span>${k}</span></label>`).join("");
  const otList = () => {
    const sel = $("[name=st]:checked")?.value, keep = $("[name=ot]:checked")?.value ?? (a ? a.ot : parts(code).o);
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
  const tabs = ["Today","Month","Report"].concat("Requests", "Approvals", D.me.admin ? "Plan" : []);
  $("#nav").innerHTML = tabs.map(t => `<button class="${t === tab ? "on" : ""} ${t === "Approvals" && D.requests.some(mine) ? "dot" : ""}">${t}</button>`).join("");
  const month = day.slice(0,7), [y,m] = month.split("-");
  const days = Array.from({length:new Date(y,m,0).getDate()}, (_,i) => `${month}-${String(i+1).padStart(2,"0")}`);
  const pick = `<input type="month" id="month" value="${month}">`;
  let h = "";
  if (tab === "Today") {
    const list = D.team.map(t => { const k = day + "_" + t.id; return {...t, k, a:D.att[k], c:D.plan[k]}; });
    const pending = list.filter(p => !p.a && (!p.c || shift(duty(p.c))?.start));
    const waiting = D.requests.filter(mine).length;
    list.sort((a,b) => !!a.a - !!b.a);
    h = (!D.att[D.today+"_"+D.me.id] && shift(duty(D.plan[D.today+"_"+D.me.id]))?.start ? "<p>Reminder: your attendance for today is not marked yet. Tap your name to mark it.</p>" : "") +
    (waiting ? `<p>${waiting} request(s) waiting for you in Approvals.</p>` : "") + `<input type="date" id="date" value="${day}">
    <div class="stats"><span><b>${list.filter(p => p.a && !["Leave","SL","Off"].includes(p.a.status)).length}</b>attending</span>
    <span><b>${list.filter(p => ["Leave","SL"].includes(p.a?.status)).length}</b>on leave</span>
    <span><b>${pending.length}</b>not marked</span></div>` +
    list.map(p => `<div class="row" data-id="${esc(p.id)}">${chip(p.c)}<div>${esc(p.name)}<small>${esc(p.a?.note)}</small>${p.a?.by && p.a.by !== p.id ? `<small>Marked by ${esc(D.team.find(t => t.id === p.a.by)?.name || p.a.by)}</small>` : ""}</div>
    <span class="${p.a ? "ok" : ""}">${p.a ? esc(/^[ABCG]$/.test(p.a.status) ? "Shift " + p.a.status : p.a.status) + (p.a.ot ? esc(", OT " + p.a.ot) : "") : pending.includes(p) ? "Not marked" : p.c === "L" ? "Leave" : "Off"}</span></div>`).join("");
  } else if (tab === "Month") {
    const lines = {
      plan: [["Shift", k => parts(D.plan[k]).s], ["OT", k => parts(D.plan[k]).o]],
      att: [["Actual", k => dayCell(k,1)], ["OT", k => dayCell(k,2)]],
      all: [["Planned", k => dayCell(k,0)], ["Actual", k => dayCell(k,1)], ["OT", k => dayCell(k,2)]]
    }[view];
    h = `<div class="bar">${pick}<select id="mview" aria-label="View">${Object.entries(VIEWS).map(([v,l]) => `<option value="${v}" ${v === view ? "selected" : ""}>${l}</option>`).join("")}</select><button id="mdl">Download ${VIEWS[view]} (Excel)</button></div>
    <div class="scroll"><table id="mtable"><tr><th>Name</th><td></td>${days.map(d => `<th>${+d.slice(8)}</th>`).join("")}</tr>` +
    D.team.map(t => `<tbody>` + lines.map(([label, get], i) => `<tr>${i ? "" : `<th rowspan="${lines.length}">${esc(t.name)}</th>`}<td>${label}</td>` +
      days.map(d => { const v = get(d + "_" + t.id); return `<td>${v ? chip(v) : ""}</td>`; }).join("") + "</tr>").join("") + "</tbody>").join("") + sumRows(days, "<td></td>", (s,d) => view === "att" && d > D.today ? "<td></td>" :
      sumCell(s, D.team.filter(t => { const k = d + "_" + t.id; return inShift(view === "att" ? dayCell(k,1) + "+" + dayCell(k,2) : dayCell(k,0), s); }).length)) + "</table></div>";
  } else if (tab === "Report") {
    h = pick + ` <button id="export">Download Excel</button><div class="scroll"><table id="rep"><tr><th>Name</th><th>Planned</th><th>Attended</th><th>Leave</th><th>SL</th><th>Overtime</th></tr>` +
    D.team.map(t => { const n = [0,0,0,0,0];
      days.filter(d => d <= D.today).forEach(d => { const k = d + "_" + t.id, a = D.att[k], c = D.plan[k];
        if (shift(duty(c))?.start) n[0]++;
        const st = a ? a.status : c === "L" ? "Leave" : "";
        if (st && st !== "Off") n[st === "Leave" ? 2 : st === "SL" ? 3 : 1]++; });
      n[4] = days.filter(d => D.att[d + "_" + t.id]?.ot).length;
      return `<tr><th>${esc(t.name)}</th>${n.map(v => `<td>${v}</td>`).join("")}</tr>`; }).join("") + "</table></div>";
  } else if (tab === "Requests") {
    h = requestsView();
  } else if (tab === "Approvals") {
    h = approvalsView();
  } else {
    h = pick + `<p>Type ${D.shifts.map(s => esc(s.code)).join(", ")} for each date (planned OT as A+B, B+C, N/A, N/B or N/C), or paste from Excel, then save. A blank box follows the fixed rota, if there is one.</p>
    <label class="check"><input type="checkbox" id="fix"> Fix this rota for all coming months</label>
    <label>Rota repeats every how many days? (counted from the 1st of this month)<input type="number" id="cycle" min="1" max="${days.length}"></label>
    <div class="scroll"><table id="grid"><tr><th>Name</th>${days.map(d => `<th>${+d.slice(8)}</th>`).join("")}</tr>` +
    D.team.map(t => `<tr><th>${esc(t.name)}</th>` + days.map(d => `<td><input data-k="${esc(d+"_"+t.id)}" maxlength="3" value="${esc(D.plan[d+"_"+t.id])}" aria-label="${esc(t.name+" "+d)}"></td>`).join("") + "</tr>").join("") + sumRows(days, "", sumBlank) +
    `</table></div>
    <button class="main" id="save">Save plan</button>${D.fixed ? '<button id="stop">Stop the fixed rota</button>' : ""}`;
  }
  $("#view").innerHTML = h;
  if (tab === "Requests" || tab === "Approvals") bindRequests();
  $("#mdl") && ($("#mdl").onclick = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.table_to_sheet($("#mtable"), {raw:true}), VIEWS[view]);
    XLSX.writeFile(wb, `${VIEWS[view].toLowerCase().replaceAll(" ","-")}-${month}.xlsx`);
  });
  $("#mview") && ($("#mview").onchange = e => { view = e.target.value; render(); });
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
  $("#grid") && setupGrid();
  $("#save") && ($("#save").onclick = () => savePlan(month, days));
  $("#stop") && ($("#stop").onclick = () => confirm("Stop the fixed rota from today?") && sendPlan(month, {items:[], stop:true}));
}

async function sendPlan(month, data) {
  try { await api("plan", data); await load(month); $("#msg").textContent = "Shift plan saved"; }
  catch (e) { fail(e); }
}

function savePlan(month, days) {
  const val = k => document.querySelector(`[data-k="${CSS.escape(k)}"]`).value.trim().toUpperCase();
  const codes = D.shifts.map(s => s.code), items = [];
  for (const box of document.querySelectorAll("[data-k]")) {
    const k = box.dataset.k, c = box.value.trim().toUpperCase();
    if (c && !codes.includes(c) && !(/^([ABCG]\+[ABC]|N\/[ABC])$/.test(c) && parts(c).s !== parts(c).o)) { box.focus(); return alert(`"${c}" is not a shift code`); }
    if (c !== (D.plan[k] || "")) items.push([k.slice(0,10), k.slice(11), c]);
  }
  const data = {items};
  if ($("#fix").checked) {
    const n = +$("#cycle").value;
    if (!Number.isInteger(n) || n < 1 || n > days.length) return alert("Enter how many days the rota takes to repeat");
    const cycle = {};
    D.team.forEach(t => { const list = days.slice(0,n).map(d => val(d+"_"+t.id)); if (list.some(Boolean)) cycle[t.id] = list; });
    if (!confirm(`Repeat days 1 to ${n} from now on? This replaces later plan entries, but keeps leave.`)) return;
    data.rota = {anchor: month + "-01", cycle};
  } else if (!items.length) return alert("Nothing has changed");
  sendPlan(month, data);
}

$("#login").onsubmit = e => { e.preventDefault(); auth = {id:$("#uid").value.trim().toUpperCase(), pin:$("#pin").value.trim()};
  localStorage.setItem("sb", JSON.stringify(auth)); load(); };
$("#out").onclick = () => { localStorage.removeItem("sb"); location.reload(); };
$("#refresh").onclick = () => load(day.slice(0,7) === D.today.slice(0,7) ? undefined : day.slice(0,7));
$("#close").onclick = () => $("#dlg").close();
$("#nav").onclick = e => { if (e.target.tagName === "BUTTON") { tab = e.target.textContent; render(); } };
$("#view").onclick = e => { const id = e.target.closest(".row")?.dataset.id; if (id && day <= D.today && (D.me.admin || day === D.today)) openMark(id, day); };
$("#mark").onsubmit = async e => {
  e.preventDefault(); const btn = e.submitter; btn.disabled = true;
  try { await api("mark", {target:target.id, date:target.date, status:$("[name=st]:checked").value, ot:$("[name=ot]:checked")?.value || "", note:$("#note").value});
    $("#dlg").close(); tab = "Today"; await load(target.date.slice(0,7)); day = target.date; render(); $("#msg").textContent = "Done"; }
  catch (x) { fail(x); }
  btn.disabled = false;
};
// New day while the app stayed in the background: check again
document.onvisibilitychange = () => { if (!document.hidden && D && !["Plan","Requests"].includes(tab) && !(tab === "Approvals" && D.me.admin) && !$("#dlg").open) load(undefined, true); };
"serviceWorker" in navigator && navigator.serviceWorker.register("sw.js");
auth ? load() : $("#login").hidden = false;

// Show messages as a popup: spinner while working, tick when done
let toastTimer;
new MutationObserver(() => {
  const box = $("#msg"), text = box.textContent;
  clearTimeout(toastTimer);
  try { box.hidePopover(); } catch {}
  if (!text) return;
  box.className = text.endsWith("…") ? "busy" : /^Done|saved$/.test(text) ? "done" : "error";
  try { box.showPopover(); } catch {}
  if (box.className !== "busy") toastTimer = setTimeout(() => box.textContent = "", box.className === "done" ? 2000 : 6000);
}).observe($("#msg"), {childList:true});
$("#msg").onclick = e => { if (e.target.className !== "busy") e.target.textContent = ""; };

// Plan grid: arrows and Enter move, Shift or mouse drag selects, Delete clears
function setupGrid() {
  const g = $("#grid");
  let anchor;
  recount(g);
  g.oninput = g.onkeyup = () => recount(g);
  const pos = i => [i.closest("tr").rowIndex, i.closest("td").cellIndex];
  const select = to => {
    const [r1,c1] = pos(anchor), [r2,c2] = pos(to);
    g.querySelectorAll("input").forEach(i => { const [r,c] = pos(i);
      i.classList.toggle("sel", anchor !== to && r >= Math.min(r1,r2) && r <= Math.max(r1,r2) && c >= Math.min(c1,c2) && c <= Math.max(c1,c2)); });
  };
  g.onfocusin = e => e.target.select();
  g.onmousedown = e => {
    if (!e.target.matches("input")) return;
    if (e.shiftKey && anchor) { e.preventDefault(); e.target.focus(); } else anchor = e.target;
    select(e.target);
  };
  g.onmouseover = e => { if (e.buttons === 1 && anchor && e.target.matches("input")) { e.target.focus(); select(e.target); } };
  g.onkeydown = e => {
    const i = e.target, move = {ArrowUp:[-1,0], ArrowDown:[1,0], Enter:[1,0], ArrowLeft:[0,-1], ArrowRight:[0,1]}[e.key];
    if (move) {
      e.preventDefault();
      const [r,c] = pos(i), next = g.rows[r+move[0]]?.cells[c+move[1]]?.querySelector("input");
      if (!next || next.closest("td").hidden) return;
      const extend = e.shiftKey && e.key !== "Enter";
      if (!extend) anchor = next; else if (!g.querySelector(".sel")) anchor = i;
      next.focus(); select(next);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      const picked = g.querySelectorAll(".sel");
      if (picked.length) { e.preventDefault(); picked.forEach(x => x.value = ""); }
    }
  };
  g.onpaste = e => {
    setTimeout(() => recount(g));
    const picked = [...g.querySelectorAll(".sel")], start = picked[0] || e.target;
    if (!start.matches("input")) return;
    e.preventDefault();
    const data = e.clipboardData.getData("text").replace(/\r/g,"").replace(/\n$/,"").split("\n")
      .map(l => l.split("\t").map(v => v.trim().replace(/^#/,"").toUpperCase()));
    if (data.length === 1 && data[0].length === 1) return (picked.length ? picked : [start]).forEach(x => x.value = data[0][0]);
    const [r,c] = pos(start);
    data.forEach((line,i) => line.forEach((v,j) => {
      const cell = g.rows[r+i]?.cells[c+j], box = cell?.querySelector("input");
      if (box && !cell.hidden) box.value = v;
    }));
  };
  g.oncopy = e => {
    const picked = g.querySelectorAll(".sel"), lines = {};
    if (!picked.length) return;
    picked.forEach(x => (lines[pos(x)[0]] ??= []).push(x.value));
    e.clipboardData.setData("text/plain", Object.values(lines).map(l => l.join("\t")).join("\n"));
    e.preventDefault();
  };
  // With "fix rota" ticked, show only the days in one cycle
  $("#fix").onchange = $("#cycle").oninput = () => {
    const n = $("#fix").checked ? +$("#cycle").value : 0;
    [...g.rows].forEach(tr => [...tr.cells].forEach((c,i) => c.hidden = n > 0 && i > n));
  };
}
$("#pinlink").onclick = () => { $("#me").open = false; tab = "Requests"; render(); $("#newpin").scrollIntoView(); };
document.onclick = e => { if (!e.target.closest?.("#me")) $("#me").open = false; };

// A, B and C counts under a table; morning below 3 is red
const sumCell = (s, n) => `<td class="${s === "A" && n < 3 ? "low" : ""}">${n}</td>`;
const inShift = (c, s) => String(c).trim().toUpperCase().split(/[+\/]/).includes(s);
const sumRows = (days, label, cell) => "<tfoot>" + ["A","B","C"].map(s => `<tr><th>${s} count</th>${label}${days.map(d => cell(s,d)).join("")}</tr>`).join("") + "</tfoot>";
function recount(table) {
  table.querySelectorAll("[data-sum]").forEach(td => {
    const [s,d] = td.dataset.sum.split("|");
    const n = [...table.querySelectorAll(`input[data-k^="${d}_"]`)].filter(i => inShift(i.value, s)).length;
    td.textContent = n;
    td.classList.toggle("low", s === "A" && n < 3);
  });
}
const sumBlank = (s, d) => `<td data-sum="${s}|${d}"></td>`;
$("#me").ontoggle = () => {
  if (!$("#me").open || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  $(".menu").animate([{opacity:0, transform:"scale(.7)"}, {opacity:1, transform:"none"}], {duration:250, easing:"cubic-bezier(.2,1.4,.4,1)"});
  document.querySelectorAll(".menu button").forEach((b,i) => b.animate([{opacity:0, transform:"translateX(24px)"}, {opacity:1, transform:"none"}], {duration:300, delay:i*80, fill:"backwards"}));
};
