/* =========================================================
   Gestione Personale v220 - core dati sicuro
   Architettura: Firestore con collezioni separate
     sectors/{id}, areas/{id}, users/{id}, events/{YYYY-MM-DD},
     notifications/{id} (solo admin), requests/{id}, audit/{id}, meta/config
   Ogni "Salva" scrive SOLO il documento interessato.
   Local cache in localStorage per avvio offline/veloce.
   ========================================================= */

const VERSION = "v220";
const STORE = "gestione_personale_v200";
const DATA_SCHEMA_VERSION = 200;

/* Causali di base. Quelle create dal Super Admin stanno in causali/{codice}
   e vengono aggiunte a STATUS da rebuildStatus(). */
const BASE_STATUS = {
  present:{label:"In ufficio", desc:"In ufficio", short:"S", color:"#474E57"},
  smart:{label:"SW - Smart working", desc:"Smart working", short:"SW", color:"#2563EB", fixed:true},
  c01:{label:"C01 - Ferie anno attuale", desc:"Ferie anno attuale", short:"C01", color:"#F97316", fixed:true},
  c02:{label:"C02 - Ferie anno precedente", desc:"Ferie anno precedente", short:"C02", color:"#E0B01C", fixed:true},
  f14:{label:"F14 - Festività soppresse", desc:"Festività soppresse", short:"F14", color:"#A583F5", fixed:true},
  a14:{label:"A14 - Missione", desc:"Missione", short:"A14", color:"#00B84A"},
  altro:{label:"ALTRO", desc:"Altro", short:"ALTRO", color:"#A99CAD"}
};
let STATUS = Object.assign({}, BASE_STATUS);
/* Codici che non possono essere creati: hanno già un significato nei dati. */
const RESERVED_CODES = ["present","blocked","smart","sw","ferie","malattia","a01","permesso","altro","a14","c01","c02","f14"];
function validColor(c){ return /^#[0-9a-fA-F]{6}$/.test(c||""); }
function rebuildStatus(){
  var out={};
  Object.keys(BASE_STATUS).forEach(function(k){ out[k]=Object.assign({active:true},BASE_STATUS[k]); });
  (db.causali||[]).forEach(function(c){
    if(out[c.id]){ if(!out[c.id].fixed) out[c.id].active=c.active!==false; return; }
    var code=String(c.code||c.id).toUpperCase();
    out[c.id]={label:code+" - "+(c.description||""), desc:c.description||code, short:code, color:validColor(c.color)?c.color:"#A99CAD", custom:true, active:c.active!==false};
  });
  STATUS=out;
}
function statusOf(st){ return STATUS[st]||{label:String(st).toUpperCase(),desc:"Causale non disponibile",short:String(st).toUpperCase(),color:"#A99CAD",active:false}; }
function insertCodes(withSmart){ return Object.keys(STATUS).filter(function(k){return k!=="present"&&STATUS[k].active!==false&&(withSmart||k!=="smart");}); }
function luminance(hex){
  var v=[1,3,5].map(function(i){var c=parseInt(hex.slice(i,i+2),16)/255;return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4);});
  return .2126*v[0]+.7152*v[1]+.0722*v[2];
}
/* Bianco sui colori scuri, #2A1033 su quelli chiari. */
function textOn(hex){ var l=luminance(hex); return 1.05/(l+.05) >= (l+.05)/(luminance("#2A1033")+.05) ? "#FFFFFF" : "#2A1033"; }
function colorDistance(a,b){ return Math.sqrt([1,3,5].reduce(function(t,i){var d=parseInt(a.slice(i,i+2),16)-parseInt(b.slice(i,i+2),16);return t+d*d;},0)); }
const ROLE_LABELS = {admin:"Super admin", employee:"Dipendente", viewer:"Dirigente", sector_manager:"Referente"};

