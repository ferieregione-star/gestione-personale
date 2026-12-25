# Gestione Personale v218: pubblicazione passo passo

Fallo dal computer, quando nessuno sta inserendo dati. I passi 3 e 4 vanno fatti di seguito.

## 1. Metti al sicuro la versione attuale
1. **File:** apri il repository su GitHub, pulsante verde "Code", "Download ZIP". Conserva lo ZIP e chiamalo `Gestione_Personale_v213_BACKUP`.
2. **Copia su GitHub:** nello stesso repository apri il menu dei rami (di solito c'è scritto "main"), scrivi `backup-v213` e premi "Create branch backup-v213". Poi torna su "main".
3. **Dati:** nell'app attuale, da Super Admin, scarica il backup JSON. Contiene solo i mesi già aperti nell'app; quello della v218 contiene tutto.
4. **Regole:** Firebase, Firestore Database, Rules: copia tutto il testo in un file e salvalo come `regole-v213.txt`.

## 2. Firebase: due indici
Firestore Database, Indexes, Composite, "Create index". Ambito: Collection.

| Raccolta | Primo campo | Secondo campo |
|---|---|---|
| exSwPublic | sectorId, Ascending | date, Ascending |
| exSw | userId, Ascending | date, Ascending |

Attendi che siano "Enabled". Non eliminare gli altri indici. L'elenco completo è in `firestore.indexes.json`: se ne manca uno, crealo.

## 3. GitHub: carica la nuova versione
1. Estrai lo ZIP e apri la cartella `Gestione_Personale_v218`.
2. Nel repository, sul ramo "main": "Add file", "Upload files".
3. Trascina tutto il **contenuto** della cartella, non la cartella stessa. Devono esserci anche `fonts`, `icons` e `onesignal`.
4. "Commit changes".
5. Elimina `migrate-v62-to-v63.html` (apri il file, menu con i tre puntini, "Delete file"). Se ci sono ancora, elimina anche `.github/workflows/notifiche-push.yml`, `scripts/send_push.py` e `onesignal-push.js`.

## 4. Firebase: regole (subito dopo)
Firestore Database, Rules: cancella il testo, incolla tutto `firestore.rules`, premi "Publish". Se compare un errore, le regole attive restano quelle di prima: fermati e segnalalo.

## 5. Controlla
1. Apri l'app: in Profilo, in fondo, deve esserci "Versione 218". Se no, aspetta qualche minuto, chiudi e riapri.
2. Da Super Admin, Settori e aree: nel Settore 4 deve essere attiva solo Prevenzione. L'interruttore Avatar è spento.
3. Storico: premi "Aggiorna le rimozioni precedenti", poi "Scarica backup JSON".
4. Dipendenti: se due persone hanno lo stesso nome, apri la scheda e scrivi il "Nome nelle caselle".
5. Con un collega dipendente: inserisci uno SW, provane un secondo nella stessa settimana (deve essere rifiutato), togli il primo con un motivo.
6. Con il dirigente: deve vedere tutto il settore senza pulsanti di modifica.

I colleghi non devono fare nulla: l'app si aggiorna da sola.

## Se qualcosa non va: tornare alla v213
1. GitHub: carica nel ramo "main" i file dello ZIP di backup, come al passo 3.
2. Firebase, Rules: incolla `regole-v213.txt` e premi "Publish".

I dati restano. La v218 aggiunge le raccolte `causali` ed `exSwPublic` e non cancella nulla. Le causali nuove (per esempio C07) non sono riconosciute dalla v213.

## Dati e permessi
- La configurazione Firebase in `index.html` è quella di prima.
- Nomi di settori e aree sono leggibili anche senza accesso, perché servono nel modulo di registrazione.
- I colleghi di settore possono leggere il documento utente degli altri (email e saldi compresi), anche se l'app non li mostra. Per nasconderli servirebbe spostare i saldi in una raccolta separata.
- Se una persona cambia settore, le assenze già registrate restano nel settore precedente.
- Un'area spenta sparisce dall'app; i dati restano in Firestore.
- Il limite SW è controllato anche dalle regole. Gli SW inseriti prima della v218 sono conteggiati dall'app.
- Gli avatar sono spenti. Si permettono per settore in Settori e aree; poi ognuno decide per sé dal Profilo, e le regole consentono di cambiare solo il proprio.
