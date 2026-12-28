/* =========================================================
   Gestione Personale v220 - interfaccia
   ========================================================= */

let calendarView = "settore";      // settore | personale
let planView = "week";              // week | people
let sheet = null;                  // pannello aperto: {type, ...}
let sceneNote = null;              // persona toccata nella scena
let busy = false;

const desk = window.matchMedia("(min-width: 900px)");
function el(id){ return document.getElementById(id); }
function ico(name){ return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">'+(ICONS[name]||"")+'</svg>'; }
function dayTitle(date){ return new Date(date+"T00:00:00").toLocaleDateString("it-IT",{weekday:"long",day:"numeric",month:"long"}).replace(/^./,function(c){return c.toUpperCase();}); }
function dateTime(t){ var ms=stampMs(t); return ms?new Date(ms).toLocaleString("it-IT",{day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit"}):""; }
function plural(n,one,many){ return n+" "+(n===1?one:many); }
function chip(st){ var s=statusOf(st); return '<span class="code" style="background:'+s.color+';color:'+textOn(s.color)+'">'+htmlEscape(s.short)+'</span>'; }
function initials(u){ return htmlEscape(u.initials||createInitialsForUser(u.name,u.surname)); }
function act(name,arg,arg2){ return ' data-a="'+name+'"'+(arg!==undefined?' data-x="'+htmlEscape(arg)+'"':"")+(arg2!==undefined?' data-y="'+htmlEscape(arg2)+'"':""); }

/* Aggiorna una zona solo se è cambiata: neve, alberi e luci non ripartono. */
const regions = {};
function setRegion(id,html){
  var n=el(id); if(!n||(regions[id]===html&&n.dataset.ok)) return false;
  var f=n.contains(document.activeElement)?document.activeElement.dataset:null, key=f&&f.a?[f.a,f.x]:null;
  regions[id]=html; n.innerHTML=html; n.dataset.ok="1";
  if(key){ var again=[...n.querySelectorAll("[data-a]")].find(function(x){return x.dataset.a===key[0]&&x.dataset.x===key[1];}); if(again)again.focus({preventScroll:true}); }
  // Neve, foglie e luci riprendono dallo stesso punto.
  if(id==="scene"&&n.getAnimations) n.getAnimations({subtree:true}).forEach(function(a){try{a.startTime=0;}catch(e){}});
  return true;
}

let toastTimer=null;
function toast(text,bad){
  var t=el("toast"); if(!t){t=document.createElement("div");t.id="toast";t.setAttribute("role","status");document.body.appendChild(t);}
  t.textContent=text; t.className="show"+(bad?" bad":"");
  clearTimeout(toastTimer); toastTimer=setTimeout(function(){t.className="";},bad?6000:3200);
}
function errorText(e){
  if(e&&(e.code==="sw-limit"||e.code==="reason")) return e.message;
  if(e&&e.code==="permission-denied") return "Operazione non consentita. Controlla i permessi e le regole Firestore.";
  if(e&&e.code==="unavailable") return "Connessione assente. Riprova.";
  return "Salvataggio non riuscito. Controlla la connessione e riprova.";
}
/* Conferma dentro l'app: torna true o false. */
let confirmDone=null;
function ask(title,text,button,danger){
  return new Promise(function(done){
    if(confirmDone)confirmDone(false);
    confirmDone=done;
    var box=el("confirm"); if(!box){box=document.createElement("div");box.id="confirm";document.body.appendChild(box);}
    box.innerHTML='<div class="backdrop top"'+act("confirmNo")+'></div><div class="dialog small" role="alertdialog" aria-modal="true" aria-labelledby="cfT"><h2 id="cfT">'+htmlEscape(title)+'</h2><p>'+htmlEscape(text)+'</p><div class="actions"><button class="btn line"'+act("confirmNo")+'>Annulla</button><button class="btn '+(danger?"danger":"main")+'"'+act("confirmYes")+'>'+htmlEscape(button)+'</button></div></div>';
    box.querySelector(".btn.line").focus();
  });
}
function closeConfirm(v){ var d=confirmDone; confirmDone=null; if(el("confirm"))el("confirm").innerHTML=""; if(d)d(v); }

/* =========================================================
   SCENA IN ALTO: UFFICIO, CASA, FERIE, MISSIONE
   ========================================================= */
const SEASONS = {
  inverno:{sky:"#2A1033", ground:"#FFFFFF", fall:"snow", ink:"#FFFFFF"},
  primavera:{sky:"#FFC9DC", ground:"#6DAF4F", fall:"petal", ink:"#2A1033"},
  estate:{sky:"#FFC83D", ground:"#3E7A3A", fall:"", ink:"#2A1033"},
  autunno:{sky:"#F6A04D", ground:"#8A4B1C", fall:"leaf", ink:"#2A1033"}
};
function seasonOf(m){ return m===12||m<=2?"inverno":m<=5?"primavera":m<=8?"estate":"autunno"; }
function fallHtml(kind){
  if(!kind) return "";
  var out="";
  for(var i=0;i<22;i++){
    var left=(i*37+11)%100, dur=9+(i*7)%8, delay=-((i*53)%17), size=3+(i*5)%4, drift=((i*29)%50)-25;
    out+='<i style="left:'+left+'%;--d:'+dur+'s;--w:'+delay+'s;--s:'+size+'px;--x:'+drift+'px;--t:'+((i*41)%88)+'%"></i>';
  }
  return '<div class="fall '+kind+'" aria-hidden="true">'+out+'</div>';
}
/* ---- Persone: oggetti di norma, avatar solo dove permesso ---- */
const AV_SKIN=["#FBD9BF","#F0BE97","#D99A6C","#A9683F","#6E4228"];
const AV_HAIR={nero:"#231A1E",castano:"#6B3F26",biondo:"#E8B84A",rosso:"#B5482A",grigio:"#A9A6AD"};
const AV_SHIRT=["#D4145A","#0E9AA7","#7B2CBF","#5B8C0A","#E07A1F","#3F5C8A"];
const AV_STYLE={corti:"Corti",caschetto:"A caschetto",lunghi:"Lunghi",ricci:"Ricci",raccolti:"Raccolti",calvo:"Calvo"};
const AV_BEARD={no:"Senza",corta:"Corta",lunga:"Lunga",baffi:"Baffi"};
function avatarOf(u){ return Object.assign({sex:"m",hair:"corti",color:"castano",beard:"no",glasses:false,skin:0,shirt:5},u.avatar||{}); }
/* Nome nelle caselle: quello scelto dall'admin, altrimenti il nome; se è doppio si aggiunge l'iniziale. */
function boxName(u){
  if(u.label) return htmlEscape(u.label);
  var twin=db.users.some(function(x){return x.id!==u.id&&x.approved&&x.sectorId===u.sectorId&&(x.name||"").toLowerCase()===(u.name||"").toLowerCase();});
  return htmlEscape(u.name+(twin&&u.surname?" "+u.surname.charAt(0)+".":""));
}
function avHead(a,y,sun){
  var h=AV_HAIR[a.color], s=AV_SKIN[a.skin], back="", front="";
  if(a.hair==="lunghi") back='<path d="M32 31C29 8 71 8 68 31L72 62Q50 70 28 62Z" fill="'+h+'"/>';
  if(a.hair==="caschetto") back='<path d="M32 31C29 8 71 8 68 31L69 46Q50 53 31 46Z" fill="'+h+'"/>';
  if(a.hair==="raccolti") back='<circle cx="50" cy="9" r="8" fill="'+h+'"/>';
  if(a.hair==="ricci") back=[[34,24],[33,34],[40,15],[50,11],[60,15],[66,24],[67,34]].map(function(p){return '<circle cx="'+p[0]+'" cy="'+p[1]+'" r="8" fill="'+h+'"/>';}).join("");
  if(a.hair==="corti"||a.hair==="raccolti") front='<path d="M34 32C31 11 69 11 66 32C64 25 58 22 50 23C42 22 36 25 34 32Z" fill="'+h+'"/>';
  if(a.hair==="lunghi"||a.hair==="caschetto") front='<path d="M33 36C31 14 47 12 53 17C62 14 68 22 67 36C64 29 59 27 54 22C48 28 38 28 33 36Z" fill="'+h+'"/>';
  if(a.hair==="ricci") front=[[41,20],[50,18],[59,20]].map(function(p){return '<circle cx="'+p[0]+'" cy="'+p[1]+'" r="6" fill="'+h+'"/>';}).join("");
  var beard=a.beard==="lunga"?'<path d="M35 33C36 60 64 60 65 33C62 41 57 39 50 39C43 39 38 41 35 33Z" fill="'+h+'"/>':a.beard==="corta"?'<path d="M35 34C36 52 64 52 65 34C62 42 57 40 50 40C43 40 38 42 35 34Z" fill="'+h+'" opacity=".85"/>':a.beard==="baffi"?'<path d="M42 41Q46 37 50 39Q54 37 58 41Q54 42 50 41Q46 42 42 41Z" fill="'+h+'"/>':"";
  var ink="#2A1033";
  var eyes=sun?'<path d="M36 28H64" stroke="'+ink+'" stroke-width="2"/><rect x="37" y="27" width="11" height="8" rx="3.5" fill="'+ink+'"/><rect x="52" y="27" width="11" height="8" rx="3.5" fill="'+ink+'"/>':
    '<circle cx="43.500" cy="31" r="2" fill="'+ink+'"/><circle cx="56.500" cy="31" r="2" fill="'+ink+'"/>'+
    (a.sex==="f"?'<path d="M40 26.500Q43 24 46.500 25.800M53.500 25.800Q57 24 60 26.500M41.500 31.500l-2.300 .6M58.500 31.500l2.300 .6" fill="none" stroke="'+ink+'" stroke-width="1.200" stroke-linecap="round"/>':'<path d="M40.500 26.500h6M53.500 26.500h6" stroke="'+ink+'" stroke-width="1.700" stroke-linecap="round" opacity=".7"/>')+
    (a.glasses?'<g fill="none" stroke="'+ink+'" stroke-width="1.700"><circle cx="43.500" cy="31" r="5.500"/><circle cx="56.500" cy="31" r="5.500"/><path d="M49 31h2"/></g>':"");
  var mouth='<path d="M45 42Q50 '+(sun?48:46.5)+' 55 42" fill="none" stroke="'+(a.sex==="f"?"#B3123F":a.beard==="lunga"||a.beard==="corta"?"#fff":"#7A3B34")+'" stroke-width="2" stroke-linecap="round"/>';
  return {back:'<g transform="translate(0 '+y+')">'+back+'</g>',
    top:'<g class="ahead"><g transform="translate(0 '+y+')"><rect x="45" y="42" width="10" height="13" fill="'+s+'"/><circle cx="34.500" cy="33" r="3" fill="'+s+'"/><circle cx="65.500" cy="33" r="3" fill="'+s+'"/><path d="M35 29C35 12 65 12 65 29C65 43 58 50 50 50C42 50 35 43 35 29Z" fill="'+s+'"/>'+beard+front+eyes+mouth+'</g></g>'};
}
function deskSvg(){ return '<rect x="16" y="80" width="68" height="7" rx="2" fill="#C98A55"/><rect x="19" y="87" width="62" height="19" fill="#9A5F38"/><rect x="57" y="91" width="19" height="11" rx="1.500" fill="#B57445"/><path d="M64 96h5" stroke="#5E3720" stroke-width="2" stroke-linecap="round"/>'; }
function avatarSvg(u,pose){
  var a=avatarOf(u), s=AV_SKIN[a.skin], c=AV_SHIRT[a.shirt], h, out;
  var svg=function(x){return '<svg viewBox="15 0 70 108" aria-hidden="true">'+x+'</svg>';};
  var hand=function(x,y){return '<circle cx="'+x+'" cy="'+y+'" r="4.500" fill="'+s+'"/>';};
  var neck=a.sex==="f"?'<path d="M42 0Q50 11 58 0Z" fill="'+s+'"/>':'<path d="M44 0L50 8L56 0Z" fill="#fff"/>';
  if(pose==="desk"){
    h=avHead(a,4);
    return svg('<rect x="25" y="44" width="50" height="40" rx="10" fill="#474E57"/>'+h.back+'<path d="M23 82C22 62 34 57 50 57C66 57 78 62 77 82Z" fill="'+c+'"/><g transform="translate(0 57)">'+neck+'</g>'+h.top+
      deskSvg()+'<g class="type">'+hand(29,79)+hand(71,79)+'</g><rect x="33" y="60" width="34" height="21" rx="3" fill="#B9C0C8"/><rect x="33" y="60" width="34" height="21" rx="3" fill="none" stroke="#8D96A1" stroke-width="1.500"/><circle cx="50" cy="70" r="2.800" fill="#fff"/><rect x="29" y="79.500" width="42" height="3" rx="1.500" fill="#8D96A1"/>');
  }
  if(pose==="sofa"){
    h=avHead(a,1);
    return svg('<rect x="20" y="30" width="60" height="64" rx="17" fill="#2563EB"/><path d="M28 40Q50 33 72 40" fill="none" stroke="#5B8DF5" stroke-width="2.500" stroke-linecap="round"/>'+h.back+
      '<rect x="22" y="80" width="56" height="17" rx="6" fill="#1D4FC4"/><path d="M29 82C27 60 36 54 50 54C64 54 73 60 71 82Z" fill="'+c+'"/><g transform="translate(0 54)">'+neck+'</g>'+h.top+
      '<path d="M36 82V101M64 82V101" stroke="#3B4149" stroke-width="11" stroke-linecap="round"/><path d="M32 80H68" stroke="#3B4149" stroke-width="12" stroke-linecap="round"/><path d="M31 104h9M60 104h9" stroke="#2A1033" stroke-width="5" stroke-linecap="round"/>'+
      '<rect x="35" y="60" width="30" height="19" rx="2.500" fill="#DDE3EA" stroke="#9AA3AE" stroke-width="1.500"/><circle cx="50" cy="69" r="2.500" fill="#2563EB"/><g class="type">'+hand(32,77)+hand(68,77)+'</g>'+
      '<rect x="15" y="62" width="13" height="40" rx="6.500" fill="#1D4FC4"/><rect x="72" y="62" width="13" height="40" rx="6.500" fill="#1D4FC4"/>');
  }
  h=avHead(a,-1,pose==="ferie");
  var body='<path d="M42 78V99M58 78V99" stroke="'+(pose==="ferie"?s:"#3B4149")+'" stroke-width="10" stroke-linecap="round"/>'+(pose==="ferie"?'<path d="M34 74H66L67 90H52L50 83L48 90H33Z" fill="#0E9AA7"/>':"")+'<path d="M38 104h8M54 104h8" stroke="#2A1033" stroke-width="5" stroke-linecap="round"/>'+
    '<path d="M33 80L32 60C33 53 42 52 50 52C58 52 67 53 68 60L67 80Z" fill="'+c+'"/>'+(pose==="ferie"?'<g fill="#fff" opacity=".85"><circle cx="40" cy="62" r="2.200"/><circle cx="58" cy="60" r="2.200"/><circle cx="50" cy="68" r="2.200"/><circle cx="40" cy="74" r="2.200"/><circle cx="60" cy="73" r="2.200"/></g>':"")+'<g transform="translate(0 52)">'+neck+'</g>';
  var arm=function(d){return '<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>';};
  var down=arm("M34 59L27 75")+hand(26,80), extra="";
  if(pose==="ferie") extra=down+'<g class="cheers">'+arm("M66 60L76 70L77 62")+'<path d="M67 36H87L77 49Z" fill="#fff" opacity=".95"/><path d="M70 39.500H84L77 48Z" fill="#FF6B35"/><path d="M77 49V57M73 58h8" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M79 41L84 27" stroke="#D4145A" stroke-width="2" stroke-linecap="round"/><circle cx="69.500" cy="35.500" r="3.600" fill="#FFC83D" stroke="#E07A1F" stroke-width="1.200"/>'+hand(77,58)+'</g>';
  else if(pose==="missione") extra=down+arm("M66 59L72 72")+'<path d="M69 81V77H79V81" fill="none" stroke="#2A1033" stroke-width="2.500"/><rect x="62" y="81" width="24" height="24" rx="3.500" fill="#00B84A"/><path d="M67.500 81V105M80.500 81V105" stroke="#08783A" stroke-width="2.500"/>'+hand(74,77);
  else extra=down+arm("M66 59L73 75")+hand(74,80);
  return svg(h.back+body+h.top+extra);
}
/* ---- Oggetti al posto delle persone ---- */
/* Di norma solo oggetti. L'avatar esiste solo se il Super Admin lo permette nel settore e la persona lo attiva. */
function avatarsIn(sectorId){ var x=sectorById(sectorId); return !!x&&x.avatars===true; }
function hasAvatar(u){ return avatarsIn(u.sectorId)&&u.avatarOn===true; }
function objectSvg(pose,color){
  var x="";
  if(pose==="desk") x='<rect x="44" y="70" width="12" height="9" fill="#8D96A1"/><rect x="33" y="77" width="34" height="4" rx="2" fill="#8D96A1"/><rect x="15" y="32" width="70" height="41" rx="5" fill="#3B4149"/><rect x="18" y="35" width="64" height="35" rx="2" fill="#fff"/>'+deskSvg();
  else if(pose==="sofa") x='<rect x="20" y="26" width="60" height="68" rx="17" fill="#2563EB"/><path d="M28 36Q50 29 72 36" fill="none" stroke="#5B8DF5" stroke-width="2.500" stroke-linecap="round"/><path d="M26 98v6M74 98v6" stroke="#2A1033" stroke-width="5" stroke-linecap="round"/><rect x="22" y="82" width="56" height="17" rx="6" fill="#1D4FC4"/>'+
    '<rect x="15" y="62" width="13" height="40" rx="6.500" fill="#1D4FC4"/><rect x="72" y="62" width="13" height="40" rx="6.500" fill="#1D4FC4"/><rect x="16" y="46" width="68" height="34" rx="4" fill="#3B4149"/><rect x="19" y="49" width="62" height="28" rx="1.500" fill="#fff"/><rect x="14" y="79" width="72" height="5" rx="2.500" fill="#B9C0C8"/>';
  // Ferie: ombrellone sulla sabbia con il telo mare appeso
  else if(pose==="ferie") x='<ellipse cx="50" cy="101" rx="35" ry="6.500" fill="#F2D08B"/><path d="M50 12V101" stroke="#9A5F38" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="10" r="3.500" fill="#9A5F38"/>'+
    '<path d="M15 48C15 1 85 1 85 48Q79 42 73.300 48Q67.500 42 61.700 48Q56 42 50 48Q44 42 38.300 48Q32.500 42 26.700 48Q21 42 15 48Z" fill="#fff"/><path d="M26.700 48C28 24 38 12.500 50 12.500C44 18 38.500 30 38.300 48Q32.500 42 26.700 48ZM61.700 48C61.500 30 56 18 50 12.500C62 12.500 72 24 73.300 48Q67.500 42 61.700 48Z" fill="#FF4F6D"/><path d="M15 48C15 1 85 1 85 48" fill="none" stroke="#FF4F6D" stroke-width="2"/>'+
    '<rect x="15" y="55" width="70" height="37" rx="3" fill="'+color+'"/><path d="M15 58.500H85M15 88.500H85" stroke="#fff" stroke-width="2.500"/><g fill="#fff"><circle cx="27" cy="55" r="2.600"/><circle cx="73" cy="55" r="2.600"/></g><circle cx="76" cy="98" r="6.500" fill="#fff"/><path d="M76 91.500A6.500 6.500 0 0 1 82.500 98H76ZM76 104.500A6.500 6.500 0 0 1 69.500 98H76Z" fill="#2563EB"/>';
  else if(pose==="missione") x='<path d="M38 44V29Q38 26 41 26H59Q62 26 62 29V44" fill="none" stroke="#2A1033" stroke-width="4.500"/><rect x="15" y="42" width="70" height="59" rx="8" fill="#00B84A"/><path d="M28 42V101M72 42V101" stroke="#08783A" stroke-width="5"/><circle cx="28" cy="103" r="3.500" fill="#2A1033"/><circle cx="72" cy="103" r="3.500" fill="#2A1033"/><rect x="18" y="56" width="64" height="30" rx="4" fill="#fff"/>';
  // Altro: un semplice cartello su un palo, del colore della causale
  else x='<rect x="46" y="78" width="8" height="27" fill="#9A5F38"/><ellipse cx="50" cy="105" rx="16" ry="2.500" fill="#2A1033" opacity=".18"/><rect x="15" y="44" width="70" height="40" rx="6" fill="'+color+'"/><rect x="18.500" y="47.500" width="63" height="33" rx="3.500" fill="#fff"/>';
  return '<svg viewBox="15 0 70 108" aria-hidden="true">'+x+'</svg>';
}
/* Figura con il nome scritto sopra: sullo schermo, sul telo, sulla valigia; per gli avatar su una targhetta in basso. */
function figure(u,pose,st,avatar){
  var s=statusOf(st), c="#2A1033", bg="";
  if(avatar){ if(st==="present") bg="#fff"; else { bg=s.color; c=textOn(s.color); } }
  else if(pose==="ferie") c=textOn(s.color);
  else if(pose==="sofa") c="#1D4FC4"; else if(pose==="missione") c="#08783A";
  return (avatar?avatarSvg(u,pose):objectSvg(pose,s.color))+'<b class="nm '+(avatar?"plate":"on-"+pose)+'" style="color:'+c+(bg?";background:"+bg:"")+'"><span>'+boxName(u)+'</span></b>';
}
/* I nomi usano il carattere più grande che entra nello spazio dell'oggetto. */
function fitNames(){
  document.querySelectorAll(".nm").forEach(function(n){
    var t=n.firstChild, w=n.clientWidth-2, z=Math.min(n.clientHeight*.92,desk.matches?27:20); if(w<=0) return;
    t.style.fontSize=z+"px"; var r=t.offsetWidth; if(r>w) t.style.fontSize=Math.max(6,Math.floor(z*w/r*2)/2)+"px";
  });
}
function poseOf(st){ return st==="present"?"desk":st==="smart"?"sofa":isFerieCode(st)?"ferie":st==="a14"?"missione":"altro"; }
function avCell(u,date,pose){
  var st=eventFor(date,u.id);
  return '<button class="av '+pose+(sceneNote===u.id?" sel":"")+'"'+act("window",u.id)+' aria-label="'+fullName(u)+': '+htmlEscape(statusOf(st).desc)+'">'+figure(u,pose,st,hasAvatar(u))+'</button>';
}
/* Finestra di casa a due ante, luminosa, con i fiori sul davanzale. Niente tende e niente croce. */
function homeWindow(w){
  var f=["#FF5C8A","#FFC83D","#FF7A3D","#FFFFFF","#FF5C8A"];
  return '<svg class="hwin" style="left:'+w+'%" viewBox="0 0 60 44" aria-hidden="true"><rect x="7" y="1" width="46" height="34" rx="3" fill="#fff"/><rect x="10.500" y="4.500" width="18" height="27" rx="1" fill="#8FD3FF"/><rect x="31.500" y="4.500" width="18" height="27" rx="1" fill="#8FD3FF"/><circle cx="43" cy="12" r="4" fill="#FFD84D"/><path d="M13 14h9M16 11.500h5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'+
    '<g fill="#4FA63C">'+[12,21,30,39,48].map(function(x){return '<circle cx="'+x+'" cy="34" r="4.500"/>';}).join("")+'</g>'+[12,21,30,39,48].map(function(x,k){return '<circle cx="'+x+'" cy="'+(k%2?29:31)+'" r="3.600" fill="'+f[k]+'"/><circle cx="'+x+'" cy="'+(k%2?29:31)+'" r="1.300" fill="#E07A1F"/>';}).join("")+
    '<rect x="5" y="36" width="50" height="7" rx="2" fill="#B8693D"/></svg>';
}
/* Da sinistra: ufficio, smart working, ferie, missione, altro. Una fila sola finché i nomi
   si leggono; con più persone le file diventano due o più, separate e mai sovrapposte.
   Ogni persona occupa sempre la stessa larghezza. */
function sceneHtml(date,users,head){
  users=users||[];
  var month=Number(date.slice(5,7)), s=SEASONS[seasonOf(month)], hol=isHoliday(date), n=Math.max(users.length,1), big=desk.matches;
  var W=Math.min(document.documentElement.clientWidth,1240), rowsN=Math.ceil(n/Math.floor(W/(big?70:43))), cols=Math.ceil(n/rowsN), cell=W/cols;
  var w=Math.floor(Math.min(cell-(big?8:2),big?(rowsN>1?96:138):84)), H=Math.round(w*108/70+(big?62:38)), g=dayGroups(date,users);
  var all=[["office",g.present],["home",g.smart],["sky",byCode(date,g.away)]].reduce(function(t,z){return t.concat(z[1].map(function(u){return {z:z[0],u:u};}));},[]), rows="";
  if(hol||!users.length) rows='<div class="stage" style="height:'+H+'px"><div class="zone sky holi" style="width:100%"><div class="bg">'+fallHtml(s.fall)+'</div>'+(hol?'<strong>'+hol+'</strong><span>Ufficio chiuso</span>':"")+'</div></div>';
  else for(var i=0;i<all.length;i+=cols){
    // Misure in percentuale: se compare la barra di scorrimento la fila si adatta e non viene tagliata.
    var part=all.slice(i,i+cols), html="", from=0;
    ["office","home","sky"].forEach(function(z){
      var list=part.filter(function(p){return p.z===z;}); if(!list.length) return;
      var last=part[part.length-1].z===z;
      var span=last?cols-from:list.length; from+=list.length;
      html+='<div class="zone '+z+'" style="'+"width:"+(100*span/cols).toFixed(4)+'%"><div class="bg">'+(z==="home"?homeWindow(50*list.length/span):z==="sky"?fallHtml(s.fall)+'<div class="gnd"></div>':"")+'</div>'+
        list.map(function(p){return '<div class="slot" style="width:'+(100/span).toFixed(4)+'%">'+avCell(p.u,date,poseOf(eventFor(date,p.u.id)))+'</div>';}).join("")+'</div>';
    });
    rows+='<div class="stage" style="height:'+H+'px">'+html+'</div>';
  }
  return '<div class="scene avs" style="--sky:'+(hol?"#C81E1E":s.sky)+';--ground:'+s.ground+';--fg:'+(hol?"#FFFFFF":s.ink)+';--a:'+w+'px"><div class="scene-in">'+(head||"")+rows+'</div></div>';
}
/* Pagina di accesso: gli stessi oggetti, con scritto dove si è. */
function loginScene(){
  var month=Number(todayStr().slice(5,7)), s=SEASONS[seasonOf(month)], big=desk.matches;
  var item=function(pose,color,text,ink,w){return '<div class="slot" style="width:'+(w||100)+'%"><span class="av">'+objectSvg(pose,color)+'<b class="nm on-'+pose+'" style="color:'+ink+'"><span>'+text+'</span></b></span></div>';};
  var zone=function(cls,w,bg,html){return '<div class="zone '+cls+'" style="width:'+w+'%"><div class="bg">'+bg+'</div>'+html+'</div>';};
  return '<div class="scene avs" style="--sky:'+s.sky+';--ground:'+s.ground+';--fg:'+s.ink+';--a:'+(big?138:84)+'px"><div class="scene-in"><div class="stage" style="height:'+(big?300:178)+'px">'+
    zone("office",25,"",item("desk","","Ufficio","#2A1033"))+zone("home",25,homeWindow(50),item("sofa","","Casa","#1D4FC4"))+
    zone("sky",50,fallHtml(s.fall)+'<div class="gnd"></div>',item("ferie","#F97316","Ferie","#2A1033",50)+item("missione","","Missione","#08783A",50))+'</div></div></div>';
}
/* ---- Profilo: ognuno decide per sé ---- */
let avDraft=null;
function avatarEditor(u){
  if(!avDraft||avDraft.id!==u.id) avDraft={id:u.id,a:avatarOf(u)};
  var a=avDraft.a, sel=function(k,label,o){return '<div class="field"><label for="av_'+k+'">'+label+'</label><select id="av_'+k+'" data-c="av" data-x="'+k+'">'+Object.keys(o).map(function(v){return opt(v,o[v],String(a[k])===v);}).join("")+'</select></div>';};
  var sw=function(k,label,list){return '<fieldset class="field"><legend>'+label+'</legend><div class="swatches">'+list.map(function(c,i){return '<button type="button" style="background:'+c+'" class="'+(a[k]===i?"on":"")+'" aria-label="'+label+" "+(i+1)+'" aria-pressed="'+(a[k]===i)+'"'+act("avPick",k,i)+'></button>';}).join("")+'</div></fieldset>';};
  var hair={}; Object.keys(AV_HAIR).forEach(function(k){hair[k]=k.charAt(0).toUpperCase()+k.slice(1);});
  return '<div class="avprev" id="avPrev">'+avatarPreview(u)+'</div><div class="two">'+sel("sex","Sesso",{f:"Femmina",m:"Maschio"})+sel("hair","Capelli",AV_STYLE)+sel("color","Colore capelli",hair)+sel("beard","Barba",AV_BEARD)+sel("glasses","Occhiali",{"false":"No","true":"Sì"})+'</div>'+sw("skin","Pelle",AV_SKIN)+sw("shirt","Maglia",AV_SHIRT);
}
function poses(f){ return ["desk","sofa","ferie","missione"].map(function(p,i){return '<span><span class="fig">'+f(p,["present","smart","c01","a14"][i])+'</span><small>'+["Ufficio","SW","Ferie","Missione"][i]+'</small></span>';}).join(""); }
function avatarPreview(u){ var x=Object.assign({},u,{avatar:avDraft.a}); return poses(function(p,st){return figure(x,p,st,true);}); }
function avRefresh(){ el("avPrev").innerHTML=avatarPreview(db.users.find(function(x){return x.id===avDraft.id;})); fitNames(); }
function switchRow(on,label,sub,action,arg){ return '<div class="row avrow"><span>'+label+'<small>'+sub+'</small></span><button class="switch'+(on?" on":"")+'" role="switch" aria-checked="'+on+'" aria-label="'+label+'"'+act(action,arg)+'><i></i></button></div>'; }
function avatarBox(){
  if(!isWorker(currentUser)||!avatarsIn(currentUser.sectorId)) return "";
  var u=currentUser, on=u.avatarOn===true;
  return '<section class="box"><h2>Come mi vedono</h2>'+switchRow(on,"Usa un avatar",on?"Puoi toglierlo quando vuoi":"Ora compari con gli oggetti e il tuo nome","avToggle")+
    (on?avatarEditor(u)+'<button class="btn main wide"'+act("avSave")+'>Salva avatar</button>':'<div class="avprev">'+poses(function(p,st){return figure(u,p,st,false);})+'</div>')+'</section>';
}
async function toggleAvatars(id){
  var x=sectorById(id); if(!x||!isAdmin()) return; var on=x.avatars!==true;
  try{ await writeSector(Object.assign({},x,{avatars:on})); x.avatars=on; addAudit((on?"Permessi":"Tolti")+" gli avatar in "+x.name); render(); toast(on?"Avatar permessi: ognuno può scegliere il suo":"Tutti con gli oggetti"); }
  catch(e){ console.error(e); toast(errorText(e),true); }
}
async function avStore(data,msg){ var u=db.users.find(function(x){return x.id===currentUser.id;}); try{ await cloudDb.collection("users").doc(u.id).update(data); Object.assign(u,data); currentUser=u; render(); toast(msg); }catch(e){ console.error(e); toast(errorText(e),true); } }
/* ---- Scheda dell'admin: solo il nome nelle caselle. L'avatar lo decide la persona. ---- */
function nameEditor(u){
  var twins=db.users.filter(function(x){return x.id!==u.id&&x.approved&&(x.name||"").toLowerCase()===(u.name||"").toLowerCase();});
  return '<div class="field"><label for="d_lab">Nome nelle caselle</label><input id="d_lab" maxlength="14" value="'+htmlEscape(u.label||"")+'" placeholder="'+boxName(Object.assign({},u,{label:""}))+'"><div class="hint"><span>'+(twins.length?"Attenzione, stesso nome di "+twins.map(fullName).join(", ")+". Scrivi qui come distinguerli.":"Vuoto: si usa il nome.")+'</span></div></div>';
}

/* =========================================================
   ACCESSO
   ========================================================= */
function authPage(inner){
  document.body.className="auth"; regions.top=null; setTimeout(fitNames,0);
  app.innerHTML='<div class="auth-wrap"><div class="auth-scene">'+loginScene()+'</div><div class="auth-card">'+inner+'</div></div>';
}
function field(id,label,type,extra){ return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+(type||"text")+'" '+(extra||"")+'></div>'; }
async function login(){
  if(!firebaseAuth) return toast("Connessione in corso, riprova tra un attimo.",true);
  var email=el("lEmail").value.trim().toLowerCase(), pw=el("lPw").value;
  try{ if(firebaseAuth.currentUser)await firebaseAuth.signOut(); await firebaseAuth.signInWithEmailAndPassword(email,pw); if(el("lErr"))el("lErr").textContent="Accesso in corso…"; }
  catch(e){ if(el("lErr"))el("lErr").textContent=authErrorMessage(e); }
}
async function logout(){ currentUser=null;adminUser=null; clearLocalCache(); markSignedIn(false); await firebaseAuth.signOut(); window.location.reload(); }

function renderLogin(msg){
  if(page==="register"||page==="forgot")page=null;
  authPage('<h1>Gestione Personale</h1>'+(msg?'<p class="note">'+htmlEscape(msg)+'</p>':"")+
    field("lEmail","Email","email",'autocomplete="username"')+field("lPw","Password","password",'autocomplete="current-password"')+
    '<p id="lErr" class="err" role="alert"></p>'+
    '<button class="btn main wide"'+act("login")+'>Accedi</button><button class="btn line wide"'+act("register")+'>Registrati</button><button class="link"'+act("forgot")+'>Password dimenticata?</button>');
}
function renderRegister(){
  page="register";
  authPage('<h1>Registrazione</h1><div class="two">'+field("rName","Nome","text",'maxlength="60"')+field("rSurname","Cognome","text",'maxlength="60"')+'</div>'+
    field("rEmail","Email","email",'autocomplete="username"')+field("rPw","Password","password",'autocomplete="new-password"')+
    '<div class="field"><label for="rRole">Ruolo richiesto</label><select id="rRole" data-c="regRole"><option value="employee">Dipendente</option><option value="sector_manager">Referente</option><option value="viewer">Dirigente</option></select></div>'+
    '<div id="rRoleFields"></div><p id="rErr" class="err" role="alert"></p>'+
    '<button class="btn main wide"'+act("sendRegister")+'>Invia registrazione</button><button class="btn line wide"'+act("toLogin")+'>Torna all’accesso</button>');
  refreshRegRole();
}
function refreshRegRole(){
  var old=el("rSector")?el("rSector").value:"";
  el("rRoleFields").innerHTML='<div class="field"><label for="rSector">Settore</label><select id="rSector" data-c="regAreas"><option value="">Scegli il settore</option>'+
    db.sectors.map(function(s){return '<option value="'+htmlEscape(s.id)+'"'+(s.id===old?" selected":"")+'>'+htmlEscape(s.name)+'</option>';}).join("")+'</select></div><div id="rAreas"></div>';
  refreshRegAreas();
}
function refreshRegAreas(){
  var role=el("rRole").value, sec=el("rSector").value, box=el("rAreas");
  if(role==="viewer"||!sec){ box.innerHTML=""; return; }
  var areas=areasOfSector(sec);
  if(!areas.length) box.innerHTML='<p class="note">Questo settore non ha ancora aree attive. Contatta l’amministratore.</p>';
  else if(role==="employee") box.innerHTML='<div class="field"><label for="rArea">Area</label><select id="rArea"><option value="">Scegli l’area</option>'+areas.map(function(a){return '<option value="'+htmlEscape(a.id)+'"'+(areas.length===1?" selected":"")+'>'+htmlEscape(a.name)+'</option>';}).join("")+'</select></div>';
  else box.innerHTML='<fieldset class="field"><legend>Aree da gestire</legend>'+areas.map(function(a){return '<label class="check"><input type="checkbox" class="r_ea" value="'+htmlEscape(a.id)+'">'+htmlEscape(a.name)+'</label>';}).join("")+'</fieldset>';
}
async function registerUser(btn){
  var fail=function(t){el("rErr").textContent=t;};
  var name=el("rName").value.trim(), surname=el("rSurname").value.trim(), email=el("rEmail").value.trim().toLowerCase(), pw=el("rPw").value;
  var role=el("rRole").value, sectorId=el("rSector").value, areaId="", editable=[];
  if(!name||!surname||!email||!pw) return fail("Compila tutti i campi.");
  if(pw.length<6) return fail("La password deve avere almeno 6 caratteri.");
  if(!sectorId) return fail("Scegli il settore.");
  if(role==="employee"){ areaId=el("rArea")?el("rArea").value:""; if(!areaId) return fail("Scegli l’area."); }
  if(role==="sector_manager"){ editable=[...document.querySelectorAll(".r_ea:checked")].map(function(x){return x.value;}); areaId=editable[0]||""; if(!areaId) return fail("Scegli almeno un’area da gestire."); }
  btn.disabled=true; btn.textContent="Invio…"; registrationInProgress=true;
  try{
    var credential=await firebaseAuth.createUserWithEmailAndPassword(email,pw);
    try{
      await writeUser({id:credential.user.uid,email:email,name:name,surname:surname,role:role,sectorId:sectorId,areaId:areaId,visibleSectorIds:[sectorId],editableAreaIds:editable,c01:0,c02:0,f14:0,approved:false,initials:createInitialsForUser(name,surname),color:"#2A1033"});
    }catch(e){ await credential.user.delete().catch(function(){}); throw e; } // niente accessi senza profilo
    await firebaseAuth.signOut(); registrationInProgress=false; page=null;
    renderLogin("Registrazione inviata. Potrai accedere dopo l’approvazione dell’amministratore.");
  }catch(e){ registrationInProgress=false; console.error(e); fail(authErrorMessage(e)); btn.disabled=false; btn.textContent="Invia registrazione"; }
}
function renderForgotPassword(){
  page="forgot";
  authPage('<h1>Password dimenticata</h1>'+field("fEmail","Email","email",'autocomplete="username"')+'<p id="fMsg" class="err" role="alert"></p><button class="btn main wide"'+act("sendForgot")+'>Invia email</button><button class="btn line wide"'+act("toLogin")+'>Torna all’accesso</button>');
}
async function sendForgot(){
  var msg=el("fMsg"), ok="Se l’indirizzo è registrato, riceverai un’email per reimpostare la password.";
  try{ await firebaseAuth.sendPasswordResetEmail(el("fEmail").value.trim().toLowerCase()); msg.textContent=ok; }
  catch(e){ msg.textContent=e.code==="auth/invalid-email"?"Indirizzo email non valido.":ok; }
}

/* =========================================================
   STRUTTURA E MENU
   ========================================================= */
const ADMIN_PAGES = [["people","Dipendenti","users"],["causali","Causali","tag"],["sectors","Settori e aree","building"],["log","Storico","history"]];
function isAdmin(){ return !!currentUser&&currentUser.role==="admin"; }
function nav(id){
  page=id; sheet=null; sceneNote=null;
  if(id==="plan")loadEventsForPlanPeriod();
  if(id==="reports")loadEventsForReportYear();
  render(); window.scrollTo(0,0);
}
function loadEventsForPlanPeriod(){ (planPeriods()[selectedPlanPeriod]||[]).forEach(loadEventsForMonth); }
function yearLoaded(y){ for(var m=1;m<=12;m++)if(!readyEventMonths.has(y+"-"+String(m).padStart(2,"0")))return false; return true; }
function loadEventsForReportYear(y){ y=y||todayStr().slice(0,4); for(var m=1;m<=12;m++)loadEventsForMonth(y+"-"+String(m).padStart(2,"0")); }
function startImpersonation(userId){
  var u=db.users.find(function(x){return x.id===userId;}); if(!u||u.role==="admin")return;
  if(!adminUser)adminUser=currentUser;
  currentUser=u; selectInitialContext(u); calendarView="settore"; goToday(true); nav("calendar");
}
function stopImpersonation(){ if(!adminUser)return; currentUser=adminUser; adminUser=null; selectInitialContext(currentUser); calendarView="settore"; nav("calendar"); }

function layout(content,scene){
  if(!el("main")){
    app.innerHTML='<header id="top" class="no-print"></header><div id="imp" class="no-print"></div><div id="scene" class="no-print"></div><main id="main"></main><nav id="bottom" class="no-print" aria-label="Menu"></nav><div id="sheet"></div>';
  }
  document.body.className="in page-"+page;
  var n=pendingAdminCount();
  var btn=function(p,on){return '<button'+(on?' class="on" aria-current="page"':"")+act("nav",p[0])+'>'+ico(p[2])+'<span>'+p[1]+(p[0]==="people"&&n?" ("+n+")":"")+'</span></button>';};
  var pages=[["calendar","Calendario","calendar"],["plan","Piano ferie","beach"],["reports","Riepilogo","chart"]].concat(isAdmin()?ADMIN_PAGES:[],[["profile","Profilo","user"]]);
  setRegion("top",'<div class="top-in"><strong>Gestione Personale</strong><nav aria-label="Menu">'+pages.map(function(p){return btn(p,page===p[0]);}).join("")+'</nav><span class="who">'+fullName(currentUser)+'<small>'+roleLabel(currentUser.role)+'</small></span></div>');
  var inProfile=page==="profile"||ADMIN_PAGES.some(function(p){return p[0]===page;});
  setRegion("bottom",[["plan","Ferie","beach"],["calendar","Calendario","calendar"],["reports","Riepilogo","chart"],["profile","Profilo","user"]].map(function(p){return btn(p,p[0]==="profile"?inProfile:page===p[0]).replace("</button>",p[0]==="profile"&&n?'<b class="badge">'+n+'</b></button>':"</button>");}).join(""));
  setRegion("imp",adminUser?'<div class="imp">Stai vedendo l’app come <strong>'+fullName(currentUser)+'</strong><button class="btn small"'+act("stopImp")+'>Torna Super Admin</button></div>':"");
  setRegion("scene",scene||"");
  setRegion("main",'<div class="page">'+content+'</div>');
  renderSheet();
  fitHolidayNames();
}
function pageHead(title,right,back){ return '<div class="head">'+(back?'<button class="back only-mob"'+act("nav","profile")+' aria-label="Torna al profilo">'+ico("left")+'</button>':"")+'<h1>'+title+'</h1>'+(right?'<div class="tools no-print">'+right+'</div>':"")+'</div>'; }

/* Settore (se più di uno), aree (solo se quelle attive sono almeno due) e "Solo io". */
function filtersHtml(withMe){
  var secs=db.sectors.filter(function(s){return mySectorIds().indexOf(s.id)>=0;}), out="";
  if(secs.length&&secs.every(function(s){return s.id!==selectedSectorId;}))selectedSectorId=secs[0].id;
  var areas=myAreas(selectedSectorId), me=withMe&&isWorker(currentUser), alone=me&&calendarView==="personale";
  if(selectedAreaFilter!=="all"&&(areas.length<2||!areas.some(function(a){return a.id===selectedAreaFilter;})))selectedAreaFilter="all";
  // Un solo menu compatto al posto della riga di pulsanti.
  var now=alone?"me":selectedAreaFilter!=="all"?"a:"+selectedAreaFilter:"s:"+selectedSectorId, list=[];
  secs.forEach(function(s){
    list.push(["s:"+s.id,secs.length>1?htmlEscape(s.name):"Settore"]);
    var ar=myAreas(s.id); if(ar.length>1) ar.forEach(function(x){list.push(["a:"+x.id,(secs.length>1?htmlEscape(s.name)+", ":"")+htmlEscape(x.name)]);});
  });
  if(me) list.push(["me","Solo io"]);
  if(list.length<2) return "";
  return '<label class="fsel no-print"><select data-c="filter" aria-label="Chi vedere" style="width:calc('+((list.find(function(o){return o[0]===now;})||list[0])[1].length*.92+.5)+'ch + 50px)">'+list.map(function(o){return opt(o[0],o[1],o[0]===now);}).join("")+'</select></label>';
}

/* =========================================================
   CALENDARIO
   ========================================================= */
function visibleUsersForCalendar(){
  if(calendarView==="personale"&&page==="calendar"&&isWorker(currentUser)) return [currentUser];
  return visibleUsers();
}
function changeMonth(delta){
  viewMonth+=delta;
  if(viewMonth<0){viewMonth=11;viewYear--;}
  if(viewMonth>11){viewMonth=0;viewYear++;}
  var t=defaultDay(), d=1;
  if(t.slice(0,7)===dateKey(1).slice(0,7)) selectedDate=t;
  else{ while(isWeekend(dateKey(d)))d++; selectedDate=dateKey(d); }
  sheet=null; sceneNote=null; render();
}
function goToday(silent){ selectedDate=defaultDay(); viewYear=+selectedDate.slice(0,4); viewMonth=+selectedDate.slice(5,7)-1; sceneNote=null; if(!silent)render(); }
function openDay(date){ selectedDate=date; sceneNote=null; sheet=desk.matches?null:{type:"day"}; render(); }

function dayGroups(date,people){
  var g={present:[],smart:[],away:[]};
  if(!isBlockedDay(date)) people.slice().sort(sortByName).forEach(function(u){var st=eventFor(date,u.id);g[st==="present"?"present":st==="smart"?"smart":"away"].push(u);});
  g.smart.sort(function(a,b){return eventStamp(date,a.id)-eventStamp(date,b.id)||sortByName(a,b);});
  return g;
}
function countersHtml(date,g){
  if(isHoliday(date)) return '<div class="counts"><span class="hol-tag">'+isHoliday(date)+'</span></div>';
  return '<div class="counts"><span><b>'+g.present.length+'</b> ufficio</span><span><b>'+g.smart.length+'</b> SW</span><span><b>'+g.away.length+'</b> '+(g.away.length===1?"assente":"assenti")+'</span></div>';
}
/* Assenze nell'ordine delle causali: C01, C02, F14, A14, ALTRO, poi quelle create. */
function byCode(date,list){ var k=Object.keys(STATUS), pos=function(u){var n=k.indexOf(eventFor(date,u.id));return n<0?99:n;}; return list.slice().sort(function(a,b){return pos(a)-pos(b)||sortByName(a,b);}); }
/* Nella casella si vedono sempre tutti: prima gli SW, sotto le altre causali.
   Se sono tanti i quadratini si rimpiccioliscono finche' entrano. */
function dayCellInner(){
  var cw=document.documentElement.clientWidth;
  return desk.matches?{w:((Math.min(cw,1240)-88)*1.08/2.08-44)/5-25,h:46,max:14}:{w:(Math.min(cw,1240)-64)/5-18,h:33,max:11};
}
function squaresHtml(date,sw,other){
  if(!sw.length&&!other.length) return "";
  var box=dayCellInner(), d=box.max, gap, cols, lines;
  for(;d>3;d-=.5){
    gap=d>=9?3:d>=6?2:1.5; cols=Math.floor((box.w+gap)/(d+gap));
    lines=Math.max(1,Math.ceil(sw.length/cols))+Math.ceil(other.length/cols);
    if(cols>0&&lines*(d+gap)-gap+(other.length?2:0)<=box.h) break;
  }
  var row=function(list){return '<span>'+list.map(function(u){return '<i style="background:'+statusOf(eventFor(date,u.id)).color+'"></i>';}).join("")+'</span>';};
  return '<span class="sq" style="--d:'+d+'px;--g:'+gap+'px;width:'+(cols*(d+gap)-gap+.5)+'px">'+row(sw)+row(other)+'</span>';
}
function renderCalendar(){
  var filters=filtersHtml(true), people=visibleUsersForCalendar().slice().sort(sortByName);
  // Le settimane a cavallo del mese richiedono anche i mesi adiacenti.
  [dateKey(1),weekDates(dateKey(1))[0],weekDates(dateKey(daysInMonth()))[4],selectedDate].forEach(function(d){loadEventsForMonth(monthKeyOf(d));});
  var hmap=holidaysFor(viewYear), cells="", today=todayStr();
  var first=(new Date(viewYear,viewMonth,1).getDay()+6)%7;
  if(first<5) for(var i=0;i<first;i++) cells+='<div class="cell none"></div>';
  for(var d=1;d<=daysInMonth();d++){
    var date=dateKey(d); if(isWeekend(date)) continue;
    var hol=hmap[date], sel=date===selectedDate;
    var g=hol?null:dayGroups(date,people);
    var errs=hol?[]:smartRuleErrorsForDay(date), ex=exSwFor(date,people).length;
    var label=dayTitle(date)+(hol?", festivo: "+hol:", "+plural(g.present.length,"presente","presenti")+", "+g.smart.length+" in smart working, "+plural(g.away.length,"assente","assenti"))+(errs.length?", anomalia smart working":"")+(ex?", smart working rimosso":"");
    cells+='<button class="cell'+(hol?" hol":"")+(sel?" sel":"")+(g&&g.smart.length?" lit":"")+(date===today?" today":"")+'"'+act("day",date)+' aria-label="'+htmlEscape(label)+'"'+(sel?' aria-current="date"':"")+'>'+
      '<span class="num">'+d+'</span>'+
      (ex||errs.length?'<span class="marks">'+(ex?'<span class="exmark" title="SW rimosso">'+ico("swap")+'</span>':"")+(errs.length?'<span class="warnmark" title="Anomalia smart working">!</span>':"")+'</span>':"")+
      (hol?'<span class="hol-name">'+hol+'</span>':
        squaresHtml(date,g.smart,byCode(date,g.away)))+
      '</button>';
  }
  var groups=dayGroups(selectedDate,people), who=sceneNote&&people.find(function(u){return u.id===sceneNote;});
  var dt=new Date(selectedDate+"T00:00:00");
  var head='<div class="scene-head"><div class="when"><span>'+dt.toLocaleDateString("it-IT",{weekday:"long"}).replace(/^./,function(c){return c.toUpperCase();})+'</span><h1>'+dt.getDate()+" "+dt.toLocaleDateString("it-IT",{month:"long"})+'</h1></div>'+countersHtml(selectedDate,groups)+'</div>';
  var scene=sceneHtml(selectedDate,people,head,selectedSectorId)+
    '<div class="caption" aria-live="polite"><div>'+(who?(function(){var s=statusOf(eventFor(selectedDate,who.id));return '<i class="'+(eventFor(selectedDate,who.id)==="present"?"pres":"")+'" style="background:'+s.color+'"></i>'+(isAdmin()?'<button class="who1"'+act("user",who.id)+'>':who.id===currentUser.id&&avatarsIn(who.sectorId)?'<button class="who1"'+act("nav","profile")+'>':'<span>')+fullName(who)+' · '+htmlEscape(s.desc)+(isAdmin()||who.id===currentUser.id&&avatarsIn(who.sectorId)?ico("right")+'</button>':'</span>');})():isHoliday(selectedDate)?"<span>"+isHoliday(selectedDate)+" · giorno festivo</span>":"<span>Tocca una persona o un giorno</span>")+filters+'</div></div>';
  layout('<div class="cal"><section class="cal-left">'+
    '<div class="month"><button class="sqbtn"'+act("month",-1)+' aria-label="Mese precedente">'+ico("left")+'</button><h2><button'+act("today")+' title="Torna a oggi">'+monthName()+'</button></h2><button class="sqbtn"'+act("month",1)+' aria-label="Mese successivo">'+ico("right")+'</button></div>'+
    '<div class="week" aria-hidden="true"><span>Lun</span><span>Mar</span><span>Mer</span><span>Gio</span><span>Ven</span></div><div class="grid">'+cells+'</div>'+legendHtml()+'</section>'+
    '<section class="cal-right only-desk" aria-label="Elenco del giorno">'+dayListHtml(selectedDate,people)+'</section></div>',scene);
}
/* Le causali eliminate restano in legenda finché sono nei giorni caricati. */
function legendHtml(noSmart){
  var seen=new Set(); Object.values(db.events).forEach(function(d){Object.values(d).forEach(function(st){seen.add(st);});});
  var keys=Object.keys(STATUS).filter(function(k){return k!=="present"&&!(noSmart&&k==="smart")&&(STATUS[k].active!==false||seen.has(k));});
  return '<div class="legend">'+keys.map(function(k){var s=STATUS[k];return '<span><i style="background:'+s.color+'"></i>'+(s.short.toLowerCase()===s.desc.toLowerCase()?"":"<b>"+htmlEscape(s.short)+"</b> ")+htmlEscape(s.desc)+'</span>';}).join("")+'</div>';
}
/* I nomi dei festivi si riducono finché entrano: le parole non si spezzano mai. */
function fitHolidayNames(){
  fitNames();
  document.querySelectorAll(".hol-name").forEach(function(n){
    var max=n.parentElement.clientHeight-n.offsetTop-3, size=desk.matches?20:17;
    do{ n.style.fontSize=size+"px"; size-=.5; }while(size>=6&&(n.scrollWidth>n.clientWidth||n.scrollHeight>max));
  });
}
function dayListHtml(date,people){
  var hol=isHoliday(date);
  if(hol) return '<div class="hol-box"><strong>'+hol+'</strong>Giorno festivo: non si inserisce nulla.</div>';
  var g=dayGroups(date,people), errs=smartRuleErrorsForDay(date);
  var rm=function(u){return canModifyUserEvents(u.id)?'<button class="x"'+act("remove",u.id)+' aria-label="Rimuovi '+fullName(u)+'">'+ico("close")+'</button>':"";};
  var block=function(title,n,rows,empty,kind){return '<div class="group '+kind+'"><h3>'+title+' <b>'+n+'</b></h3>'+(rows||'<p class="none">'+empty+'</p>')+'</div>';};
  var canAdd=visibleUsers().some(function(u){return canModifyUserEvents(u.id);});
  return (errs.length?'<div class="warn">'+ico("warning")+'<div>'+errs.map(htmlEscape).join("<br>")+'</div></div>':"")+
    '<div class="lists"><div>'+block("Presenti",g.present.length,g.present.map(function(u){return '<div class="row">'+fullName(u)+'</div>';}).join(""),"Nessuno","g-pres")+'</div><div>'+
    block("Smart working",g.smart.length,g.smart.map(function(u){var m=(db.eventMeta[date]||{})[u.id]||{},t=dateTime(m.createdAt||m.updatedAt);return '<div class="row swrow"><span><span class="swname"><i></i>'+fullName(u)+'</span>'+(t?'<small>'+(m.legacy?"modificato ":"inserito ")+t+'</small>':"")+'</span>'+rm(u)+'</div>';}).join(""),"Nessuno","g-sw")+
    block("Assenti",g.away.length,byCode(date,g.away).map(function(u){return '<div class="row"><span>'+fullName(u)+'</span>'+chip(eventFor(date,u.id))+rm(u)+'</div>';}).join(""),"Nessuno","g-away")+
    '</div></div>'+(canAdd?'<button class="btn main wide"'+act("insert")+'>Inserisci assenza</button>':"")+exSwHtml(date,people);
}

/* ---- Storico Ex SW ---- */
function stampMs(t){return !t?0:typeof t.toMillis==="function"?t.toMillis():t.seconds?t.seconds*1000+(t.nanoseconds||0)/1e6:new Date(t).getTime()||0;}
function eventStamp(date,id){var m=(db.eventMeta[date]||{})[id]||{};return stampMs(m.createdAt||m.updatedAt)||Number.MAX_SAFE_INTEGER;}
function canSeeReason(e){
  if(!e.reason) return false;
  if(currentUser.role==="employee") return e.userId===currentUser.id;
  if(currentUser.role==="viewer") return (currentUser.visibleSectorIds||[]).indexOf(e.sectorId)>=0;
  if(currentUser.role==="sector_manager") return (currentUser.editableAreaIds||[]).indexOf(e.areaId)>=0;
  return currentUser.role==="admin";
}
function exSwFor(date,people){
  var ids=new Set(people.map(function(u){return u.id;})), all={};
  (db.exSwPub[date]||[]).concat(db.exSwFull[date]||[]).forEach(function(e){all[e.id]=Object.assign(all[e.id]||{},e);});
  return Object.values(all).filter(function(e){return ids.has(e.userId);}).sort(function(a,b){return stampMs(a.at)-stampMs(b.at);});
}
function exSwHtml(date,people){
  var rows=exSwFor(date,people); if(!rows.length) return "";
  return '<div class="exsw"><h3>'+ico("swap")+'Ex SW <b>'+rows.length+'</b></h3>'+rows.map(function(e){
    var line='<span>'+htmlEscape(e.name)+'</span><small>rimosso '+(dateTime(e.at)||"ora")+'</small>';
    return canSeeReason(e)?'<details><summary>'+line+'</summary><p><b>Motivo:</b> '+htmlEscape(e.reason)+'</p><p><b>Operatore:</b> '+htmlEscape(e.actorName)+'</p></details>':'<div class="exrow">'+line+'</div>';
  }).join("")+'</div>';
}

/* =========================================================
   PANNELLI
   ========================================================= */
function closeSheet(){ sheet=sheet&&sheet.back&&!desk.matches?{type:sheet.back}:null; busy=false; render(); }
function sheetFrame(title,sub,body,foot){
  return '<div class="backdrop"'+act("closeSheet")+'></div><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="shT"><div class="dhead"><div><h2 id="shT">'+title+'</h2>'+(sub?'<p>'+sub+'</p>':"")+'</div><button class="sqbtn"'+act("closeSheet")+' aria-label="Chiudi">'+ico("close")+'</button></div><div class="dbody">'+body+'</div>'+(foot?'<div class="dfoot">'+foot+'</div>':"")+'</div>';
}
let sheetWas=null;
function renderSheet(){
  var html="", s=sheet;
  if(s){ try{ html=({day:sheetDay,insert:sheetInsert,exsw:sheetExSw,plan:sheetPlan,planDay:sheetPlanDay,user:sheetUser,balance:sheetBalance})[s.type](); }catch(e){ console.error(e); sheet=null; } }
  var old=document.querySelector("#sheet .dbody"), top=old?old.scrollTop:0, fresh=sheetWas!==(s&&s.type);
  if(setRegion("sheet",html)){
    var body=document.querySelector("#sheet .dbody"); if(body&&!fresh)body.scrollTop=top;
    var dlg=document.querySelector("#sheet .dialog"); if(dlg&&!fresh)dlg.classList.add("still");
    if(fresh&&s){ var c=dlg&&dlg.querySelector("[data-focus],.dhead .sqbtn"); if(c)c.focus({preventScroll:true}); }
  }
  sheetWas=s&&s.type; document.body.classList.toggle("locked",!!s);
}
function sheetDay(){ return sheetFrame(dayTitle(selectedDate),"",dayListHtml(selectedDate,visibleUsersForCalendar())); }

function codeGrid(selected,withSmart){
  return '<div class="codes">'+insertCodes(withSmart).map(function(k){var s=STATUS[k];return '<button class="codebtn'+(selected===k?" on":"")+'" aria-pressed="'+(selected===k)+'"'+act("code",k)+'>'+chip(k)+'<span>'+htmlEscape(s.desc)+'</span></button>';}).join("")+'</div>';
}
function editableUsers(){ return visibleUsers().filter(function(u){return canModifyUserEvents(u.id);}).sort(sortByName); }
function personSelect(people,value){
  if(people.length<2) return people[0]&&people[0].id!==currentUser.id?'<p class="for">Per <b>'+fullName(people[0])+'</b></p>':"";
  return '<div class="field"><label for="shWho">Per chi</label><select id="shWho" data-c="who"><option value="">Scegli la persona</option>'+people.map(function(u){return '<option value="'+htmlEscape(u.id)+'"'+(u.id===value?" selected":"")+'>'+fullName(u)+'</option>';}).join("")+'</select></div>';
}
function reasonField(){
  var n=(sheet.reason||"").trim().length;
  return '<div class="field"><label for="shWhy">Motivo della rimozione SW</label><textarea id="shWhy" rows="3" maxlength="1000" data-i="reason">'+htmlEscape(sheet.reason||"")+'</textarea><div class="hint"><span>Non scrivere dati sanitari o riservati.</span><span id="shCount">'+n+' / 1000</span></div></div>';
}
function openInsert(){
  var p=editableUsers();
  sheet={type:"insert",back:"day",userId:currentUser.role==="employee"?currentUser.id:(p.length===1?p[0].id:""),code:"",reason:"",error:""}; render();
}
function sheetInsert(){
  var s=sheet, people=editableUsers(), u=db.users.find(function(x){return x.id===s.userId;}), now=u?eventFor(selectedDate,u.id):"present";
  return sheetFrame("Inserisci assenza",dayTitle(selectedDate),personSelect(people,s.userId)+
    (u&&now!=="present"?'<p class="note">In questo giorno risulta già '+chip(now)+' '+htmlEscape(statusOf(now).desc)+'. Salvando la sostituisci.</p>':"")+
    codeGrid(s.code,true)+(now==="smart"&&s.code&&s.code!=="smart"?reasonField():"")+(s.error?'<p class="err" role="alert">'+htmlEscape(s.error)+'</p>':""),
    '<button class="btn main wide"'+act("saveInsert")+(busy?" disabled":"")+'>'+(busy?"Salvataggio…":"Salva")+'</button>');
}
function hideToast(){ if(el("toast"))el("toast").className=""; }
function sheetFail(t){ busy=false; hideToast(); if(sheet){sheet.error=t; render(); var e=document.querySelector("#sheet .err"); if(e)e.scrollIntoView({block:"nearest"});} else toast(t,true); }
async function saveInsert(){
  var s=sheet, date=selectedDate, u=db.users.find(function(x){return x.id===s.userId;});
  if(busy) return;
  if(!u) return sheetFail("Scegli la persona.");
  if(!s.code) return sheetFail("Scegli la causale.");
  if(isBlockedDay(date)) return sheetFail("Giorno non lavorativo.");
  if(!canModifyUserEvents(u.id)) return sheetFail("Non puoi modificare questa persona.");
  var now=eventFor(date,u.id);
  if(now===s.code) return sheetFail("È già registrata questa causale.");
  if(s.code==="smart"){ var v=validateSmartRule(date,u.id); if(!v.ok) return sheetFail(v.message); }
  if(now==="smart"&&!reasonOk(s.reason)) return sheetFail("Scrivi il motivo della rimozione SW, da 5 a 1000 caratteri.");
  busy=true; s.error=""; render();
  try{ await writeEvent(date,u.id,s.code,s.reason); addAudit(statusOf(s.code).label+" per "+plainName(u)+" il "+fmt(date)); busy=false; closeSheet(); toast("Salvato"); }
  catch(e){ console.error(e); sheetFail(errorText(e)); }
}
function reasonOk(r){ var n=String(r||"").trim().length; return n>=5&&n<=1000; }

async function removeEvent(userId){
  var date=selectedDate, u=db.users.find(function(x){return x.id===userId;});
  if(!u||isBlockedDay(date)||!canModifyUserEvents(userId)) return;
  if(eventFor(date,userId)==="smart"){ sheet={type:"exsw",back:"day",userId:userId,code:"present",reason:"",error:""}; render(); return; }
  if(!await ask("Rimuovere l’assenza?",plainName(u)+" · "+statusOf(eventFor(date,userId)).label+" · "+dayTitle(date),"Rimuovi",true)) return;
  try{ await deleteEvent(date,userId); addAudit("Rimossa assenza di "+plainName(u)+" il "+fmt(date)); toast("Assenza rimossa"); render(); }
  catch(e){ console.error(e); toast(errorText(e),true); }
}
function sheetExSw(){
  var s=sheet, u=db.users.find(function(x){return x.id===s.userId;});
  return sheetFrame("Rimuovi smart working",fullName(u)+" · "+dayTitle(selectedDate),
    '<div class="field"><span class="lab">Al posto dello SW</span></div><button class="codebtn office'+(s.code==="present"?" on":"")+'" aria-pressed="'+(s.code==="present")+'"'+act("code","present")+'>'+ico("building")+'<span>In ufficio</span></button>'+codeGrid(s.code,false)+
    reasonField()+(s.error?'<p class="err" role="alert">'+htmlEscape(s.error)+'</p>':""),
    '<button class="btn main wide"'+act("saveExSw")+(busy?" disabled":"")+'>'+(busy?"Salvataggio…":"Conferma rimozione")+'</button>');
}
async function saveExSw(){
  var s=sheet, date=selectedDate, u=db.users.find(function(x){return x.id===s.userId;});
  if(busy) return;
  if(!reasonOk(s.reason)) return sheetFail("Scrivi il motivo, da 5 a 1000 caratteri.");
  busy=true; s.error=""; render();
  try{ await writeEvent(date,u.id,s.code,s.reason); addAudit("Rimosso SW di "+plainName(u)+" il "+fmt(date)+(s.code==="present"?"":", ora "+statusOf(s.code).label)); busy=false; closeSheet(); toast("SW rimosso"); }
  catch(e){ console.error(e); sheetFail(errorText(e)); }
}

/* =========================================================
   PIANO FERIE
   ========================================================= */
function monthLabel(m){var p=m.split("-").map(Number);return new Date(p[0],p[1]-1,1).toLocaleDateString("it-IT",{month:"long",year:"numeric"}).replace(/^./,function(c){return c.toUpperCase();});}
/* Dal lunedì al venerdì, festivi compresi. */
function planDays(m){ var p=m.split("-").map(Number), n=new Date(p[0],p[1],0).getDate(), out=[]; for(var d=1;d<=n;d++){var k=m+"-"+String(d).padStart(2,"0");if(!isWeekend(k))out.push(k);} return out; }
function onLeave(date,people){ return people.filter(function(u){return isFerieCode(eventFor(date,u.id));}); }
function monthWord(d){ return new Date(d+"T00:00:00").toLocaleDateString("it-IT",{month:"long"}); }
/* "28 dicembre", "28 – 31 dicembre", "28 dicembre – 8 gennaio" */
function spanText(a,b){ var x=Number(a.slice(8)), y=Number(b.slice(8)); return a===b?x+" "+monthWord(a):a.slice(0,7)===b.slice(0,7)?x+" – "+y+" "+monthWord(a):x+" "+monthWord(a)+" – "+y+" "+monthWord(b); }
/* Periodi continui di ferie: weekend e festivi in mezzo non li interrompono. */
function leaveSpans(u,days){
  var out=[], cur=null;
  days.forEach(function(d){
    if(isHoliday(d)) return;
    var st=eventFor(d,u.id);
    if(!isFerieCode(st)){ cur=null; return; }
    if(cur&&cur.code===st){ cur.to=d; cur.n++; } else { cur={code:st,from:d,to:d,n:1}; out.push(cur); }
  });
  return out;
}
function shortName(u){ return u.label?htmlEscape(u.label):htmlEscape((u.surname||u.name)+(u.surname?" "+(u.name||"").charAt(0)+".":"")); }
/* Il periodo giusto si apre da solo: Natale in inverno, Pasqua in primavera, poi Estate. */
let planFocus=null, planChosen=false;
function nearestPeriod(){ var m=Number(todayStr().slice(5,7)); if(m>=11||m===1) return "natale"; return todayStr()<=planPeriods().pasqua.slice(-1)[0]+"-31"&&m>=2&&m<=4?"pasqua":"estate"; }
/* Un calendario da parete: in ogni giorno c'è scritto chi è in ferie e quanti restano. */
function renderPlan(){
  if(!planChosen){ planChosen=true; selectedPlanPeriod=nearestPeriod(); loadEventsForPlanPeriod(); }
  var filters=filtersHtml(false), periods=planPeriods(), months=periods[selectedPlanPeriod], people=visibleUsers().slice().sort(sortByName);
  var days=[].concat.apply([],months.map(planDays)), icons={natale:"❄",pasqua:"✿",estate:"☀"};
  if(planFocus&&!people.some(function(u){return u.id===planFocus;})) planFocus=null;
  var names={}; ["natale","pasqua","estate"].forEach(function(k){names[k]=k.charAt(0).toUpperCase()+k.slice(1)+" "+periods[k][0].slice(0,4);});
  var tabs='<div class="ptabs no-print" role="group" aria-label="Periodo">'+Object.keys(names).map(function(k){return '<button'+(k===selectedPlanPeriod?' class="on"':"")+' aria-pressed="'+(k===selectedPlanPeriod)+'"'+act("period",k)+'><i aria-hidden="true">'+icons[k]+'</i>'+names[k]+'</button>';}).join("")+'</div>';
  layout(pageHead("Piano ferie",(editableUsers().length?'<button class="btn main"'+act("plan")+'>Inserisci ferie</button>':"")+'<button class="btn line"'+act("print")+'>'+ico("print")+'Stampa</button>').replace("</h1>","</h1>"+filters)+
    '<p class="print-only ptitle">'+sectorName(selectedSectorId)+(selectedAreaFilter!=="all"?" / "+areaName(selectedAreaFilter):"")+' · '+names[selectedPlanPeriod]+' · stampato il '+fmt(todayStr())+'</p>'+
    '<div class="bar no-print">'+tabs+'</div>'+
    (people.length?'<div class="plan2"><div class="pmonths" id="pmonths">'+(planFocus?'<button class="only no-print"'+act("planFocus",planFocus)+'>Solo le ferie di '+fullName(people.find(function(u){return u.id===planFocus;}))+ico("close")+'</button>':"")+months.map(function(m){return planMonth(m,people);}).join("")+'</div><aside class="pwho"><h2>Chi va in ferie</h2>'+planPeople(people,days)+
      '<div class="legend">'+ferieCodes().map(function(k){return '<span><i style="background:'+STATUS[k].color+'"></i>'+htmlEscape(STATUS[k].desc)+' ('+STATUS[k].short+')</span>';}).join("")+'</div></aside></div>':'<p class="empty">Nessuna persona in questo settore.</p>'));
}
function planMonth(m,people){
  var days=planDays(m), inside=new Set(days), tot=people.length, peak={n:0}, weeks=[], html="";
  days.forEach(function(d){ var n=onLeave(d,people).length, w=weekDates(d); if(n>peak.n)peak={n:n,date:d}; if(!weeks.length||weeks[weeks.length-1][0]!==w[0])weeks.push(w); });
  weeks.forEach(function(w){
    var rows=[], bars="";
    people.forEach(function(u){
      var segs=[], cur=null, mine=[];
      w.forEach(function(d,i){ var st=inside.has(d)?eventFor(d,u.id):"present"; if(!isFerieCode(st)){cur=null;return;} mine.push(i); if(cur&&cur.code===st)cur.to=i;else{cur={code:st,from:i,to:i};segs.push(cur);} });
      if(!segs.length) return;
      var row=0; while(rows[row]&&mine.some(function(i){return rows[row][i];}))row++;
      rows[row]=rows[row]||{}; mine.forEach(function(i){rows[row][i]=1;});
      segs.forEach(function(s){ var c=STATUS[s.code].color, k=s.to-s.from+1; bars+='<div class="pn'+(planFocus&&planFocus!==u.id?" dim":"")+'" style="grid-row:'+(row+2)+';grid-column:'+(s.from+1)+' / span '+k+';background:'+c+';color:'+textOn(c)+'">'+new Array(k).fill('<span>'+boxName(u)+'</span>').join("")+'</div>'; });
    });
    var L=rows.length;
    html+='<div class="pw2" style="grid-template-rows:28px'+(L?" repeat("+L+",auto) 24px":" 26px")+'">'+w.map(function(d,i){
      var pos='style="grid-column:'+(i+1)+';grid-row:1 / '+(L?L+3:3)+'"', num='<b>'+Number(d.slice(8))+'</b>';
      if(!inside.has(d)) return '<div class="pd off" '+pos+'></div>';
      if(isHoliday(d)) return '<div class="pd hd" '+pos+'>'+num+'<em>'+isHoliday(d)+'</em></div>';
      var n=onLeave(d,people).length, left=tot-n;
      return '<button class="pd'+(d===todayStr()?" now":"")+'" '+pos+act("planDay",d)+' aria-label="'+dayTitle(d)+': '+n+' in ferie, restano '+left+' su '+tot+'">'+num+(n?'<small class="'+(left*2<tot?"few":"")+'">restano '+left+'</small>':"")+'</button>';
    }).join("")+bars+'</div>';
  });
  return '<section class="pmon"><h2>'+monthLabel(m)+'</h2><p class="pline">'+(peak.n?'Giorno più scoperto: <b>'+dayTitle(peak.date).toLowerCase()+'</b>, restano <b>'+(tot-peak.n)+' su '+tot+'</b> ('+Math.round(peak.n/tot*100)+'% in ferie)':"Nessuno in ferie")+'</p>'+
    '<div class="week" aria-hidden="true"><span>Lun</span><span>Mar</span><span>Mer</span><span>Gio</span><span>Ven</span></div><div class="pgrid">'+html+'</div></section>';
}
/* Tocca un nome: nel calendario restano accese solo le sue ferie. */
function planPeople(people,days){
  var none=[], rows=people.map(function(u){
    var sp=leaveSpans(u,days); if(!sp.length){ none.push(fullName(u)); return ""; }
    var tot=sp.reduce(function(t,s){return t+s.n;},0), on=planFocus===u.id;
    return '<button class="pp2'+(on?" on":"")+'" aria-pressed="'+on+'"'+act("planFocus",u.id)+'><b>'+fullName(u)+'</b><strong>'+plural(tot,"giorno","giorni")+'</strong><span>'+sp.map(function(s){return '<span class="pr2"><i style="background:'+STATUS[s.code].color+'"></i>'+spanText(s.from,s.to)+'</span>';}).join("")+'</span></button>';
  }).join("");
  return (rows?'<p class="tip no-print">'+(planFocus?"Tocca di nuovo per rivedere tutti":"Tocca un nome per vedere solo le sue ferie")+'</p>'+rows:'<p class="none">Nessuna feria inserita.</p>')+(none.length&&rows?'<p class="nobody"><b>Ancora senza ferie:</b> '+none.join(", ")+'</p>':"");
}
function sheetPlanDay(){
  var people=visibleUsers().slice().sort(sortByName), away=onLeave(sheet.date,people), rest=people.filter(function(u){return away.indexOf(u)<0;});
  return sheetFrame(dayTitle(sheet.date),away.length+" in ferie su "+people.length,
    '<div class="group"><h3>In ferie <b>'+away.length+'</b></h3>'+(away.map(function(u){return '<div class="row"><span>'+fullName(u)+'</span>'+chip(eventFor(sheet.date,u.id))+'</div>';}).join("")||'<p class="none">Nessuno</p>')+'</div>'+
    '<div class="group"><h3>Non in ferie <b>'+rest.length+'</b></h3><p class="names">'+(rest.map(fullName).join(", ")||"Nessuno")+'</p></div>',editableUsers().length?'<button class="btn main wide"'+act("planFrom")+'>Inserisci ferie da questo giorno</button>':"");
}
function openPlan(){ loadEventsForReportYear(); var p=editableUsers(); sheet={type:"plan",userId:currentUser.role==="employee"?currentUser.id:(p.length===1?p[0].id:""),from:"",to:"",code:"c01",error:""}; render(); }
function rangeDays(a,b){ var out=[]; if(!a||!b||b<a) return out; var d=new Date(a+"T00:00:00"); while(isoLocal(d)<=b&&out.length<400){ var k=isoLocal(d); if(!isBlockedDay(k))out.push(k); d.setDate(d.getDate()+1);} return out; }
function planSummary(){
  var s=sheet, u=db.users.find(function(x){return x.id===s.userId;}), n=rangeDays(s.from,s.to).length, t="";
  if(s.from&&s.to) t=s.to<s.from?"La data finale viene prima di quella iniziale.":n?plural(n,"giornata da inserire","giornate da inserire")+", senza weekend e festivi.":"Nel periodo ci sono solo weekend e festivi.";
  var py=+s.from.slice(0,4), ty=thisYear();
  if(u&&isFerieCode(s.code)&&(py===ty||py===ty+1)&&pastReady(u)&&yearLoaded(ty)&&yearLoaded(py)){ var left=userReport(u,py)[s.code+"R"]; t+=" Residuo "+s.code.toUpperCase()+" "+py+" prima di questo inserimento: "+left+"."; }
  if(!isFerieCode(s.code)) t+=" Questa causale si vede nel Calendario, non nel Piano ferie.";
  return t.trim();
}
function sheetPlan(){
  var s=sheet;
  return sheetFrame("Inserisci ferie","",personSelect(editableUsers(),s.userId)+
    '<div class="two"><div class="field"><label for="pFrom">Dal</label><input id="pFrom" type="date" data-i="from" value="'+s.from+'"></div><div class="field"><label for="pTo">Al</label><input id="pTo" type="date" data-i="to" min="'+s.from+'" value="'+s.to+'"></div></div>'+
    codeGrid(s.code,false)+'<p class="sum" id="pSum">'+planSummary()+'</p>'+(s.error?'<p class="err" role="alert">'+htmlEscape(s.error)+'</p>':""),
    '<button class="btn main wide"'+act("savePlan")+(busy?" disabled":"")+'>'+(busy?"Salvataggio…":"Salva nel piano")+'</button>');
}
async function savePlan(){
  var s=sheet, u=db.users.find(function(x){return x.id===s.userId;}), days=rangeDays(s.from,s.to);
  if(busy) return;
  if(!u) return sheetFail("Scegli la persona.");
  if(!s.from||!s.to) return sheetFail("Indica le due date.");
  if(s.to<s.from) return sheetFail("La data finale viene prima di quella iniziale.");
  if(!days.length) return sheetFail("Nel periodo ci sono solo weekend e festivi.");
  if(days.length>60) return sheetFail("Puoi inserire al massimo 60 giornate alla volta.");
  if(!canModifyUserEvents(u.id)) return sheetFail("Non puoi modificare questa persona.");
  busy=true; s.error=""; render();
  try{
    await writeEventRange(u.id,days,s.code);
    addAudit("Piano ferie: "+statusOf(s.code).label+" per "+plainName(u)+" dal "+fmt(s.from)+" al "+fmt(s.to)+" ("+plural(days.length,"giornata","giornate")+")");
    days.forEach(function(d){loadEventsForMonth(monthKeyOf(d));});
    busy=false; closeSheet(); toast(plural(days.length,"giornata salvata","giornate salvate"));
  }catch(e){
    console.error(e);
    sheetFail(e.code==="occupied"?"Non ho salvato nulla. Già occupat"+(e.busy.length===1?"o: ":"i: ")+e.busy.map(function(b){return fmt(b.date)+" ("+statusOf(b.type).short+")";}).join(", ")+".":errorText(e));
  }
}

/* =========================================================
   RIEPILOGO
   ========================================================= */
/* Giorni di partenza. In archivio c'è l'ultima partenza scritta a mano, con il suo anno
   (balYear; se manca è il 2026). Gli anni dopo si ricavano da soli ogni 1° gennaio:
   C01 = 28, F14 = 4, C02 = ferie rimaste dell'anno prima (C01 e C02 non usate). */
const BAL_CODES=["c01","c02","f14"], BASE_YEAR=2026, NEW_YEAR={c01:28,f14:4};
function thisYear(){ return +todayStr().slice(0,4); }
function balYear(u){ return +u.balYear||BASE_YEAR; }
function usedInYear(u,y){
  if(y<thisYear()) return ((db.pastUse||{})[y]||{})[u.id]||{};
  var n={};
  Object.keys(db.events).forEach(function(d){ if(d.slice(0,4)!==String(y)||isBlockedDay(d))return; var st=normalizeEventCode(db.events[d][u.id]); if(st&&st!=="present") n[st]=(n[st]||0)+1; });
  return n;
}
function yearStart(u,year){
  var s={}, y=balYear(u);
  BAL_CODES.forEach(function(k){ s[k]=+u[k]||0; });
  for(;y<year;y++){
    var n=usedInYear(u,y), a=Math.max(0,s.c01-(n.c01||0)), b=Math.max(0,s.c02-(n.c02||0));
    s={c01:NEW_YEAR.c01,c02:a+b,f14:NEW_YEAR.f14,auto:true,left01:a,left02:b};
  }
  return s;
}
/* Vero quando gli anni passati che servono al conto sono arrivati dal server. */
function pastReady(u){ var ok=true; for(var y=balYear(u);y<thisYear();y++)if(!loadPastYear(y))ok=false; return ok; }
function userReport(u,y){
  y=y||thisYear();
  var r={used:{}}, year=y+"-", start=yearStart(u,y);
  Object.keys(db.events).forEach(function(d){ if(d.indexOf(year)!==0||isBlockedDay(d))return; var st=normalizeEventCode(db.events[d][u.id]); if(st&&st!=="present") r.used[st]=(r.used[st]||0)+1; });
  ["c01","c02","f14"].forEach(function(k){ r[k]=r.used[k]||0; r[k+"T"]=start[k]; r[k+"R"]=r[k+"T"]-r[k]; });
  r.start=start;
  return r;
}
/* Causali contate a giorni usati; quelle eliminate compaiono solo se hanno storico. */
function usedCodes(reports){ return Object.keys(STATUS).filter(function(k){return ["present","c01","c02","f14"].indexOf(k)<0&&(STATUS[k].active!==false||reports.some(function(r){return r.used[k];}));}); }
function balText(s){ return "C01 "+s.c01+", C02 "+s.c02+", F14 "+s.f14; }
function balNote(u,r){
  var y=thisYear(), s=r.start, h="";
  if(!s.auto&&!s.c01&&!s.c02&&!s.f14) h+='<p class="bal balmiss"><b>Mancano i tuoi giorni di partenza del '+y+'.</b> Inseriscili, così il conto è giusto anche a gennaio.</p>';
  if(s.auto&&pastReady(u)) h+='<p class="bal">Le ferie '+(y-1)+' non usate sono passate da sole in C02: <b>'+plural(s.c02,"giorno","giorni")+'</b>'+(s.left02?" ("+s.left01+" dell’anno scorso e "+s.left02+" già precedenti)":"")+'. Se non torna, correggilo.</p>';
  h+='<button class="btn line balbtn"'+act("balance")+(pastReady(u)?"":" disabled")+'>Correggi i giorni di partenza</button>';
  if(todayStr().slice(5,7)==="12"){ var n=yearStart(u,y+1); h+='<div class="next"><b>Dal 1° gennaio '+(y+1)+'</b><div>'+BAL_CODES.map(function(k){return '<span>'+chip(k)+'<b>'+n[k]+'</b></span>';}).join("")+'</div><small>Le ferie che non usi entro dicembre passano da sole in C02.</small></div>'; }
  return h;
}
function openBalance(){ if(!pastReady(currentUser))return; sheet={type:"balance",error:""}; render(); }
function sheetBalance(){
  var y=thisYear(), s=yearStart(currentUser,y);
  return sheetFrame("Giorni di partenza "+y,"Quanti ne avevi il 1° gennaio, senza togliere quelli già usati",
    '<div class="balf">'+BAL_CODES.map(function(k){return '<div class="field"><label for="b_'+k+'">'+chip(k)+' '+htmlEscape(STATUS[k].desc)+'</label><input id="b_'+k+'" type="number" inputmode="numeric" min="0" max="366" step="1" value="'+s[k]+'"></div>';}).join("")+'</div>'+
    (sheet.error?'<p class="err" role="alert">'+htmlEscape(sheet.error)+'</p>':""),'<button class="btn main wide"'+act("saveBalance")+(busy?" disabled":"")+'>'+(busy?"Salvataggio…":"Salva")+'</button>');
}
function readBalance(prefix){
  var v={},ok=true;
  BAL_CODES.forEach(function(k){ var t=el(prefix+k).value.trim(); if(!/^\d{1,3}$/.test(t)||+t>366)ok=false; v[k]=+t; });
  return ok?v:null;
}
async function saveBalance(){
  if(busy) return;
  var u=currentUser, y=thisYear(), old=yearStart(u,y), v=readBalance("b_");
  if(!v) return toast("Scrivi numeri interi, da 0 a 366.",true);
  if(BAL_CODES.every(function(k){return v[k]===old[k];})&&(old.auto||v.c01||v.c02||v.f14)){ closeSheet(); return toast("Nessuna modifica"); }
  v.balYear=y; busy=true;
  document.querySelector('[data-a="saveBalance"]').disabled=true;
  try{
    await cloudDb.collection("users").doc(u.id).update(v);
    Object.assign(u,v); var x=db.users.find(function(p){return p.id===u.id;}); if(x)Object.assign(x,v);
    addAudit("Giorni di partenza "+y+" di "+plainName(u)+": da "+balText(old)+" a "+balText(v));
    busy=false; document.activeElement.blur(); closeSheet(); toast("Giorni di partenza salvati");
  }catch(e){ console.error(e); busy=false; var b=document.querySelector('[data-a="saveBalance"]'); if(b)b.disabled=false; toast(errorText(e),true); }
}
function renderReports(){
  var year=todayStr().slice(0,4);
  if(currentUser.role==="employee"){
    var r=userReport(currentUser), wait=!pastReady(currentUser);
    if(wait&&navigator.onLine)r.c02R="…";
    layout(pageHead("Riepilogo "+year)+'<h2 class="sec">Giorni residui</h2><div class="left3">'+["c01","c02","f14"].map(function(k){var s=STATUS[k];return '<div style="--c:'+s.color+'"><b>'+r[k+"R"]+'</b>'+chip(k)+'<span>'+htmlEscape(s.desc)+'</span><small>'+r[k]+' usati su '+r[k+"T"]+'</small></div>';}).join("")+'</div>'+balNote(currentUser,r)+
      '<h2 class="sec">Giorni usati</h2><div class="used">'+usedCodes([r]).map(function(k){return '<div class="row">'+chip(k)+'<span>'+htmlEscape(STATUS[k].desc)+'</span><b>'+(r.used[k]||0)+'</b></div>';}).join("")+'</div>');
    return;
  }
  var filters=filtersHtml(false), people=visibleUsers().slice().sort(sortByName), reps=people.map(function(u){var x=userReport(u);if(!pastReady(u)&&navigator.onLine)x.c02R="…";return x;}), codes=usedCodes(reps);
  layout(pageHead("Riepilogo "+year).replace("</h1>","</h1>"+filters)+(currentUser.role==="sector_manager"?'<button class="btn line balbtn no-print"'+act("balance")+(pastReady(currentUser)?"":" disabled")+'>Correggi i miei giorni di partenza</button>':"")+(people.length?'<div class="scroll"><table class="rep"><thead><tr><th rowspan="2" class="corner">Persona</th><th colspan="3">Giorni residui</th><th colspan="'+codes.length+'" class="mon">Giorni usati</th></tr><tr>'+
    ["c01","c02","f14"].concat(codes).map(function(k,i){return '<th scope="col"'+(i===3?' class="mon"':"")+' title="'+htmlEscape(STATUS[k].desc)+'">'+chip(k)+'</th>';}).join("")+'</tr></thead><tbody>'+
    people.map(function(u,i){var r=reps[i];return '<tr><th scope="row">'+fullName(u)+'<small>'+personSectorAreaLabel(u)+'</small></th>'+["c01","c02","f14"].map(function(k){return '<td class="res'+(r[k+"R"]<0?" neg":"")+'"><b>'+r[k+"R"]+'</b><small>su '+r[k+"T"]+'</small></td>';}).join("")+codes.map(function(k,j){var n=r.used[k]||0;return '<td class="'+(j===0?"mon":"")+(n?"":" zero")+'">'+n+'</td>';}).join("")+'</tr>';}).join("")+'</tbody></table></div>':'<p class="empty">Nessuna persona in questo settore.</p>')+legendHtml());
}

/* =========================================================
   PROFILO
   ========================================================= */
function renderProfile(){
  var u=currentUser, n=pendingAdminCount();
  var sees=adminUser?"":isAdmin()?'<section class="box"><h2>Vedi come utente</h2><p>Apre l’app come la vede la persona scelta. Le modifiche restano registrate a tuo nome.</p><div class="field"><label for="impSel">Persona</label><select id="impSel" data-c="imp"><option value="">Scegli la persona</option>'+db.users.filter(function(x){return x.approved&&x.role!=="admin";}).sort(sortByName).map(function(x){return '<option value="'+htmlEscape(x.id)+'">'+fullName(x)+' · '+roleLabel(x.role)+'</option>';}).join("")+'</select></div></section>':"";
  var data=[["Email",htmlEscape(u.email)],["Ruolo",roleLabel(u.role)]];
  if(u.role==="viewer") data.push(["Settori",personSectorAreaLabel(u)]);
  else if(u.role==="sector_manager") data.push(["Settore",sectorName(u.sectorId)],["Aree gestite",personSectorAreaLabel(u)]);
  else if(u.role==="employee") data.push(["Settore",sectorName(u.sectorId)],["Area",areaName(u.areaId)],["Smart working",plural(smartWeeklyLimit(u),"giorno","giorni")+" a settimana"]);
  layout('<div class="me"><span class="ava">'+initials(u)+'</span><h1>'+fullName(u)+'</h1></div>'+
    (isAdmin()?'<div class="only-mob links">'+ADMIN_PAGES.map(function(p){return '<button'+act("nav",p[0])+'>'+ico(p[2])+'<span>'+p[1]+'</span>'+(p[0]==="people"&&n?'<b class="badge">'+n+'</b>':"")+ico("right")+'</button>';}).join("")+'</div>':"")+
    '<div class="cols"><section class="box"><h2>I miei dati</h2><dl>'+data.map(function(d){return '<dt>'+d[0]+'</dt><dd>'+d[1]+'</dd>';}).join("")+'</dl></section>'+avatarBox()+sees+
    (isAdmin()?"":'<section class="box"><h2>Password</h2><p>Invia una richiesta al Super Admin. Se vuoi cambiarla subito, esci e usa “Password dimenticata?”.</p><button class="btn line"'+act("askPassword")+'>'+ico("key")+'Richiedi cambio password</button></section>')+
    '</div><button class="btn line out"'+act("logout")+'>Esci</button><p class="ver">Versione '+VERSION.slice(1)+'</p>');
}
async function requestPasswordChange(){
  if(adminUser) return toast("Non disponibile mentre vedi l’app come un altro utente.",true);
  if(db.requests.some(function(r){return r.userId===currentUser.id&&r.type==="password"&&r.status==="pending";})) return toast("Hai già una richiesta in attesa.");
  try{ await writeRequest({id:uid("request"),type:"password",userId:currentUser.id,userName:plainName(currentUser),email:currentUser.email,status:"pending",createdAt:Date.now()}); toast("Richiesta inviata al Super Admin."); }
  catch(e){ toast(errorText(e),true); }
}

/* =========================================================
   DIPENDENTI (Super Admin)
   ========================================================= */
function userLine(u,label){
  return '<button class="person"'+act("user",u.id)+'><span class="ava">'+initials(u)+'</span><span><b>'+fullName(u)+'</b><small>'+(label||htmlEscape(u.email))+'</small></span>'+ico("right")+'</button>';
}
function renderPeople(){
  var pending=pendingRegistrations(), reqs=db.requests.filter(function(r){return r.type==="password"&&r.status==="pending";});
  var top=(pending.length?'<section class="box hot"><h2>Registrazioni da approvare</h2>'+pending.map(function(u){return '<div class="pend"><span><b>'+fullName(u)+'</b><small>'+htmlEscape(u.email)+' · '+roleLabel(u.role)+' · '+personSectorAreaLabel(u)+'</small></span><span class="actions"><button class="btn main small"'+act("approve",u.id)+'>Approva</button><button class="btn line small"'+act("user",u.id)+'>Modifica</button><button class="btn line small"'+act("deleteUser",u.id)+'>Elimina</button></span></div>';}).join("")+'</section>':"")+
    (reqs.length?'<section class="box hot"><h2>Richieste cambio password</h2>'+reqs.map(function(r){return '<div class="pend"><span><b>'+htmlEscape(r.userName||r.email)+'</b><small>'+htmlEscape(r.email)+' · '+dateTime(r.createdAt)+'</small></span><span class="actions"><button class="btn main small"'+act("reset",r.id)+'>Invia email per cambiarla</button><button class="btn line small"'+act("reject",r.id)+'>Rifiuta</button></span></div>';}).join("")+'</section>':"");
  var filters='<div class="chips">'+db.sectors.map(function(s){return '<button class="chip'+(s.id===selectedSectorId?" on":"")+'" aria-pressed="'+(s.id===selectedSectorId)+'"'+act("sector",s.id)+'>'+htmlEscape(s.name)+'</button>';}).join("")+'</div>';
  var all=db.users.filter(function(u){return u.approved&&u.role!=="admin";}).sort(sortByName), sec=selectedSectorId, areas=db.areas.filter(function(a){return a.sectorId===sec;});
  var group=function(t,list,label){return list.length?'<h2 class="sec">'+t+' <b>'+list.length+'</b></h2><div class="people">'+list.map(function(u){return userLine(u,label&&label(u));}).join("")+'</div>':"";};
  var html=group("Dirigenti",all.filter(function(u){return u.role==="viewer"&&(u.visibleSectorIds||[]).indexOf(sec)>=0;}))+
    group("Referenti",all.filter(function(u){return u.role==="sector_manager"&&(u.sectorId===sec||(u.editableAreaIds||[]).some(function(id){return areas.some(function(a){return a.id===id;});}));}),function(u){return personSectorAreaLabel(u);})+
    areas.map(function(a){return group(htmlEscape(a.name)+(a.hidden===true?" (area spenta)":""),all.filter(function(u){return u.role==="employee"&&u.areaId===a.id;}));}).join("")+
    group("Senza area",all.filter(function(u){return u.role==="employee"&&u.sectorId===sec&&!areas.some(function(a){return a.id===u.areaId;});}));
  layout(pageHead("Dipendenti","",true)+top+filters+(html||'<p class="empty">Nessuna persona in questo settore.</p>'));
}
function openUser(id){ avDraft=null; sheet={type:"user",userId:id,error:""}; render(); }
function opt(v,label,sel){ return '<option value="'+htmlEscape(v)+'"'+(sel?" selected":"")+'>'+label+'</option>'; }
function detailAreaOptions(sec,cur){ return db.areas.filter(function(a){return a.sectorId===sec;}).map(function(a){return opt(a.id,htmlEscape(a.name)+(a.hidden===true?" (spenta)":""),a.id===cur);}).join(""); }
/* I permessi dipendono dal ruolo scelto nella scheda, anche prima di salvare. */
function detailPerms(role,u){
  if(role==="sector_manager") return '<fieldset class="field"><legend>Aree gestite</legend>'+db.areas.map(function(a){return '<label class="check"><input type="checkbox" class="d_ea" value="'+htmlEscape(a.id)+'"'+((u.editableAreaIds||[]).indexOf(a.id)>=0?" checked":"")+'>'+htmlEscape(a.name)+'<small>'+sectorName(a.sectorId)+(a.hidden===true?", spenta":"")+'</small></label>';}).join("")+'</fieldset>';
  if(role==="viewer") return '<fieldset class="field"><legend>Settori visibili</legend>'+db.sectors.map(function(s){return '<label class="check"><input type="checkbox" class="d_vs" value="'+htmlEscape(s.id)+'"'+((u.visibleSectorIds||[]).indexOf(s.id)>=0?" checked":"")+'>'+htmlEscape(s.name)+'</label>';}).join("")+'</fieldset>';
  return "";
}
function detailWork(role,u){
  if(role==="viewer") return "";
  var y=thisYear(), s=yearStart(u,y), ok=pastReady(u);
  return '<p class="balh"><b>Giorni di partenza '+y+'</b> Ogni 1° gennaio si aggiornano da soli.</p><div class="three">'+BAL_CODES.map(function(k){return '<div class="field"><label for="d_'+k+'">'+k.toUpperCase()+'</label><input id="d_'+k+'" type="number" min="0" max="366" step="1" data-was="'+s[k]+'" value="'+s[k]+'"'+(ok?"":" disabled")+'></div>';}).join("")+'</div>'+
    '<div class="field"><label for="d_sw">Smart working a settimana</label><select id="d_sw">'+[1,2,3,4,5].map(function(n){return opt(n,plural(n,"giorno","giorni"),smartWeeklyLimit(u)===n);}).join("")+'</select></div>';
}
function sheetUser(){
  var u=db.users.find(function(x){return x.id===sheet.userId;}); if(!u){sheet=null;return "";}
  return sheetFrame(fullName(u),htmlEscape(u.email),
    '<div class="two"><div class="field"><label for="d_n">Nome</label><input id="d_n" maxlength="60" value="'+htmlEscape(u.name)+'"></div><div class="field"><label for="d_s">Cognome</label><input id="d_s" maxlength="60" value="'+htmlEscape(u.surname||"")+'"></div></div>'+
    '<div class="two"><div class="field"><label for="d_r">Ruolo</label><select id="d_r" data-c="detailRole">'+["employee","sector_manager","viewer"].map(function(r){return opt(r,ROLE_LABELS[r],u.role===r);}).join("")+'</select></div>'+
    '<div class="field"><label for="d_st">Stato</label><select id="d_st">'+opt("1","Abilitato",u.approved)+opt("0","Non abilitato",!u.approved)+'</select></div></div>'+
    '<div class="two"><div class="field"><label for="d_d">Settore</label><select id="d_d" data-c="detailSector">'+db.sectors.map(function(s){return opt(s.id,htmlEscape(s.name),s.id===u.sectorId);}).join("")+'</select></div>'+
    '<div class="field" id="d_aw"'+(u.role==="viewer"?" hidden":"")+'><label for="d_a">Area</label><select id="d_a">'+detailAreaOptions(u.sectorId,u.areaId)+'</select></div></div>'+
    '<div id="d_perms">'+detailPerms(u.role,u)+'</div><div id="d_work">'+detailWork(u.role,u)+'</div>'+nameEditor(u)+'<p class="err" id="d_err" role="alert"></p>'+
    '<div class="more">'+(u.approved?'<button class="link"'+act("imp",u.id)+'>Vedi come questo utente</button>':"")+'<button class="link red"'+act("deleteUser",u.id)+'>Elimina profilo</button></div>',
    '<button class="btn main wide"'+act("saveUser",u.id)+'>Salva scheda</button>');
}
async function saveUser(id,btn){
  var old=db.users.find(function(x){return x.id===id;}); if(!old||!isAdmin()) return;
  var fail=function(t){el("d_err").textContent=t;el("d_err").scrollIntoView({block:"nearest"});};
  var val=function(cls){return [...document.querySelectorAll(cls+":checked")].map(function(x){return x.value;});};
  var role=el("d_r").value, sec=el("d_d").value, area=el("d_a").value, u=Object.assign({},old,{name:el("d_n").value.trim(),surname:el("d_s").value.trim(),role:role,sectorId:sec,approved:el("d_st").value==="1"}), balLog="";
  if(!u.name||!u.surname) return fail("Nome e cognome sono obbligatori.");
  if(role==="viewer"){ u.visibleSectorIds=val(".d_vs"); u.editableAreaIds=[]; u.areaId=""; if(!u.visibleSectorIds.length) return fail("Scegli almeno un settore visibile."); if(u.visibleSectorIds.indexOf(sec)<0)u.sectorId=u.visibleSectorIds[0]; }
  else{
    if(!area) return fail("Scegli l’area. Se il settore non ne ha, creala in Settori e aree.");
    u.areaId=area; u.visibleSectorIds=[sec]; u.editableAreaIds=[];
    if(role==="sector_manager"){ u.editableAreaIds=val(".d_ea"); if(!u.editableAreaIds.length) return fail("Scegli almeno un’area gestita."); if(u.editableAreaIds.indexOf(area)<0) return fail("L’area di appartenenza deve essere tra quelle gestite."); u.visibleSectorIds=Array.from(new Set(u.editableAreaIds.map(function(a){return (db.areas.find(function(x){return x.id===a;})||{}).sectorId;}).filter(Boolean))); }
    if(el("d_c01")&&BAL_CODES.some(function(k){return el("d_"+k).value.trim()!==el("d_"+k).dataset.was;})){ var bal=readBalance("d_"); if(!bal) return fail("Giorni di partenza: numeri interi, da 0 a 366."); Object.assign(u,bal,{balYear:thisYear()}); balLog=balText(yearStart(old,thisYear()))+" → "+balText(bal); }
    if(el("d_sw"))u.swDaysPerWeek=Number(el("d_sw").value);
  }
  u.initials=createInitialsForUser(u.name,u.surname); u.label=el('d_lab').value.trim();
  btn.disabled=true;
  try{ var w=Object.assign({},u); if(!balLog)BAL_CODES.concat("balYear").forEach(function(k){delete w[k];}); await writeUser(w); Object.assign(old,w); addAudit("Aggiornata scheda di "+plainName(u)+(balLog?". Giorni di partenza "+thisYear()+": "+balLog:"")); document.activeElement.blur(); sheet=null; render(); toast("Scheda salvata"); }
  catch(e){ console.error(e); btn.disabled=false; fail(errorText(e)); }
}
async function approveRegistration(id){
  var u=db.users.find(function(x){return x.id===id;}); if(!u) return;
  try{ await cloudDb.collection("users").doc(id).update({approved:true}); u.approved=true; addAudit("Approvata registrazione di "+plainName(u)); render(); toast(plainName(u)+" può accedere"); }
  catch(e){ toast(errorText(e),true); }
}
async function deleteUser(id){
  var u=db.users.find(function(x){return x.id===id;}); if(!u) return;
  if(!await ask("Eliminare "+plainName(u)+"?","Vengono eliminati il profilo e tutte le sue assenze. Non si può annullare. L’accesso va poi eliminato anche in Firebase, Authentication, Users.","Elimina",true)) return;
  try{ await deleteAllUserEvents(id); await deleteUserRemote(id); addAudit("Eliminato profilo di "+plainName(u)); db.users=db.users.filter(function(x){return x.id!==id;}); sheet=null; render(); toast("Profilo eliminato. Elimina anche l’accesso in Firebase Authentication."); }
  catch(e){ console.error(e); toast("Eliminazione incompleta. "+errorText(e),true); }
}
async function decidePassword(id,ok){
  var r=db.requests.find(function(x){return x.id===id;}); if(!r||r.status!=="pending") return;
  if(!await ask(ok?"Inviare l’email per cambiare la password?":"Rifiutare la richiesta?",ok?plainName({name:r.userName})+" riceverà un link di Firebase all’indirizzo "+r.email+" e sceglierà la nuova password.":"La password resta quella attuale.",ok?"Invia email":"Rifiuta",!ok)) return;
  try{
    if(ok) await firebaseAuth.sendPasswordResetEmail(r.email);
    await cloudDb.collection("requests").doc(id).update({status:ok?"approved":"rejected",decidedAt:Date.now(),decidedBy:currentUser.id});
    toast(ok?"Email inviata":"Richiesta rifiutata");
  }catch(e){ console.error(e); toast("Operazione non riuscita. Riprova.",true); }
}

/* =========================================================
   CAUSALI (Super Admin)
   ========================================================= */
const SWATCHES = ["#7B2CBF","#0E9AA7","#E63E8C","#7A4A21","#5B8C0A","#36C5F0","#B8003A","#0B3D91","#8D99AE","#FF9FB2"];
/* Un colore è libero se non è già di una causale e non si confonde con festivi, presenti o sfondo. */
function colorConflict(c,except){
  var k=Object.keys(STATUS).find(function(k){return k!=="present"&&k!==except&&STATUS[k].active!==false&&colorDistance(STATUS[k].color,c)<40;});
  if(k) return "Colore già usato, o quasi uguale, da "+STATUS[k].short+".";
  if(colorDistance(c,"#D92121")<40) return "Troppo simile al rosso dei festivi.";
  if(colorDistance(c,"#474E57")<40) return "Troppo simile alle finestre dei presenti.";
  if(colorDistance(c,"#FFFFFF")<60) return "Troppo chiaro sul fondo bianco.";
  return "";
}
let newColor=null;
function renderCausali(){
  if(newColor===null) newColor=SWATCHES.find(function(c){return !colorConflict(c);})||"#7B2CBF";
  var keys=Object.keys(STATUS).filter(function(k){return k!=="present";});
  var line=function(k){var s=STATUS[k];return '<div class="row caus">'+chip(k)+'<span>'+htmlEscape(s.desc)+'</span>'+(s.fixed?'<small>fissa</small>':s.active===false?'<button class="btn line small"'+act("causOn",k)+'>Riattiva</button>':'<button class="btn line small"'+act("causOff",k)+'>Elimina</button>')+'</div>';};
  var gone=keys.filter(function(k){return STATUS[k].active===false;});
  layout(pageHead("Causali","",true)+'<div class="cols"><section class="box"><h2>In uso</h2>'+keys.filter(function(k){return STATUS[k].active!==false;}).map(line).join("")+(gone.length?'<h2 class="sp">Eliminate</h2><p>Non si possono più inserire. Le giornate già registrate restano nello storico.</p>'+gone.map(line).join(""):"")+'</section>'+
    '<section class="box"><h2>Nuova causale</h2><div class="two code-desc"><div class="field"><label for="cCode">Codice</label><input id="cCode" maxlength="8" placeholder="C07" autocapitalize="characters"></div><div class="field"><label for="cDesc">Descrizione</label><input id="cDesc" maxlength="60"></div></div>'+
    '<fieldset class="field"><legend>Colore</legend><div class="swatches" id="cSw">'+swatchesHtml()+'</div></fieldset><p class="err" id="cErr" role="alert"></p><button class="btn main"'+act("addCaus")+'>Crea causale</button></section></div>');
}
function swatchesHtml(){ return SWATCHES.filter(function(c){return !colorConflict(c);}).map(function(c){return '<button type="button" style="background:'+c+'" class="'+(c===newColor?"on":"")+'" aria-pressed="'+(c===newColor)+'" aria-label="Colore '+c+'"'+act("color",c)+'></button>';}).join("")+'<label class="own'+(SWATCHES.indexOf(newColor)<0?" on":"")+'"><input type="color" data-c="color" value="'+newColor+'"><span>Altro colore</span></label>'; }
async function addCausale(btn){
  var fail=function(t){el("cErr").textContent=t;}, code=el("cCode").value.trim().toUpperCase(), desc=el("cDesc").value.trim(), id=code.toLowerCase();
  if(!/^[A-Z0-9]{2,8}$/.test(code)) return fail("Il codice ha da 2 a 8 lettere o numeri, senza spazi.");
  if(RESERVED_CODES.indexOf(id)>=0) return fail("Il codice "+code+" è riservato.");
  if(STATUS[id]) return fail(STATUS[id].active===false?"Il codice "+code+" è tra le causali eliminate: riattivalo da lì.":"Il codice "+code+" esiste già.");
  if(!desc) return fail("Scrivi la descrizione.");
  var c=colorConflict(newColor); if(c) return fail(c);
  btn.disabled=true;
  try{ await writeCausale({id:id,code:code,description:desc,color:newColor,active:true,createdAt:Date.now()}); addAudit("Creata causale "+code+" - "+desc); newColor=null; toast("Causale "+code+" disponibile per tutti"); regions.main=null; document.activeElement.blur(); render(); }
  catch(e){ console.error(e); btn.disabled=false; fail(errorText(e)); }
}
async function setCausale(id,on){
  var s=STATUS[id]; if(!s||s.fixed) return;
  if(on){ var c=colorConflict(s.color,id); if(c) return toast("Non si può riattivare: "+c.charAt(0).toLowerCase()+c.slice(1),true); }
  if(!on&&!await ask("Eliminare "+s.short+"?","Nessuno potrà più inserirla. Le giornate già registrate restano nel calendario e nel riepilogo.","Elimina",true)) return;
  var old=(db.causali||[]).find(function(c){return c.id===id;});
  try{ await writeCausale(Object.assign({code:s.short,description:s.desc,color:s.color},old||{},{id:id,active:on})); addAudit((on?"Riattivata":"Eliminata")+" causale "+s.short); toast(on?"Causale riattivata":"Causale eliminata"); }
  catch(e){ console.error(e); toast(errorText(e),true); }
}

/* =========================================================
   SETTORI E AREE (Super Admin)
   ========================================================= */
function slugifyId(t){return(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||uid("s");}
function freeId(base,list){ var id=base,n=2; while(list.some(function(x){return x.id===id;}))id=base+"-"+(n++); return id; }
function viewers(){ return db.users.filter(function(u){return u.approved&&u.role==="viewer";}).sort(sortByName); }
function renderSectors(){
  layout(pageHead("Settori e aree","",true)+'<p class="lead">Un’area spenta sparisce da calendario, piano ferie, riepilogo e registrazione. I suoi dati restano salvati.</p><div class="cols">'+
    db.sectors.map(function(s){
      var heads=viewers().filter(function(u){return (u.visibleSectorIds||[]).indexOf(s.id)>=0;}), others=viewers().filter(function(u){return heads.indexOf(u)<0;});
      return '<section class="box"><h2>'+htmlEscape(s.name)+'</h2><p>'+(heads.length?(heads.length===1?"Dirigente: ":"Dirigenti: ")+heads.map(fullName).join(", "):"Nessun dirigente assegnato")+'</p>'+
        db.areas.filter(function(a){return a.sectorId===s.id;}).map(function(a){var on=a.hidden!==true;return '<div class="row"><span>'+htmlEscape(a.name)+'<small>'+(on?"attiva":"spenta")+'</small></span><button class="switch'+(on?" on":"")+'" role="switch" aria-checked="'+on+'" aria-label="Area '+htmlEscape(a.name)+'"'+act("toggleArea",a.id)+'><i></i></button></div>';}).join("")+
        switchRow(s.avatars===true,"Avatar",s.avatars===true?"Permessi: ognuno sceglie se usarlo, dal Profilo":"Spenti: tutti compaiono con gli oggetti","avSector",s.id)+
        '<div class="inline"><input data-area="'+htmlEscape(s.id)+'" maxlength="60" placeholder="Nuova area" aria-label="Nuova area in '+htmlEscape(s.name)+'"><button class="btn line"'+act("addArea",s.id)+'>Aggiungi</button></div>'+
        (others.length?'<div class="field"><label>Assegna un dirigente<select data-c="setHead" data-x="'+htmlEscape(s.id)+'"><option value="">Scegli</option>'+others.map(function(u){return opt(u.id,fullName(u));}).join("")+'</select></label></div>':"")+'</section>';
    }).join("")+
    '<section class="box"><h2>Nuovo settore</h2><div class="field"><label for="nSec">Nome</label><input id="nSec" maxlength="60"></div><div class="field"><label for="nArea">Prima area</label><input id="nArea" maxlength="60"></div><div class="field"><label for="nHead">Dirigente</label><select id="nHead"><option value="">Da assegnare dopo</option>'+viewers().map(function(u){return opt(u.id,fullName(u));}).join("")+'</select></div><p class="err" id="nErr" role="alert"></p><button class="btn main"'+act("addSector")+'>Crea settore</button></section></div>');
}
async function toggleArea(id){
  var a=db.areas.find(function(x){return x.id===id;}); if(!a) return;
  var off=a.hidden!==true, n=db.users.filter(function(u){return u.approved&&isWorker(u)&&u.areaId===id;}).length;
  if(off&&!await ask("Spegnere "+a.name+"?",(n?plural(n,"persona non comparirà","persone non compariranno")+" più nel calendario. ":"")+"Nessun dato viene cancellato e puoi riaccenderla quando vuoi.","Spegni")) return;
  try{ await writeArea(Object.assign({},a,{hidden:off})); a.hidden=off; addAudit((off?"Spenta":"Attivata")+" area "+a.name); render(); toast("Area "+a.name+(off?" spenta":" attiva")); }
  catch(e){ console.error(e); toast(errorText(e),true); }
}
async function addArea(sid){
  var inp=[...document.querySelectorAll("[data-area]")].find(function(x){return x.dataset.area===sid;}), nm=inp.value.trim(); if(!nm) return toast("Scrivi il nome dell’area.",true);
  if(db.areas.some(function(a){return a.sectorId===sid&&a.name.toLowerCase()===nm.toLowerCase();})) return toast("In questo settore c’è già un’area con questo nome.",true);
  var a={id:freeId(slugifyId(sid+"-"+nm),db.areas),sectorId:sid,name:nm,color:"#6A5570"};
  try{ await writeArea(a); if(!db.areas.some(function(x){return x.id===a.id;}))db.areas.push(a); addAudit("Creata area "+nm); inp.blur(); inp.value=""; render(); toast("Area creata"); }
  catch(e){ console.error(e); toast(errorText(e),true); }
}
async function addHead(sid,userId){
  var u=db.users.find(function(x){return x.id===userId;}); if(!u) return;
  var list=Array.from(new Set((u.visibleSectorIds||[]).concat(sid)));
  await cloudDb.collection("users").doc(userId).update({visibleSectorIds:list}); u.visibleSectorIds=list; addAudit(plainName(u)+" dirigente di "+(sectorById(sid)||{name:sid}).name);
}
async function addSector(btn){
  var fail=function(t){el("nErr").textContent=t;}, nm=el("nSec").value.trim(), an=el("nArea").value.trim(), head=el("nHead").value;
  if(!nm||!an) return fail("Scrivi il nome del settore e della prima area.");
  if(db.sectors.some(function(s){return s.name.toLowerCase()===nm.toLowerCase();})) return fail("Esiste già un settore con questo nome.");
  var s={id:freeId(slugifyId(nm),db.sectors),name:nm,hasAreas:true}, a={id:freeId(slugifyId(nm+"-"+an),db.areas),sectorId:s.id,name:an,color:"#6A5570"};
  btn.disabled=true;
  try{ await writeSector(s); await writeArea(a); if(!sectorById(s.id))db.sectors.push(s); if(!db.areas.some(function(x){return x.id===a.id;}))db.areas.push(a); addAudit("Creato settore "+nm); if(head)await addHead(s.id,head); regions.main=null; document.activeElement.blur(); render(); toast("Settore creato"); }
  catch(e){ console.error(e); btn.disabled=false; fail(errorText(e)); }
}

/* =========================================================
   STORICO E BACKUP (Super Admin)
   ========================================================= */
function renderLog(){
  layout(pageHead("Storico",'<button class="btn line"'+act("backup")+'>Scarica backup JSON</button>',true)+
    '<div class="log">'+(db.audit.slice(0,80).map(function(a){return '<div><time>'+htmlEscape(a.at)+'</time><b>'+htmlEscape(a.text)+'</b><small>'+htmlEscape(a.by)+'</small></div>';}).join("")||'<p class="empty">Nessuna modifica registrata.</p>')+'</div>'+
    '<section class="box"><h2>Rimozioni SW della versione 213</h2><p>I colleghi vedono nome e ora solo delle rimozioni fatte dalla versione 218 in poi. Con questo pulsante rendi visibili, senza motivo né operatore, anche quelle precedenti.</p><button class="btn line"'+act("oldExSw")+'>Aggiorna le rimozioni precedenti</button></section>');
}
async function exportData(btn){
  btn.disabled=true;
  try{
    var data=await readFullBackup(), b=new Blob([JSON.stringify({version:VERSION,exportedAt:new Date().toISOString(),data:data},null,2)],{type:"application/json"}), a=document.createElement("a");
    a.href=URL.createObjectURL(b); a.download="backup-"+todayStr()+".json"; a.click(); setTimeout(function(){URL.revokeObjectURL(a.href);},2000);
    toast("Backup scaricato: "+data.users.length+" utenti, "+data.events.length+" giornate");
  }catch(e){ console.error(e); toast("Backup non riuscito. "+errorText(e),true); }
  btn.disabled=false;
}

/* =========================================================
   EVENTI E AVVIO
   ========================================================= */
const ACTIONS = {
  login:login, register:renderRegister, forgot:renderForgotPassword, sendForgot:sendForgot, toLogin:function(){page=null;renderLogin();}, sendRegister:function(x,y,b){registerUser(b);}, logout:logout,
  nav:nav, stopImp:stopImpersonation, imp:startImpersonation,
  sector:function(x){selectedSectorId=x;selectedAreaFilter="all";calendarView="settore";sceneNote=null;render();}, area:function(x){selectedAreaFilter=x;calendarView="settore";sceneNote=null;render();}, me:function(){calendarView="personale";selectedAreaFilter="all";sceneNote=null;render();},
  month:function(x){changeMonth(+x);}, today:function(){goToday();}, day:openDay, window:function(x){sceneNote=sceneNote===x?null:x;render();},
  insert:openInsert, remove:removeEvent, saveInsert:saveInsert, saveExSw:saveExSw, closeSheet:closeSheet,
  code:function(x){sheet.code=x;sheet.error="";render();},
  balance:openBalance, saveBalance:saveBalance, plan:openPlan, savePlan:savePlan, planDay:function(x){sheet={type:"planDay",date:x};render();}, print:function(){window.print();}, period:function(x){planFocus=null;selectedPlanPeriod=x;loadEventsForPlanPeriod();render();},
  avPick:function(k,i,b){avDraft.a[k]=+i;b.parentNode.querySelectorAll('button').forEach(function(x){x.className=x===b?'on':'';});avRefresh();},
  avSector:toggleAvatars,
  avToggle:function(){var on=currentUser.avatarOn===true;avStore({avatarOn:!on},on?'Ora compari con gli oggetti':'Avatar attivo: ora scegli l’aspetto');},
  avSave:function(){avStore({avatar:avDraft.a},'Avatar salvato');},
  planFocus:function(x){planFocus=planFocus===x?null:x;render();if(planFocus&&!desk.matches)el("pmonths").scrollIntoView({block:"start"});},
  planFrom:function(){var d=sheet.date;openPlan();sheet.from=d;sheet.to=d;if(+d.slice(0,4)===thisYear()+1)loadEventsForReportYear(d.slice(0,4));render();},
  askPassword:requestPasswordChange, user:openUser, saveUser:function(x,y,b){saveUser(x,b);}, approve:approveRegistration, deleteUser:deleteUser, reset:function(x){decidePassword(x,true);}, reject:function(x){decidePassword(x,false);},
  color:function(x){newColor=x;el("cSw").innerHTML=swatchesHtml();el("cErr").textContent="";}, addCaus:function(x,y,b){addCausale(b);}, causOff:function(x){setCausale(x,false);}, causOn:function(x){setCausale(x,true);},
  toggleArea:toggleArea, addArea:addArea, addSector:function(x,y,b){addSector(b);},
  backup:function(x,y,b){exportData(b);}, oldExSw:async function(x,y,b){b.disabled=true;try{var n=await publishOldExSw();toast(n?plural(n,"rimozione aggiornata","rimozioni aggiornate"):"Era già tutto aggiornato");}catch(e){console.error(e);toast(errorText(e),true);}b.disabled=false;},
  confirmYes:function(){closeConfirm(true);}, confirmNo:function(){closeConfirm(false);}
};
const CHANGES = {
  filter:function(n){var v=n.value;n.blur();if(v==="me")ACTIONS.me();else if(v.slice(0,2)==="s:")ACTIONS.sector(v.slice(2));else{selectedSectorId=(db.areas.find(function(x){return x.id===v.slice(2);})||{}).sectorId||selectedSectorId;ACTIONS.area(v.slice(2));}},
  av:function(n){var k=n.dataset.x;avDraft.a[k]=k==='glasses'?n.value==='true':n.value;avRefresh();},
  regRole:refreshRegRole, regAreas:refreshRegAreas, who:function(n){sheet.userId=n.value;sheet.error="";n.blur();render();},
  imp:function(n){if(n.value)startImpersonation(n.value);}, color:function(n){newColor=n.value.toUpperCase();el("cErr").textContent=colorConflict(newColor);el("cSw").innerHTML=swatchesHtml();},
  detailRole:function(){var u=db.users.find(function(x){return x.id===sheet.userId;}),r=el("d_r").value;el("d_perms").innerHTML=detailPerms(r,u);el("d_work").innerHTML=detailWork(r,u);el("d_aw").hidden=r==="viewer";},
  detailSector:function(){var u=db.users.find(function(x){return x.id===sheet.userId;});el("d_a").innerHTML=detailAreaOptions(el("d_d").value,u&&u.areaId);},
  setHead:async function(n){try{var v=n.value;n.blur();await addHead(n.dataset.x,v);render();toast("Dirigente assegnato");}catch(e){console.error(e);toast(errorText(e),true);}}
};
const INPUTS = {
  reason:function(n){sheet.reason=n.value;el("shCount").textContent=n.value.trim().length+" / 1000";},
  from:function(n){sheet.from=n.value;if(+n.value.slice(0,4)===thisYear()+1)loadEventsForReportYear(n.value.slice(0,4));el("pTo").min=n.value;if(n.value&&!sheet.to){sheet.to=n.value;el("pTo").value=n.value;}el("pSum").textContent=planSummary();},
  to:function(n){sheet.to=n.value;el("pSum").textContent=planSummary();}
};
const LOOK_ACTIONS=["nav","sector","area","me","month","today","day","window","insert","remove","closeSheet","code","plan","planDay","planFocus","planFrom","period","print","confirmNo"], LOOK_CHANGES=["filter","who"];
document.addEventListener("click",function(e){
  var b=e.target.closest&&e.target.closest("[data-a]"); if(!b||b.disabled||!ACTIONS[b.dataset.a]) return;
  hideToast();
  var a=b.dataset.a, x=b.dataset.x, y=b.dataset.y;
  if(!firebaseAuth&&["login","sendRegister","sendForgot"].indexOf(a)>=0) return toast("Connessione in corso, riprova tra un attimo.",true);
  if(!warmScope||LOOK_ACTIONS.indexOf(a)>=0) return ACTIONS[a](x,y,b);
  toast("Mi collego, un attimo…");
  if(onReady) return;
  var was=sheet;
  onReady=function(){
    var n=[...document.querySelectorAll('[data-a="'+a+'"]')].find(function(k){return k.dataset.x===x&&k.dataset.y===y&&!k.disabled;});
    if(n&&sheet===was){ hideToast(); ACTIONS[a](x,y,n); } else toast("Pronto, ora puoi continuare");
  };
});
document.addEventListener("change",function(e){
  var n=e.target, f=n.dataset&&CHANGES[n.dataset.c]; if(!f) return;
  if(warmScope&&LOOK_CHANGES.indexOf(n.dataset.c)<0){ n.value=""; toast("Mi collego, un attimo… poi riprova"); return; }
  f(n);
});
document.addEventListener("input",function(e){ var f=e.target.dataset&&INPUTS[e.target.dataset.i]; if(f)f(e.target); });
document.addEventListener("keydown",function(e){
  if(e.key==="Escape"){ if(confirmDone)closeConfirm(false); else if(sheet)closeSheet(); }
  if(e.key==="Enter"&&(e.target.id==="lEmail"||e.target.id==="lPw"))login();
  if(e.key==="Tab"){ // il focus resta nel pannello aperto
    var d=document.querySelector("#confirm .dialog")||document.querySelector("#sheet .dialog"); if(!d) return;
    var f=[...d.querySelectorAll("button,input,select,textarea,summary")].filter(function(x){return !x.disabled&&x.offsetParent;}); if(!f.length) return;
    if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}
    else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}
    else if(!d.contains(document.activeElement)){e.preventDefault();f[0].focus();}
  }
});
desk.addEventListener("change",function(){ if(desk.matches&&sheet&&sheet.type==="day")sheet=null; if(currentUser)render(); });
/* Vale anche quando cambia solo lo spazio utile, per esempio per la barra di scorrimento. */
var lastWidth=0, resizeTimer=null;
new ResizeObserver(function(){ var w=document.documentElement.clientWidth; if(w===lastWidth)return; lastWidth=w; clearTimeout(resizeTimer); resizeTimer=setTimeout(function(){ if(currentUser&&page==="calendar"&&!isUserEditingForm())render(); fitHolidayNames(); },80); }).observe(document.documentElement);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fitHolidayNames);

function render(){
  if(!currentUser)return renderLogin();
  if(ADMIN_PAGES.some(function(p){return p[0]===page;})&&!isAdmin())page="calendar";
  ({calendar:renderCalendar,plan:renderPlan,reports:renderReports,profile:renderProfile,people:renderPeople,causali:renderCausali,sectors:renderSectors,log:renderLog}[page]||renderCalendar)();
}

/* ---- Avvio veloce ----
   Chi è già entrato su questo telefono vede subito la copia locale; intanto Firebase
   controlla l'accesso e aggiorna i dati. Finché non ha risposto non si salva nulla. */
function warmStart(){
  var u=db.owner&&db.users.find(function(x){return x.id===db.owner&&x.approved===true;});
  if(!u) return false;
  warmScope=scopeKey(u); currentUser=u; selectInitialContext(u); page="calendar";
  document.documentElement.classList.add("syncing");
  try{ render(); return true; }
  catch(e){ console.error(e); warmScope=null; currentUser=null; document.documentElement.classList.remove("syncing"); return false; }
}
function renderSplash(){
  document.body.className="boot"; regions.top=null;
  app.innerHTML='<div class="splash" role="status"><img src="./icons/icon-192.png" alt="" width="84" height="84"><b>Gestione Personale</b><small>Apro i tuoi dati…</small></div>';
}
function startFirebase(){
  try{ initFirebaseSync(); initFirebaseAuth(); }
  catch(e){
    console.error(e);
    if(warmScope) toast("Connessione assente. Vedi gli ultimi dati salvati sul telefono.",true);
    else renderLogin("Connessione assente. Controlla la rete e riapri l’app.");
  }
}
loadLocalCache();
if(!warmStart()){ if(wasSignedIn())renderSplash(); else renderLogin(); }
