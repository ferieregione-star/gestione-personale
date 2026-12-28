
/* Gestione Personale v219 - Firebase Authentication + OneSignal */

let firebaseAuth = null;
let authReady = false;
let registrationInProgress = false;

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

    attachPrivateListeners();

    await waitForCloudProfile(authUser.uid);

    if (!firebaseAuth.currentUser || firebaseAuth.currentUser.uid !== authUser.uid) return;

    var profile = profileMissing ? null : db.users.find(function (u) {
      return u.id === authUser.uid;
    });

    // Profilo inesistente.
    if (!profile) {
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

    // Associa OneSignal all'ID Firebase dell'utente.
    if (window.gpPushLogin) {
      window.gpPushLogin(authUser.uid).catch(function (error) {
        console.warn("Collegamento OneSignal:", error);
      });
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
