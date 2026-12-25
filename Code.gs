// Backend: paste into Extensions > Apps Script of a new Google Sheet
const T = {Team:["ID","Name","PIN","Role","Email"], Shifts:["Code","Name","Start","End"], Plan:["Date","ID","Code"], Attendance:["Date","ID","Status","Note","By","OT"], Requests:["Key","Type","From","With","Date","To","Note","Status","FromCode","WithCode"], Rota:["ID","Anchor","Pattern","From"]};
const STATUS = ["A","B","C","G","Off","Leave","SL","Training"];
const sh = n => SpreadsheetApp.getActive().getSheetByName(n);
const rows = n => sh(n).getDataRange().getDisplayValues().slice(1).filter(r => r[0]);
const fmt = (d,f) => Utilities.formatDate(d, Session.getScriptTimeZone(), f);
function put(name, row, data) {
  const safe = data.map(r => r.map(v => String(v).replace(/^=+/, "")));
  sh(name).getRange(row, 1, safe.length, safe[0].length).setNumberFormat("@").setValues(safe);
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(T).forEach(n => {
    if (sh(n)) return;
    ss.insertSheet(n).getRange("A:J").setNumberFormat("@");
    put(n, 1, [T[n]]);
    if (n === "Team") {
      const pins = new Set();
      while (pins.size < 30) pins.add(String(Math.floor(100000 + Math.random()*900000)));
      put(n, 2, [...pins].map((pin,i) => ["EMP"+String(i+1).padStart(2,"0"), "Member "+(i+1), pin, i ? "" : "admin", ""]));
    }
    if (n === "Shifts") put(n, 2, [["A","Morning","07:00","16:00"],["B","Evening","16:00","23:00"],["C","Night","23:00","07:00"],["G","General","09:00","17:30"],["N","Weekly off","",""],["L","Leave","",""]]);
  });
  // Off used to be O, now N
  [["Shifts",1],["Plan",3]].forEach(([n,col]) => {
    const last = sh(n).getLastRow();
    if (last < 2) return;
    const range = sh(n).getRange(2, col, last-1, 1);
    range.setValues(range.getDisplayValues().map(r => [r[0] === "O" ? "N" : r[0]]));
  });
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("remind").timeBased().everyHours(1).create();
}