const INITIAL_SECTORS = [
  {id:"prevenzione", name:"Settore 4", hasAreas:true},
  {id:"territorio", name:"Settore 7", hasAreas:true}
];
const INITIAL_AREAS = [
  {id:"prev", sectorId:"prevenzione", name:"Prevenzione", color:"#2563eb"},
  {id:"vet", sectorId:"prevenzione", name:"Veterinaria", color:"#dc2626", hidden:true},
  {id:"terr", sectorId:"territorio", name:"Territorio", color:"#2563eb"},
  {id:"conv", sectorId:"territorio", name:"Convenzionata", color:"#dc2626"}
];
/* ---------- Stato applicativo in memoria ---------- */
let db = {
  meta:{version:VERSION, schema:DATA_SCHEMA_VERSION},
  sectors:[...INITIAL_SECTORS],
  areas:[...INITIAL_AREAS],
  users:[],
  events:{},
  eventMeta:{},
  causali:[],
  exSwFull:{},
  exSwPub:{},
  notifications:[],
  requests:[],
  audit:[],
  lastRead:{},
  ruleViolations:{}
};

let currentUser = null;
let adminUser = null;
let page = "calendar";
let selectedDate = defaultDay();
let viewYear = Number(selectedDate.slice(0,4));
let viewMonth = Number(selectedDate.slice(5,7)) - 1;
let selectedSectorId = "prevenzione";
let selectedAreaFilter = "all";
let selectedEmployeeId = null;
let selectedPlanPeriod = "estate";
/* ---------- Icone SVG minimali ---------- */
const ICONS = {
  calendar:'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16"/><path d="M8 3v4M16 3v4"/>',
  beach:'<path d="M3 12a9 9 0 0 1 18 0z"/><path d="M12 3c-3 2-4 5.500-4 9M12 3c3 2 4 5.500 4 9M12 12v8M7.500 20h9"/>',
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6"/>',
  users:'<circle cx="8" cy="8" r="3"/><path d="M2 20c0-3 2.5-5 6-5s6 2 6 5"/><path d="M16 6c1.5.5 2.5 1.8 2.5 3.2S17.5 12 16 12.4"/><path d="M18 16c2 .5 4 2 4 4"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  settings:'<circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M2 12h3M19 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12"/>',
  bell:'<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10.5 20a1.5 1.5 0 0 0 3 0"/>',
  chart:'<path d="M4 20h16"/><path d="M7 20v-6M12 20V8M17 20v-3"/>',
  tag:'<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  building:'<path d="M4 21V4h11v17M15 9h5v12M2 21h20"/><path d="M7.5 8h1M10.5 8h1M7.5 12h1M10.5 12h1M7.5 16h1M10.5 16h1"/>',
  history:'<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
  left:'<path d="M19 12H5M11 6l-6 6 6 6"/>', right:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  close:'<path d="M6 6l12 12M18 6L6 18"/>',
  swap:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 8a7 7 0 0 1 11.6-2L20 9M4 15l2.9 3A7 7 0 0 0 18.5 16"/>',
  print:'<path d="M7 9V3h10v6M7 17H4V9h16v8h-3"/><path d="M7 14h10v7H7z"/>',
  key:'<circle cx="7.5" cy="14.5" r="3.5"/><path d="M10.5 11.5L19 3"/><path d="M17 5l2 2"/>',
  warning:'<path d="M10.3 3.3 2 19h20L13.7 3.3a2 2 0 0 0-3.4 0z"/><line x1="12" y1="10" x2="12" y2="14"/><circle cx="12" cy="17" r=".6" fill="currentColor" stroke="none"/>'
};
function icon(name,extraClass){
  return '<svg class="icon-svg '+(extraClass||"")+'" viewBox="0 0 24 24" aria-hidden="true">'+(ICONS[name]||"")+'</svg>';
}

const app = document.getElementById("app");

