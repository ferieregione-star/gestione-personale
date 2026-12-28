# Gestione Personale v219: aggiornamento dalla v218

Cambia una cosa sola: le ferie passano da sole all'anno nuovo e ognuno può correggere i propri giorni di partenza. La grafica resta quella attuale. Gli indici di Firebase non cambiano.

## 1. Copia di sicurezza
1. GitHub: nel menu dei rami (dove c'è scritto "main") scrivi `backup-v218`, premi "Create branch backup-v218", poi torna su "main".
2. App, da Super Admin: Storico, "Scarica backup JSON".

## 2. Firebase: regole (prima dei file)
Firestore Database, Rules: cancella il testo, incolla tutto `firestore.rules`, premi "Publish". Queste regole vanno bene anche per la v218, quindi nel frattempo l'app continua a funzionare. Se compare un errore, fermati e segnalalo.

## 3. GitHub: file
1. Estrai lo ZIP e apri la cartella `Gestione_Personale_v219`.
2. Sul ramo "main": "Add file", "Upload files", trascina tutto il **contenuto** della cartella, "Commit changes".

## 4. Controlla
1. Profilo, in fondo: "Versione 219". Se no, aspetta qualche minuto, chiudi e riapri. Ai colleghi si aggiorna da sola.
2. Con un dipendente: Riepilogo, "Correggi i giorni di partenza", Salva.

## Come funziona il passaggio d'anno
- Ogni 1° gennaio: C01 = 28, F14 = 4, C02 = ferie rimaste dell'anno prima (C01 non usate più eventuali C02 non ancora usate).
- Le F14 non usate non passano all'anno nuovo.
- Il conto si aggiorna anche se a gennaio si corregge un'assenza di dicembre.
- "Giorni di partenza" sono quelli al 1° gennaio, senza togliere quelli già usati: i giorni usati li sottrae l'app.
- Se una persona corregge i suoi giorni, da quel momento per quell'anno valgono i numeri scritti da lei. La modifica compare nello Storico. L'anno dopo il passaggio riparte da lì.
- Ognuno cambia solo i propri giorni, solo per l'anno in corso. Il Super Admin può cambiare quelli di tutti dalla scheda in Dipendenti.
- I saldi già presenti in archivio sono considerati la partenza del 2026.

## Tornare alla v218
GitHub: ricarica nel ramo "main" i file del ramo `backup-v218`. Le regole possono restare. La v218 però non conosce il passaggio d'anno.

## Dati e permessi
- La configurazione Firebase in `index.html` è quella di prima.
- I colleghi di settore possono leggere il documento utente degli altri (email e giorni di partenza compresi), anche se l'app non li mostra.
- Se una persona cambia settore, le assenze già registrate restano nel settore precedente.
