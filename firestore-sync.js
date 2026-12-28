/* Gestione Personale v219 - Firestore sicuro e sincronizzazione puntuale */
let cloudDb=null,cloudReady=false,cloudEnabled=false,privateListenersAttached=false,accessProfile=null,profileMissing=false,publicListenersFailed=false;
let unsubscribers=[];
const loadedEventMonths=new Set(),readyEventMonths=new Set(),pastYears={};
/* Anno già chiuso: basta una lettura, si tengono solo i giorni usati per persona e causale. */
function loadPastYear(y){
  if(pastYears[y]==="ok")return true;
  if(pastYears[y]||!cloudEnabled||!accessProfile||accessProfile.approved!==true)return false;
  pastYears[y]="wait";
  unsubscribers.push(scoped(cloudDb.collection("events")).where("date",">=",y+"-01-01").where("date","<",(y+1)+"-01-01").onSnapshot(function(s){
    if(s.metadata&&s.metadata.fromCache)return;
    var use={};
    s.forEach(function(d){var e=d.data(),t=normalizeEventCode(e.type);if(!t||t==="present"||isBlockedDay(e.date))return;var u=use[e.userId]||(use[e.userId]={});u[t]=(u[t]||0)+1;});
    if(!db.pastUse)db.pastUse={};
    db.pastUse[y]=use;pastYears[y]="ok";afterRemoteChange();
  },function(e){setTimeout(function(){delete pastYears[y];},15000);handleSnapError("events:"+y)(e);}));
  return false;
}