/* Data locale (mai UTC): in Italia toISOString sposta il giorno. */
function isoLocal(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function todayStr(){ return isoLocal(new Date()); }
/* Il calendario mostra solo lunedì-venerdì: nel fine settimana si parte dal lunedì. */
function defaultDay(){ var d=new Date(), g=d.getDay(); if(g===6)d.setDate(d.getDate()+2); if(g===0)d.setDate(d.getDate()+1); return isoLocal(d); }

/* ---------- Helper generici ---------- */
function uid(prefix){ prefix = prefix || "id"; return prefix+"-"+Date.now()+"-"+Math.floor(Math.random()*9999); }
function addIfAbsent(arr,item,prepend){
  if(arr.some(function(x){return x.id===item.id;})) return;
  if(prepend) arr.unshift(item); else arr.push(item);
}
function fmt(date){ return date.split("-").reverse().join("/"); }
function htmlEscape(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c];});}
function plainName(u){ return ((u.name||"") + " " + (u.surname||"")).trim(); }
function fullName(u){ return htmlEscape(plainName(u)); }
function sortByName(a,b){ return plainName(a).localeCompare(plainName(b),"it",{sensitivity:"base"}); }
function roleLabel(r){ return ROLE_LABELS[r]||r; }
function sectorName(id){ return htmlEscape(id==="*" ? "Tutti" : ((db.sectors.find(function(s){return s.id===id;})||{}).name || id)); }
function areaName(id){ return !id ? "—" : htmlEscape((id==="all"||id==="*") ? "Tutte" : ((db.areas.find(function(a){return a.id===id;})||{}).name || id)); }
function areaColor(id){ var a=db.areas.find(function(x){return x.id===id;}); return a ? a.color : "#64748b"; }
function sectorById(id){ return db.sectors.find(function(s){return s.id===id;}); }
function isAreaVisible(areaId){
  if(!areaId || areaId==="*" || areaId==="all")return true;
  var area=db.areas.find(function(a){return a.id===areaId;});
  return !!area && area.hidden!==true;
}
/* Solo le aree attive: quelle spente restano gestibili da "Settori e aree". */
function areasOfSector(sectorId){ return db.areas.filter(function(a){return a.sectorId===sectorId && a.hidden!==true;}); }

function createInitialsForUser(name,surname){
  var a=(name||"").trim()[0]||"", b=(surname||"").trim()[0]||"";
  return (a+b).toUpperCase() || "??";
}

/* ---------- Date / calendario ---------- */
function dateKey(day){ return viewYear+"-"+String(viewMonth+1).padStart(2,"0")+"-"+String(day).padStart(2,"0"); }
function monthName(){ return new Date(viewYear,viewMonth,1).toLocaleDateString("it-IT",{month:"long",year:"numeric"}).replace(/^./,function(c){return c.toUpperCase();}); }
function daysInMonth(){ return new Date(viewYear,viewMonth+1,0).getDate(); }
function monthKeyOf(date){ return date.slice(0,7); }
const holidaysCache={};
function holidaysFor(y){
  if(holidaysCache[y]) return holidaysCache[y];
  var h={};
  [["01-01","Capodanno"],["01-06","Epifania"],["04-25","Festa della Liberazione"],
   ["05-01","Festa dei Lavoratori"],["06-02","Festa della Repubblica"],["08-15","Ferragosto"],
   ["11-01","Tutti i Santi"],["12-08","Immacolata"],["12-25","Natale"],["12-26","Santo Stefano"]
  ].forEach(function(pair){h[y+"-"+pair[0]]=pair[1];});
  h[y+"-07-16"]="San Vitaliano";
  // San Francesco d'Assisi: di nuovo festivo nazionale dal 2026.
  if(y>=2026) h[y+"-10-04"]="San Francesco";
  var e=easterSunday(y); e.setDate(e.getDate()+1);
  h[isoLocal(e)]="Lunedì dell’Angelo";
  holidaysCache[y]=h;
  return h;
}
function easterSunday(y){
  var a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),hh=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-hh-k)%7,m=Math.floor((a+11*hh+22*l)/451),em=Math.floor((hh+l-7*m+114)/31),ed=((hh+l-7*m+114)%31)+1;
  return new Date(y,em-1,ed);
}
function isWeekend(date){ var d=new Date(date+"T00:00:00").getDay(); return d===0||d===6; }
function isHoliday(date){ return holidaysFor(Number(date.slice(0,4)))[date]; }
function isBlockedDay(date){ return isWeekend(date)||isHoliday(date); }
function weekDates(date){
  var d=new Date(date+"T00:00:00"), day=(d.getDay()+6)%7, monday=new Date(d);
  monday.setDate(d.getDate()-day);
  var out=[];
  for(var i=0;i<5;i++){ var x=new Date(monday); x.setDate(monday.getDate()+i); out.push(isoLocal(x)); }
  return out;
}