const iso = t => new Date(t).toISOString().slice(0,10);
function rotaCode(x, d) {
  if (!x || d < x.from) return "";
  const len = x.list.length, days = Math.round((Date.parse(d) - Date.parse(x.anchor)) / 864e5);
  return x.list[((days % len) + len) % len];
}
// A single-date entry in Plan wins over the fixed rota
function planner() {
  const map = {}, rota = {};
  rows("Plan").forEach(r => map[r[0]+"_"+r[1]] = r[2]);
  rows("Rota").forEach(r => rota[r[0]] = {anchor:r[1], list:r[2].split(","), from:r[3]});
  return {rota, get: (d,i) => map[d+"_"+i] || rotaCode(rota[i], d)};
}
function rewrite(name, list) {
  const s = sh(name), last = s.getLastRow();
  if (last > 1) s.getRange(2, 1, last-1, T[name].length).clearContent();
  if (list.length) put(name, 2, list);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let out;
  try {
    const q = JSON.parse(e.postData.contents);
    if (q.action !== "data") lock.waitLock(30000);
    out = handle(q);
  } catch (x) { out = {error: x.message}; }
  finally { lock.releaseLock(); }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handle(q) {
  const cache = CacheService.getScriptCache();
  const uid = String(q.uid || "").toUpperCase(), tries = +cache.get("f"+uid) || 0;
  if (tries >= 5) throw Error("Too many wrong PINs. Try again in 15 minutes.");
  const team = rows("Team");
  const me = team.find(r => r[0].toUpperCase() === uid && r[2] !== "" && r[2] === String(q.pin));
  if (!me) { cache.put("f"+uid, String(tries+1), 900); throw Error("Wrong ID or PIN. Log out and try again."); }
  const admin = me[3].toLowerCase() === "admin", shifts = rows("Shifts"), plan = rows("Plan");

  // Night shift: after midnight still counts for the previous day
  const now = new Date(), prev = fmt(new Date(now - 864e5), "yyyy-MM-dd");
  const P = planner(), s = shifts.find(x => x[0] === P.get(prev, me[0]));
  const today = s && s[2] > s[3] && fmt(now,"HH:mm") <= s[3] ? prev : fmt(now, "yyyy-MM-dd");

  if (q.action === "data") {
    const month = q.month || today.slice(0,7), pl = {}, att = {};
    const [y,m] = month.split("-"), count = new Date(Date.UTC(y, m, 0)).getUTCDate();
    team.forEach(t => { for (let i = 1; i <= count; i++) {
      const d = month + "-" + String(i).padStart(2,"0"), c = P.get(d, t[0]);
      if (c) pl[d+"_"+t[0]] = c;
    } });
    rows("Attendance").filter(r => r[0].startsWith(month) || r[0] === today)
      .forEach(r => att[r[0]+"_"+r[1]] = {status:r[2], note:r[3], by:r[4], ot:r[5] || ""});
    const requests = rows("Requests").filter(r => admin || r[2] === me[0] || r[3] === me[0]).slice(-60).reverse()
      .map(r => ({key:r[0], type:r[1], from:r[2], with:r[3], date:r[4], to:r[5], note:r[6], status:r[7]}));
    return {requests, fixed: Object.keys(P.rota).length > 0, me:{id:me[0], name:me[1], admin}, today, plan:pl, att,
      team: team.map(r => ({id:r[0], name:r[1]})), shifts: shifts.map(r => ({code:r[0], name:r[1], start:r[2], end:r[3]}))};
  }
  if (q.action === "mark") {
    const tid = String(q.target || me[0]), date = admin ? q.date : today;
    if (!admin && q.date !== today) throw Error("Only an admin can change other days.");
    if (!team.some(r => r[0] === tid) || !STATUS.includes(q.status) || !/^\d{4}-\d\d-\d\d$/.test(date) || date > today) throw Error("Invalid entry");
    const all = rows("Attendance"), i = all.findIndex(r => r[0] === date && r[1] === tid), old = all[i];
    const ot = String(q.ot || "");
    if (ot && (!["A","B","C"].includes(ot) || ot === q.status || ["Leave","SL"].includes(q.status))) throw Error("Choose a different shift for overtime.");
    put("Attendance", 1, [T.Attendance]);
    put("Attendance", old ? i+2 : sh("Attendance").getLastRow()+1, [[date, tid, q.status, String(q.note || "").slice(0,200), me[0], ot]]);
    return {ok:true};
  }
  const admins = team.filter(r => r[3].toLowerCase() === "admin").map(r => r[0]);
  const isDate = d => /^\d{4}-\d\d-\d\d$/.test(d);
  const codeOf = (d,i) => P.get(d, i);
  if (q.action === "request") {
    const swap = q.type === "swap", to = swap ? q.date : q.to;
    if (!isDate(q.date) || !isDate(to) || q.date < today || to < q.date) throw Error("Choose today or a later date.");
    if ((new Date(to) - new Date(q.date)) / 864e5 > 30) throw Error("Request up to 31 days at a time.");
    let other = "", a = "", b = "";
    if (swap) {
      other = String(q.other); a = codeOf(q.date, me[0]); b = codeOf(q.date, other);
      if (other === me[0] || !a || !b || a === b) throw Error("Both of you need different planned shifts on that date.");
    }
    put("Requests", sh("Requests").getLastRow()+1, [[Utilities.getUuid(), swap ? "swap" : "leave", me[0], other, q.date, to, String(q.note || "").slice(0,200), swap ? "Waiting for colleague" : "Waiting for admin", a, b]]);
    mail(team, swap ? [other] : admins, "A request from " + me[1] + " is waiting for you in HGU Shift Board.");
    return {ok:true};
  }
  if (q.action === "respond") {
    const all = rows("Requests"), i = all.findIndex(r => r[0] === q.key), r = all[i];
    if (!r) throw Error("Request not found");
    const colleague = r[7] === "Waiting for colleague" && r[3] === me[0], boss = r[7] === "Waiting for admin" && admin;
    if (q.answer === "cancel" && r[2] === me[0] && r[7].startsWith("Waiting")) r[7] = "Cancelled";
    else if (!colleague && !boss) throw Error("This request is not waiting for you.");
    else if (q.answer !== "yes") r[7] = "Rejected";
    else if (colleague) { r[7] = "Waiting for admin"; mail(team, admins, "A shift swap is waiting for approval in HGU Shift Board."); }
    else {
      const map = {};
      plan.forEach(x => map[x[0]+"_"+x[1]] = x);
      const set = (d,id,c) => map[d+"_"+id] = [d,id,c];
      if (r[1] === "swap") {
        if (codeOf(r[4],r[2]) !== r[8] || codeOf(r[4],r[3]) !== r[9]) throw Error("The plan has changed. Reject this and ask for a new request.");
        set(r[4], r[2], r[9]); set(r[4], r[3], r[8]);
      } else for (let t = Date.parse(r[4]); t <= Date.parse(r[5]); t += 864e5) set(new Date(t).toISOString().slice(0,10), r[2], "L");
      put("Plan", 2, Object.values(map));
      r[7] = "Approved";
    }
    put("Requests", i+2, [r]);
    if (!r[7].startsWith("Waiting")) mail(team, [r[2]], "Your request for " + r[4] + " is now: " + r[7]);
    return {ok:true};
  }
  if (q.action === "pin") {
    if (!/^\d{6}$/.test(q.newPin)) throw Error("The new PIN must be 6 digits.");
    put("Team", sh("Team").getDataRange().getDisplayValues().findIndex(r => r[0] === me[0]) + 1, [[me[0], me[1], q.newPin, me[3], me[4]]]);
    return {ok:true};
  }
  if (q.action === "plan") {
    if (!admin) throw Error("Only an admin can upload the plan.");
    const map = {};
    plan.forEach(r => map[r[0]+"_"+r[1]] = r);
    const valid = c => c === "" || shifts.some(x => x[0] === c);
    const member = i => team.some(t => t[0] === i);
    q.items.forEach(r => {
      if (!isDate(r[0]) || !member(r[1]) || !valid(r[2])) throw Error("Unknown date, ID or shift code: " + r.join(" "));
      if (r[2]) map[r[0]+"_"+r[1]] = r; else delete map[r[0]+"_"+r[1]];
    });
    // Before a rota is replaced or stopped, save its earlier days so history stays
    const freeze = (id, until) => {
      const x = P.rota[id];
      if (!x) return;
      for (let t = Date.parse(x.from); t < Date.parse(until); t += 864e5) {
        const d = iso(t), c = rotaCode(x, d);
        if (c && !map[d+"_"+id]) map[d+"_"+id] = [d, id, c];
      }
    };
    let rota = rows("Rota");
    if (q.stop) { rota.forEach(r => freeze(r[0], today)); rota = []; }
    if (q.rota) {
      const anchor = q.rota.anchor, from = anchor > today ? anchor : today;
      if (!isDate(anchor)) throw Error("Invalid rota date");
      Object.entries(q.rota.cycle).forEach(([id, codes]) => {
        if (!member(id) || !codes.length || !codes.every(valid)) throw Error("Invalid rota for " + id);
        freeze(id, from);
        Object.keys(map).forEach(k => { const e = map[k]; if (e[1] === id && e[0] >= from && e[2] !== "L") delete map[k]; });
        rota = rota.filter(r => r[0] !== id).concat([[id, anchor, codes.join(","), from]]);
      });
    }
    rewrite("Plan", Object.values(map));
    rewrite("Rota", rota);
    return {ok:true};
  }
  throw Error("Unknown action");
}

function mail(team, ids, text) {
  team.filter(r => ids.includes(r[0]) && r[4]).forEach(r => {
    try { MailApp.sendEmail(r[4], "HGU Shift Board reminder", text); } catch (e) { console.log(e.message); }
  });
}

// Runs hourly: friendly email to anyone whose shift starts this hour and who hasn't marked
function remind() {
  const now = new Date(), today = fmt(now,"yyyy-MM-dd"), hour = fmt(now,"HH");
  const P = planner(), starting = rows("Shifts").filter(s => s[2].slice(0,2) === hour).map(s => s[0]);
  const done = rows("Attendance").filter(r => r[0] === today).map(r => r[1]);
  const ids = rows("Team").map(r => r[0]).filter(i => starting.includes(P.get(today, i)) && !done.includes(i));
  mail(rows("Team"), ids, "Hello, a reminder to mark your attendance in HGU Shift Board.");
}