function initFirebaseSync(){try{if(!window.firebase||!window.GESTIONE_FIREBASE_CONFIG)return;if(!firebase.apps.length)firebase.initializeApp(window.GESTIONE_FIREBASE_CONFIG);cloudDb=firebase.firestore();cloudEnabled=true;attachPublicListeners();}catch(e){console.error("Firebase init error",e);}}
function docsOf(s){var a=[];s.forEach(function(d){a.push(Object.assign({},d.data(),{id:d.id}));});return a;}
function attachPublicListeners(){
  publicListenersFailed=false;
  function failed(n){return function(e){publicListenersFailed=true;handleSnapError(n)(e);};}
  cloudDb.collection("sectors").onSnapshot(function(s){var a=docsOf(s);db.sectors=(a.length?a:INITIAL_SECTORS.slice()).sort(function(x,y){return String(x.name).localeCompare(String(y.name),"it",{numeric:true});});afterRemoteChange();},failed("sectors"));
  cloudDb.collection("areas").onSnapshot(function(s){var a=docsOf(s);db.areas=a.length?a:INITIAL_AREAS.slice();afterRemoteChange();},failed("areas"));
}
/* I permessi delle query dipendono da questi campi: se cambiano si riparte da zero. */
function scopeKey(p){return JSON.stringify([p.approved===true,p.role,p.sectorId||"",p.areaId||"",(p.visibleSectorIds||[]).slice().sort(),(p.editableAreaIds||[]).slice().sort()]);}
function attachPrivateListeners(){
  if(privateListenersAttached||!firebaseAuth||!firebaseAuth.currentUser)return;privateListenersAttached=true;
  if(publicListenersFailed)attachPublicListeners();
  var me=firebaseAuth.currentUser.uid,key=null;
  unsubscribers.push(cloudDb.collection("users").doc(me).onSnapshot(function(d){
    if(!d.exists){
      if(d.metadata&&d.metadata.fromCache)return;
      if(key){clearLocalCache();window.location.reload();return;}
      profileMissing=true;return;
    }
    var p=Object.assign({},d.data(),{id:me});
    if(key&&key!==scopeKey(p)){clearLocalCache();window.location.reload();return;}
    accessProfile=p;
    if(key)return;
    key=scopeKey(p);
    if(!db.users.some(function(u){return u.id===me;}))db.users=[p];else db.users=db.users.map(function(u){return u.id===me?p:u;});
    cloudReady=true;
    if(p.approved===true)attachProfileListeners(me);
    afterRemoteChange();
  },function(e){profileMissing=true;handleSnapError("profilo")(e);}));
}
/* Applica a una query i limiti del ruolo. Le stesse condizioni sono in firestore.rules. */
function scoped(q){
  var p=accessProfile;
  if(p.role==="admin")return q;
  if(p.role==="viewer")return q.where("sectorId","in",((p.visibleSectorIds||[]).length?p.visibleSectorIds:[p.sectorId]).slice(0,10));
  if(p.role==="sector_manager")return q.where("areaId","in",((p.editableAreaIds||[]).length?p.editableAreaIds:[p.areaId]).slice(0,10));
  return q.where("sectorId","==",p.sectorId);
}
function attachProfileListeners(me){
  var isAdmin=accessProfile.role==="admin";
  var uq=cloudDb.collection("users");
  if(!isAdmin)uq=scoped(uq.where("approved","==",true));
  unsubscribers.push(uq.onSnapshot(function(s){var a=docsOf(s);if(!a.some(function(u){return u.id===me;}))a.push(accessProfile);db.users=a;afterRemoteChange();},handleSnapError("users")));
  unsubscribers.push(cloudDb.collection("causali").onSnapshot(function(s){db.causali=docsOf(s);rebuildStatus();afterRemoteChange();},handleSnapError("causali")));
  var q=isAdmin?cloudDb.collection("requests").orderBy("createdAt","desc").limit(100):cloudDb.collection("requests").where("userId","==",me).limit(20);
  unsubscribers.push(q.onSnapshot(function(s){db.requests=docsOf(s);afterRemoteChange();},handleSnapError("requests")));
  if(isAdmin){
    unsubscribers.push(cloudDb.collection("audit").orderBy("atTs","desc").limit(80).onSnapshot(function(s){db.audit=docsOf(s);afterRemoteChange();},handleSnapError("audit")));
    unsubscribers.push(cloudDb.collection("meta").doc("config").onSnapshot(function(d){if(d.exists)db.lastRead=d.data().lastRead||{};},handleSnapError("meta")));
  }
  loadEventsForMonth(monthKeyOf(todayStr()));
}
function handleSnapError(n){return function(e){console.error("Errore Firestore ("+n+")",e);};}
function loadEventsForMonth(m){
  if(!cloudEnabled||!firebaseAuth||!firebaseAuth.currentUser||!accessProfile||accessProfile.approved!==true||loadedEventMonths.has(m))return;loadedEventMonths.add(m);
  var p=m.split("-").map(Number),start=m+"-01",end=(p[1]===12?p[0]+1:p[0])+"-"+String(p[1]===12?1:p[1]+1).padStart(2,"0")+"-01";
  function range(q){return q.where("date",">=",start).where("date","<",end);}
  function clear(o){Object.keys(o).forEach(function(k){if(k>=start&&k<end)delete o[k];});}
  function history(q,target,name){
    unsubscribers.push(q.onSnapshot(function(s){clear(target());docsOf(s).forEach(function(e){(target()[e.date]||(target()[e.date]=[])).push(e);});afterRemoteChange();},handleSnapError(name+":"+m)));
  }
  // Storico Ex SW: il documento completo (motivo e operatore) è leggibile solo
  // da interessato, referente, dirigente e admin. I colleghi leggono exSwPublic.
  if(accessProfile.role==="employee"){
    history(range(cloudDb.collection("exSw").where("userId","==",accessProfile.id)),function(){return db.exSwFull;},"exSw");
    history(range(scoped(cloudDb.collection("exSwPublic"))),function(){return db.exSwPub;},"exSwPublic");
  }else history(range(scoped(cloudDb.collection("exSw"))),function(){return db.exSwFull;},"exSw");
  unsubscribers.push(range(scoped(cloudDb.collection("events"))).onSnapshot(function(s){
    clear(db.events);if(!db.eventMeta)db.eventMeta={};clear(db.eventMeta);
    s.forEach(function(d){var e=d.data();if(!db.events[e.date])db.events[e.date]={};db.events[e.date][e.userId]=normalizeEventCode(e.type);
      if(!db.eventMeta[e.date])db.eventMeta[e.date]={};
      db.eventMeta[e.date][e.userId]={createdAt:e.createdAt||null,updatedAt:e.updatedAt||null,legacy:!e.createdAt};
    });if(!(s.metadata&&s.metadata.fromCache))readyEventMonths.add(m);afterRemoteChange();},function(e){loadedEventMonths.delete(m);handleSnapError("events:"+m)(e);}));
}
function isUserEditingForm(){var e=document.activeElement,t=e&&(e.tagName||"").toUpperCase();return !!e&&(t==="INPUT"||t==="TEXTAREA"||t==="SELECT"||e.isContentEditable);}
var afterRemoteChangeTimer=null;
/* Più aggiornamenti ravvicinati producono un solo ridisegno. */
function afterRemoteChange(){clearTimeout(afterRemoteChangeTimer);afterRemoteChangeTimer=setTimeout(applyRemoteChange,60);}
function applyRemoteChange(){
  if(isUserEditingForm()){afterRemoteChangeTimer=setTimeout(applyRemoteChange,1200);return;}
  if(accessProfile&&accessProfile.approved===true)persistLocal();
  if(currentUser){var f=db.users.find(function(u){return u.id===currentUser.id&&u.approved;});if(f)currentUser=f;else if(cloudReady&&!adminUser)currentUser=null;}
  if(currentUser)render();
  else if(page==="register"&&typeof refreshRegRole==="function"&&document.getElementById("rRole"))refreshRegRole();
}
async function writeUser(u){if(!cloudEnabled)throw new Error("Connessione assente");var x=Object.assign({},u);delete x.password;delete x.id;await cloudDb.collection("users").doc(u.id).set(x,{merge:true});}
async function deleteUserRemote(id){await cloudDb.collection("users").doc(id).delete();}
async function writeSector(s){var x=Object.assign({},s);delete x.id;await cloudDb.collection("sectors").doc(s.id).set(x);}
async function writeArea(a){var x=Object.assign({},a);delete x.id;await cloudDb.collection("areas").doc(a.id).set(x);}
async function writeCausale(c){var x=Object.assign({},c);delete x.id;await cloudDb.collection("causali").doc(c.id).set(x);}
function eventDocId(date,userId){return date+"_"+userId;}
function smartWeekId(date,userId){return userId+"_"+weekDates(date)[0];}
function eventRef(date,userId){return cloudDb.collection("events").doc(eventDocId(date,userId));}
function writeError(code,message){var e=new Error(message);e.code=code;return e;}
function actorUid(){if(!firebaseAuth||!firebaseAuth.currentUser)throw new Error("Accesso non disponibile");return firebaseAuth.currentUser.uid;}
async function writeEvent(date,userId,type,reason){
  var u=db.users.find(function(x){return x.id===userId;});
  if(!u)throw new Error("Utente non disponibile");
  var actor=actorUid(),ref=eventRef(date,userId),historyRef=cloudDb.collection("exSw").doc();
  var week=weekDates(date),weekRef=cloudDb.collection("smartWeeks").doc(smartWeekId(date,userId));
  await cloudDb.runTransaction(async function(tx){
    var old=await tx.get(ref),prev=old.exists?old.data():null,wasSmart=!!prev&&prev.type==="smart";
    if((prev?prev.type:"present")===type)return;
    var ts=firebase.firestore.FieldValue.serverTimestamp(),days=null;
    if(type==="smart"||wasSmart){
      // Il documento della settimana viene letto e riscritto a ogni modifica SW:
      // due inserimenti simultanei non possono quindi superare insieme il limite.
      await tx.get(weekRef);
      days=[];
      for(var d of week){if(d===date)continue;var other=await tx.get(eventRef(d,userId));if(other.exists&&other.data().type==="smart")days.push(d);}
      if(type==="smart"){
        var fresh=await tx.get(cloudDb.collection("users").doc(userId)),limit=smartWeeklyLimit(fresh.exists?fresh.data():u);
        if(days.length>=limit)throw writeError("sw-limit",plainName(u)+" ha già raggiunto il limite di "+limit+" giorn"+(limit===1?"o":"i")+" di smart working questa settimana.");
        days.push(date);
      }
    }
    var fields={date:date,userId:userId,type:type,sectorId:u.sectorId,areaId:u.areaId,updatedBy:actor,updatedAt:ts};
    if(type==="smart"){fields.createdAt=ts;fields.week=week[0];}
    if(wasSmart){
      if(typeof reason!=="string"||reason.trim().length<5||reason.trim().length>1000)throw writeError("reason","Il motivo è obbligatorio, da 5 a 1000 caratteri.");
      var a=db.users.find(function(x){return x.id===actor;})||accessProfile;
      fields.removalId=historyRef.id;fields.week=week[0];
      var pub={date:date,userId:userId,sectorId:prev.sectorId,areaId:prev.areaId,name:plainName(u),at:ts};
      tx.set(historyRef,Object.assign({},pub,{actorUid:actor,actorName:a?plainName(a):actor,reason:reason.trim(),eventId:ref.id}));
      tx.set(cloudDb.collection("exSwPublic").doc(historyRef.id),pub);
    }
    if(days)tx.set(weekRef,{userId:userId,week:week[0],days:days.sort(),lastDate:date,updatedBy:actor,updatedAt:ts});
    tx.set(ref,fields);
  });
}
async function deleteEvent(date,userId,reason){
  // Conserva un documento "present" per collegare atomicamente lo storico SW.
  await writeEvent(date,userId,"present",reason);
}
/* Piano ferie: o si salvano tutti i giorni o nessuno. */
async function writeEventRange(userId,dates,type){
  var u=db.users.find(function(x){return x.id===userId;});
  if(!u)throw new Error("Utente non disponibile");
  var actor=actorUid();
  async function save(part,all,value){
    await cloudDb.runTransaction(async function(tx){
      var old=await Promise.all(all.map(function(d){return tx.get(eventRef(d,userId));})),busy=[];
      if(value!=="present")old.forEach(function(s,i){if(s.exists&&s.data().type!=="present")busy.push({date:all[i],type:normalizeEventCode(s.data().type)});});
      if(busy.length){var e=writeError("occupied","Giorni già occupati");e.busy=busy;throw e;}
      var ts=firebase.firestore.FieldValue.serverTimestamp();
      part.forEach(function(d){tx.set(eventRef(d,userId),{date:d,userId:userId,type:value,sectorId:u.sectorId,areaId:u.areaId,updatedBy:actor,updatedAt:ts});});
    });
  }
  try{await save(dates,dates,type);}
  catch(e){
    // Le regole Firestore hanno un tetto di controlli per operazione: se il periodo
    // è troppo lungo si salva a blocchi e, in caso di errore, si annulla tutto.
    if(e.code!=="permission-denied"||dates.length<=5)throw e;
    var done=[];
    try{for(var i=0;i<dates.length;i+=5){var part=dates.slice(i,i+5);await save(part,i?part:dates,type);done.push(part);}}
    catch(err){for(var p of done)await save(p,p,"present");throw err;}
  }
}
async function deleteAllUserEvents(userId){
  var docs=await cloudDb.collection("events").where("userId","==",userId).get();
  for(var d of docs.docs){if(d.data().type==="smart")await deleteEvent(d.data().date,userId,"Eliminazione profilo da parte del Super Admin");await d.ref.delete();}
  var locks=await cloudDb.collection("smartWeeks").where("userId","==",userId).get();
  for(var l of locks.docs){await l.ref.delete();}
}
/* Rende visibili ai colleghi (solo nome e ora) le rimozioni registrate con la v213. */
async function publishOldExSw(){
  var full=docsOf(await cloudDb.collection("exSw").get()),done=new Set(docsOf(await cloudDb.collection("exSwPublic").get()).map(function(e){return e.id;})),n=0;
  for(var e of full){if(done.has(e.id))continue;await cloudDb.collection("exSwPublic").doc(e.id).set({date:e.date,userId:e.userId,sectorId:e.sectorId,areaId:e.areaId,name:e.name,at:e.at});n++;}
  return n;
}
async function readFullBackup(){
  var names=["sectors","areas","causali","users","events","exSw","exSwPublic","smartWeeks","requests","audit","meta"],out={};
  for(var n of names)out[n]=docsOf(await cloudDb.collection(n).get());
  return out;
}
function queueAuditWrite(e){if(firebaseAuth&&firebaseAuth.currentUser){e.byUid=firebaseAuth.currentUser.uid;cloudDb.collection("audit").doc(e.id).set(e).catch(console.error);}}
async function writeRequest(r){var x=Object.assign({},r);delete x.id;await cloudDb.collection("requests").doc(r.id).set(x);}
var metaWriteTimer=null;
function queueMetaWrite(){if(!currentUser||currentUser.role!=="admin")return;clearTimeout(metaWriteTimer);metaWriteTimer=setTimeout(function(){cloudDb.collection("meta").doc("config").set({lastRead:db.lastRead,schema:DATA_SCHEMA_VERSION},{merge:true}).catch(console.error);},500);}
/* La copia locale serve ad avviare l'app più in fretta: non contiene i motivi
   delle rimozioni SW ed è legata a chi ha fatto l'accesso. */
function persistLocal(){try{var safe=Object.assign({},db,{owner:accessProfile.id,exSwFull:{},requests:[],audit:[],users:(db.users||[]).map(function(u){var x=Object.assign({},u);delete x.password;return x;})});localStorage.setItem(STORE,JSON.stringify(safe));}catch(e){}}
function loadLocalCache(){try{var x=JSON.parse(localStorage.getItem(STORE)||"null");if(x){delete x.exSw;x.exSwFull={};x.exSwPub=x.exSwPub||{};x.causali=x.causali||[];db=Object.assign(db,x);db.users=(db.users||[]).map(function(u){delete u.password;return u;});}}catch(e){}rebuildStatus();}
function clearLocalCache(){try{localStorage.removeItem(STORE);}catch(e){}}

