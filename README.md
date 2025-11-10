# Gestione Impianti Termici

Questo progetto contiene una versione base dell'app "Gestione Impianti Termici" (italiano).
Include:
- backend Node.js (Express) che usa PostgreSQL se `DATABASE_URL` è impostata, altrimenti SQLite.
- frontend React (Vite) in italiano.

## Struttura
- backend/ : server Node.js
- frontend/ : app React (Vite)
- render.yaml : configurazione per deploy su Render.com (aggiorna il campo `repo` con il tuo repo GitHub)

## Cosa fare per pubblicare (breve)
1. Crea un repository su GitHub e carica tutto il contenuto di questa cartella.
2. Vai su https://render.com e crea due servizi (o importa dal file render.yaml).
3. Se vuoi usare PostgreSQL su Render, crea un Add-on PostgreSQL e imposta `DATABASE_URL` per il servizio backend.
4. Dopo il deploy, apri il link del frontend: sarà il tuo pannello.

-- Fine --
