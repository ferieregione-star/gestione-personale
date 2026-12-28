
/* Gestione Personale v220 - Firebase Authentication + OneSignal */

let firebaseAuth = null;
let authReady = false;
let registrationInProgress = false;
/* Avvio dalla copia locale: contiene i permessi con cui è stata mostrata, null quando l'accesso è confermato. */
let warmScope = null;
let onReady = null;

function wasSignedIn() { try { return localStorage.getItem("gp_signed_in") === "1"; } catch (e) { return false; } }
function markSignedIn(on) { try { if (on) localStorage.setItem("gp_signed_in", "1"); else localStorage.removeItem("gp_signed_in"); } catch (e) {} }
/* La copia mostrata non vale più: si cancella e si riparte. */
function dropWarmCopy() { clearLocalCache(); window.location.reload(); }

function initFirebaseAuth() {
  if (!window.firebase || !window.GESTIONE_FIREBASE_CONFIG) {
    throw new Error("Firebase non configurato");
  }

  if (!firebase.apps.length) {
    firebase.initializeApp(window.GESTIONE_FIREBASE_CONFIG);
  }

  firebaseAuth = firebase.auth();
  firebaseAuth.useDeviceLanguage();

  firebaseAuth.onAuthStateChanged(async function (authUser) {
    authReady = true;

    // Utente disconnesso: scollega anche OneSignal.
    if (!authUser) {
      markSignedIn(false);
      // Accesso scaduto o tolto: via la copia locale, si torna al login.
      if (warmScope) { dropWarmCopy(); return; }

      if (window.gpPushLogout) {
        window.gpPushLogout().catch(function (error) {
          console.warn("Disconnessione OneSignal:", error);
        });
      }

      currentUser = null;
      adminUser = null;
      privateListenersAttached = false;
      accessProfile = null;
      cloudReady = false;
      profileMissing = false;
      unsubscribers.forEach(function (stop) { stop(); });
      unsubscribers = [];
      loadedEventMonths.clear();readyEventMonths.clear();Object.keys(pastYears).forEach(function(y){delete pastYears[y];});

      // Il modulo già aperto non si ridisegna: si perderebbero testo e messaggi.
      if (page !== "register" && page !== "forgot" && !document.getElementById("lEmail")) {
        renderLogin();
      }

      return;
    }

    if (registrationInProgress) return;
    if (warmScope && authUser.uid !== db.owner) { dropWarmCopy(); return; }

    attachPrivateListeners();

    await waitForCloudProfile(authUser.uid);

    if (!firebaseAuth.currentUser || firebaseAuth.currentUser.uid !== authUser.uid) return;

    var profile = profileMissing ? null : db.users.find(function (u) {
      return u.id === authUser.uid;
    });

    // Profilo tolto, sospeso o con permessi diversi da quelli della copia mostrata.
    if (warmScope && (!profile || !profile.approved || scopeKey(profile) !== warmScope)) {
      if (!profile || !profile.approved) markSignedIn(false);
      dropWarmCopy();
      return;
    }

    // Profilo inesistente.
    if (!profile) {
      markSignedIn(false);
      if (window.gpPushLogout) {
        await window.gpPushLogout().catch(function (error) {
          console.warn("Disconnessione OneSignal:", error);
        });
      }

      await firebaseAuth.signOut();

      renderLogin(
        "Profilo non disponibile. Contatta l’amministratore."
      );

      return;
    }

    // Profilo non approvato: non collegare OneSignal.
    if (!profile.approved) {
      markSignedIn(false);
      if (window.gpPushLogout) {
        await window.gpPushLogout().catch(function (error) {
          console.warn("Disconnessione OneSignal:", error);
        });
      }

      currentUser = null;

      renderLogin(
        "Utenza in attesa di approvazione."
      );

      return;
    }

    // Accesso autorizzato.
    currentUser = profile;
    markSignedIn(true);

    // Associa OneSignal all'ID Firebase dell'utente.
    if (window.gpPushLogin) {
      window.gpPushLogin(authUser.uid).catch(function (error) {
        console.warn("Collegamento OneSignal:", error);
      });
    }

    // L'app è già a schermo: si resta dove la persona è arrivata e si caricano i dati nuovi.
    if (warmScope) {
      warmScope = null;
      document.documentElement.classList.remove("syncing");
      if (page === "plan") loadEventsForPlanPeriod();
      if (page === "reports" || (sheet && sheet.type === "plan")) loadEventsForReportYear();
      if (isUserEditingForm()) afterRemoteChange(); else render();
      var next = onReady;
      onReady = null;
      if (next) next();
      return;
    }

    if (profile.role === "admin") {
      await seedConfigurationIfNeeded();
    }

    selectInitialContext(profile);

    page = "calendar";
    render();
  });
}

async function seedConfigurationIfNeeded() {
  var ss = await cloudDb
    .collection("sectors")
    .limit(1)
    .get();

  if (ss.empty) {
    for (var i = 0; i < INITIAL_SECTORS.length; i++) {
      await writeSector(INITIAL_SECTORS[i]);
    }
  }

  var aa = await cloudDb
    .collection("areas")
    .limit(1)
    .get();

  if (aa.empty) {
    for (var j = 0; j < INITIAL_AREAS.length; j++) {
      await writeArea(INITIAL_AREAS[j]);
    }
  }
}

/* Aspetta il profilo aggiornato dal server; se la rete non risponde
   usa la copia locale della stessa persona. */
function waitForCloudProfile() {
  return new Promise(function (resolve) {
    var elapsed = 0;

    var timer = setInterval(function () {
      elapsed += 100;

      if (cloudReady || profileMissing || elapsed >= 8000) {
        clearInterval(timer);
        resolve();
      }
    }, 100);
  });
}

function selectInitialContext(u) {
  if (u.role === "viewer") {
    selectedSectorId =
      (u.visibleSectorIds || [])[0] || u.sectorId;

  } else if (u.role === "sector_manager") {
    var secs = Array.from(
      new Set(
        (u.editableAreaIds || [])
          .map(function (aid) {
            var a = db.areas.find(function (x) {
              return x.id === aid;
            });

            return a && a.hidden !== true && a.sectorId;
          })
          .filter(Boolean)
      )
    );

    selectedSectorId = secs[0] || u.sectorId;

  } else {
    selectedSectorId =
      u.role === "admin" ? firstSectorId() : u.sectorId;
  }

  selectedAreaFilter = "all";
}

function firstSectorId() {
  return sectorById("prevenzione") ? "prevenzione" : (db.sectors[0] || {}).id;
}

function authErrorMessage(error) {
  var code = error && error.code;

  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return "Email o password non valide.";
  }

  if (code === "auth/email-already-in-use") {
    return "Email già registrata.";
  }

  if (code === "auth/invalid-email") {
    return "Indirizzo email non valido.";
  }

  if (code === "auth/weak-password") {
    return "La password deve avere almeno 6 caratteri.";
  }

  if (code === "auth/too-many-requests") {
    return "Troppi tentativi. Riprova più tardi.";
  }

  if (code === "auth/network-request-failed") {
    return "Connessione assente. Riprova.";
  }

  return "Operazione non riuscita. Riprova.";
}