/* ---------- Codici evento ---------- */
function ferieCodes(){ return ["c01","c02","f14"]; }
function isFerieCode(st){ return ferieCodes().indexOf(st)>=0; }
function normalizeEventCode(st){
  if(st==="ferie") return "c01";
  if(st==="malattia"||st==="a01") return "altro";
  if(st==="permesso") return "f14";
  return st;
}
function eventFor(date,userId){
  if(isBlockedDay(date)) return "blocked";
  return normalizeEventCode((db.events[date] && db.events[date][userId]) || "present");
}
function isAbsent(st){ return st!=="present" && st!=="blocked"; }
/* ---------- Permessi ---------- */
function isWorker(u){ return u.role==="employee" || u.role==="sector_manager"; }
function canManageUsers(){ return currentUser && currentUser.role==="admin"; }
function canModifyUserEvents(userId){
  var u=db.users.find(function(x){return x.id===userId;});
  if(!u||!isWorker(u)) return false;
  if(currentUser.role==="admin") return true;
  if(currentUser.role==="sector_manager") return (currentUser.editableAreaIds||[]).indexOf(u.areaId)>=0;
  if(currentUser.role==="employee") return currentUser.id===u.id;
  return false;
}
function canEditEmployeeData(userId){
  var u=db.users.find(function(x){return x.id===userId;});
  if(!u) return false;
  if(currentUser.role==="admin") return true;
  if(currentUser.role==="sector_manager") return (currentUser.editableAreaIds||[]).indexOf(u.areaId)>=0;
  return false;
}
function canEditProtectedData(){ return currentUser.role==="admin"; }

/* Settori che la persona può consultare. */
function mySectorIds(){
  if(!currentUser) return [];
  var ids;
  if(currentUser.role==="admin") ids=db.sectors.map(function(s){return s.id;});
  else if(currentUser.role==="viewer") ids=(currentUser.visibleSectorIds||[]).slice();
  else if(currentUser.role==="sector_manager") ids=(currentUser.editableAreaIds||[]).map(function(aid){var a=db.areas.find(function(x){return x.id===aid;});return a&&a.hidden!==true?a.sectorId:null;});
  else ids=[currentUser.sectorId];
  return Array.from(new Set(ids.filter(Boolean)));
}
/* Aree attive del settore che la persona può consultare. */
function myAreas(sectorId){
  return areasOfSector(sectorId).filter(function(a){return currentUser.role!=="sector_manager"||(currentUser.editableAreaIds||[]).indexOf(a.id)>=0;});
}
/* Un referente vede tutte le proprie aree, anche in settori diversi. */
function inMyScope(u){
  if(currentUser.role==="admin") return true;
  if(currentUser.role==="viewer") return (currentUser.visibleSectorIds||[]).indexOf(u.sectorId)>=0;
  if(currentUser.role==="sector_manager") return (currentUser.editableAreaIds||[]).indexOf(u.areaId)>=0;
  return u.sectorId===currentUser.sectorId;
}
function visibleUsers(includeViewers){
  return db.users.filter(function(u){
    if(!u.approved||u.role==="admin"||!isAreaVisible(u.areaId)) return false;
    if(!includeViewers && !isWorker(u)) return false;
    if(!inMyScope(u)) return false;
    return (!selectedSectorId||selectedSectorId==="all"||u.sectorId===selectedSectorId) &&
           (selectedAreaFilter==="all"||u.areaId===selectedAreaFilter);
  });
}

/* ---------- Audit / notifiche ---------- */
function addAudit(text){
  var entry={id:uid("audit"), at:new Date().toLocaleString("it-IT"), atTs:Date.now(), by:adminUser?plainName(adminUser):(currentUser?plainName(currentUser):"Sistema"), text:text};
  db.audit.unshift(entry);
  db.audit=db.audit.slice(0,80);
  queueAuditWrite(entry);
}
function managesWholeSector(u,sectorId){
  var allAreas=areasOfSector(sectorId).map(function(a){return a.id;});
  return allAreas.length>0 && allAreas.every(function(a){return (u.editableAreaIds||[]).indexOf(a)>=0;});
}
function personSectorAreaLabel(u){
  if(u.role==="viewer") return (u.visibleSectorIds||[]).map(sectorName).join(" e ")||sectorName(u.sectorId);
  if(u.role==="sector_manager"){
    var editable=u.editableAreaIds||[];
    return editable.length ? editable.map(areaName).join(" e ") : areaName(u.areaId);
  }
  return sectorName(u.sectorId)+' / '+areaName(u.areaId);
}
function pendingAdminCount(){
  if(!currentUser||currentUser.role!=="admin") return 0;
  return pendingRegistrations().length + db.requests.filter(function(r){return r.status==="pending";}).length;
}
function pendingRegistrations(){ return db.users.filter(function(u){return !u.approved;}); }
/* Regole SW: limite personale configurabile dal Super Admin; per area
   massimo due nello stesso giorno e una sola giornata doppia per settimana
   (segnalazioni non bloccanti). Aree diverse non si influenzano. */
