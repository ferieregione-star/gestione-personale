# Gestione Personale v220: aggiornamento dalla v219

L'app si apre subito: chi è già entrato su quel telefono non vede più la pagina di accesso. Regole e indici di Firebase non cambiano.

## Pubblicazione
1. GitHub: crea il ramo `backup-v219` da "main".
2. Sul ramo "main": "Add file", "Upload files", trascina tutto il **contenuto** della cartella `Gestione_Personale_v220`, "Commit changes".
3. In Profilo, in fondo: "Versione 220". La prima apertura serve ad aggiornare, da quella dopo è veloce.

## Come funziona l'avvio
- Si vede subito la copia dei dati salvata sul telefono; una linea rosa in alto indica che si sta aggiornando.
- Finché Firebase non conferma l'accesso si può guardare; un salvataggio aspetta la conferma e poi parte.
- Accesso scaduto, utenza sospesa o permessi cambiati: la copia viene cancellata e si riparte dal login.
- Con "Esci" la copia sul telefono viene cancellata.
- I file dell'app si scaricano una volta per versione. Le versioni nuove arrivano da sole.

## Come funziona il passaggio d'anno
- Ogni 1° gennaio: C01 = 28, F14 = 4, C02 = ferie rimaste dell'anno prima (C01 non usate più eventuali C02 non ancora usate).
- Le F14 non usate non passano all'anno nuovo.
- Il conto si aggiorna anche se a gennaio si corregge un'assenza di dicembre.
- "Giorni di partenza" sono quelli al 1° gennaio, senza togliere quelli già usati: i giorni usati li sottrae l'app.
- Se una persona corregge i suoi giorni, da quel momento per quell'anno valgono i numeri scritti da lei. La modifica compare nello Storico. L'anno dopo il passaggio riparte da lì.
- Ognuno cambia solo i propri giorni, solo per l'anno in corso. Il Super Admin può cambiare quelli di tutti dalla scheda in Dipendenti.
- I saldi già presenti in archivio sono considerati la partenza del 2026.

## Tornare alla v219
GitHub: ricarica nel ramo "main" i file del ramo `backup-v219`.

## Dati e permessi
- La configurazione Firebase in `index.html` è quella di prima.
- I colleghi di settore possono leggere il documento utente degli altri (email e giorni di partenza compresi), anche se l'app non li mostra.
- Se una persona cambia settore, le assenze già registrate restano nel settore precedente.
