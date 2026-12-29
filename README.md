# Missione Paghetta 🪙

PWA mobile-first per gestire faccende, compiti e paghetta dei bambini (6–12 anni) con la gamification.
Genitore su Supabase Auth, bambino senza email con codice famiglia + PIN a 4 cifre.

## 1. Crea il database (5 minuti)

1. Crea un progetto su [supabase.com](https://supabase.com).
2. Apri **SQL Editor → New query**, incolla tutto `supabase/schema.sql` e premi **RUN**.
3. Vai in **Project Settings → API** e copia **Project URL** e **anon public key**.
4. Apri l'app: se non è configurata ti porta su `setup.html`, incolla i due valori e salva
   (in alternativa scrivili dentro `config.js`).

## 1b. Se usi un progetto Supabase già esistente

Il piano gratuito consente 2 progetti attivi. Per non toccare gli altri, Missione Paghetta
può vivere in uno **schema dedicato** chiamato `paghetta` dentro un progetto esistente:

1. Incolla `supabase/schema-paghetta.sql` nell'SQL Editor e premi RUN (crea schema, tabelle,
   policy, funzioni e permessi).
2. Il client è già configurato con `db: { schema: 'paghetta' }` in `shared.js`.
3. Lo schema deve risultare esposto nelle API: Settings → API → Exposed schemas deve contenere
   `paghetta` oltre a `public`.

## 2. Come si usa

- **Area Genitore**: registrati con email e password. Alla prima registrazione viene creata la
  famiglia con 3 missioni e 2 premi di esempio.
- **Area Giocatore**: il bambino apre `child.html`, inserisce il **codice famiglia** (lo trovi in
  Famiglia → Codice famiglia) e il suo **PIN**. La sessione resta salvata sul suo dispositivo.
- Dal pannello Famiglia puoi copiare il link rapido: `child.html?family=CODICE`.

## 3. Struttura

| File | Cosa fa |
| --- | --- |
| `index.html` | landing con la scelta Genitore / Bambino |
| `parent.html` + `parent.js` | pannello genitore: approvazioni, missioni, premi, famiglia |
| `child.html` + `child.js` | area bambino: missioni, negozio premi, monete |
| `shared.js` | client Supabase e utilità comuni |
| `setup.html` | inserimento URL e chiave anon |
| `supabase/schema.sql` | tabelle, RLS e funzioni RPC |
| `sw.js` + `manifest.json` | PWA installabile |

## 4. Sicurezza

- RLS attiva su tutte le tabelle: ogni genitore vede solo la propria famiglia.
- Il bambino non ha un account Auth: entra con una funzione `SECURITY DEFINER` che verifica il PIN
  lato server e restituisce un token di sessione. I PIN non escono mai dal database.
- Tutte le azioni del bambino (segnare una missione, riscattare un premio) passano da RPC che
  validano il token e ricalcolano il saldo sul server: il client non può inventare monete.
- `child_sessions` non ha policy: nessun accesso diretto, solo tramite RPC.

## 5. Regole delle monete

- Il bambino segna una missione → stato `pending_approval`, nessuna moneta ancora.
- Il genitore approva → stato `completed` e monete accreditare (RPC atomica).
- Il genitore rifiuta → torna `todo`.
- Il riscatto scala le monete e crea un record in `redemptions` da consegnare nella vita reale.