function smartWeeklyLimit(u){
  var n=Number(u&&u.swDaysPerWeek);
  return Number.isInteger(n)&&n>=1&&n<=5?n:1;
}
function validateSmartRule(date,userId){
  if(isBlockedDay(date)) return {ok:false,message:"Non puoi inserire smart working su sabato, domenica o festivo."};
  var u=db.users.find(function(x){return x.id===userId;});
  if(!u)return {ok:false,message:"Utente non trovato."};
  var limit=smartWeeklyLimit(u);
  var already=weekDates(date).filter(function(d){return d!==date&&eventFor(d,userId)==="smart";});
  if(already.length>=limit)return {ok:false,message:plainName(u)+" ha già raggiunto il limite di "+limit+" giorn"+(limit===1?"o":"i")+" di smart working questa settimana. Il limite è modificabile solo dal Super Admin."};
  return {ok:true};
}
function countSmartArea(date,areaId){
  return db.users.filter(function(u){return u.approved&&isWorker(u)&&u.areaId===areaId&&eventFor(date,u.id)==="smart";}).length;
}
function computedSmartRuleErrors(date){
  if(isBlockedDay(date))return [];
  var errors=[],week=weekDates(date);
  // Il calendario mostra solo le anomalie delle aree che l'utente può vedere.
  var visibleAreas=new Set(visibleUsersForCalendar().map(function(u){return u.areaId;}));
  db.areas.forEach(function(a){
    if(!visibleAreas.has(a.id))return;
    var n=countSmartArea(date,a.id);
    if(n>2)errors.push("Area "+a.name+": "+n+" persone in SW il "+fmt(date)+" (massimo 2 nello stesso giorno).");
    var doubles=week.filter(function(d){return countSmartArea(d,a.id)>=2;});
    if(n>=2&&doubles.length>1)errors.push("Area "+a.name+": SW contemporaneo in più di un giorno della settimana ("+doubles.map(fmt).join(", ")+"). Massimo una giornata doppia.");
  });
  return errors;
}
function smartRuleErrorsForDay(date){return computedSmartRuleErrors(date);}
function refreshRuleViolations(date){
  if(!db.ruleViolations)db.ruleViolations={};
  weekDates(date).forEach(function(d){var errs=smartRuleErrorsForDay(d);if(errs.length)db.ruleViolations[d]=errs;else delete db.ruleViolations[d];});
}

function planPeriods(){
  var today=todayStr();
  var y=Number(today.slice(0,4));
  var m=Number(today.slice(5,7));
  // Estate: se siamo dopo settembre, mostra l'estate dell'anno prossimo
  var yEstate=(m>=10)?y+1:y;
  // Natale: se siamo dopo dicembre (gennaio), mostra natale dell'anno in corso
  var yNatale=(m<=1)?y-1:y;
  // Pasqua: i mesi toccati dalle due settimane attorno a Pasqua (nel 2027: marzo e aprile)
  function pasqua(anno){
    var e=easterSunday(anno),da=new Date(e),a=new Date(e);da.setDate(da.getDate()-7);a.setDate(a.getDate()+7);
    return {mesi:Array.from(new Set([isoLocal(da).slice(0,7),isoLocal(a).slice(0,7)])),fine:isoLocal(a)};
  }
  var pq=pasqua(y); if(today>pq.fine) pq=pasqua(y+1);
  return {
    estate:[yEstate+"-06",yEstate+"-07",yEstate+"-08",yEstate+"-09"],
    natale:[yNatale+"-12",(yNatale+1)+"-01"],
    pasqua:pq.mesi
  };
}
