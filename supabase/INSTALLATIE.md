# LOL CUP — scores, pushmeldingen en toeschouwers installeren

De site (GitHub Pages) is al aangepast: nieuwe sectie **Mijn LOL CUP**,
scoreblok + inschrijven/reacties per wedstrijd in de kalender, en een
service worker die pushmeldingen toont. Zolang de stappen hieronder
niet gebeurd zijn, blijft de site gewoon werken en toont ze dat de
nieuwe onderdelen "nog niet geactiveerd" zijn.

## 1. Database (5 minuten)

1. Open het Supabase-project van LOL CUP → **SQL Editor**.
2. Plak de volledige inhoud van
   `migrations/20261222_score_push_toeschouwers.sql` en klik **Run**.
3. Dit voegt toe: scorevelden op `matches`, `players.user_id`,
   tabellen `profiles`, `push_subscriptions`, `match_attendees`,
   `match_comments`, `notification_events`, de RPC's
   `submit_lol_cup_score` / `confirm_lol_cup_score` /
   `dispute_lol_cup_score` / `admin_lol_cup_set_score`, en een
   trigger die meldingen klaarzet bij plannen, verplaatsen en
   scorewijzigingen.

## 2. Inloggen met e-maillink aanzetten

1. Supabase → **Authentication → URL Configuration**:
   - Site URL: `https://liven81.github.io/lol-a-boules/`
   - Redirect URLs: voeg `https://liven81.github.io/lol-a-boules/` toe.
2. **Authentication → Providers → Email** staat normaal al aan
   (magic link werkt zonder extra instellingen).

## 3. Pushmeldingen (VAPID-sleutels + Edge Function)

1. Genereer een sleutelpaar op je computer:
   `npx web-push generate-vapid-keys`
2. Supabase → **Edge Functions → Secrets**, voeg toe:
   - `VAPID_PUBLIC_KEY` = publieke sleutel
   - `VAPID_PRIVATE_KEY` = private sleutel (nooit in code of chat zetten)
   - `VAPID_SUBJECT` = `mailto:jouw@email.be`
3. Zet de **publieke** sleutel in `app.js` bovenaan het blok
   "Mijn LOL CUP": `const VAPID_PUBLIC_KEY = "...";`
   (die mag publiek zijn; vraag Muse om dit te committen).
4. Deploy de functie `send-push`:
   - via dashboard: **Edge Functions → Deploy a new function**,
     naam `send-push`, plak de inhoud van
     `functions/send-push/index.ts`;
   - of via CLI: `supabase functions deploy send-push`.

De site roept de functie zelf aan na het plannen van een wedstrijd
en na het ingeven/bevestigen/betwisten van een score. Wil je dat
meldingen ook vertrekken als niemand de site gebruikt (bv. score
rechtstreeks in de database aangepast), zet dan optioneel een
**Database Webhook** op INSERT in `notification_events` naar de
functie-URL, met als Authorization-header de service-role key.

## 4. Kapiteins aan hun ploeg koppelen

1. Elke kapitein logt één keer in via **Mijn LOL CUP** op de site
   (e-maillink) en zet meldingen aan op zijn telefoon.
2. Koppel daarna in de SQL Editor zijn account aan zijn spelersrij:

```sql
-- Zoek eerst de spelersrijen van de kapiteins op:
select p.id, p.first_name, p.last_name, t.name as team
from public.players p join public.teams t on t.id = p.team_id
where p.is_captain = true;

-- Koppel per kapitein (e-mailadres aanpassen):
update public.players
set user_id = (select id from auth.users where email = 'kapitein@example.be')
where id = 'SPELER_ID_HIER';
```

## 5. Testen

1. Plan als beheerder een testwedstrijd → accounts met meldingen aan
   krijgen "Nieuwe wedstrijd gepland".
2. Schrijf je als toeschouwer in bij de wedstrijd en plaats een reactie.
3. Log in als kapitein van de thuisploeg, geef een score in (bv. 13–7)
   → alleen de kapitein van de uitploeg krijgt een push.
4. Bevestig als kapitein van de uitploeg → iedereen met meldingen aan
   krijgt "Definitieve score".
5. Test ook betwisten en opnieuw ingeven.

## Afspraken in dit prototype

- Thuisploeg = uitdagende ploeg (score ingeven), uitploeg bevestigt.
  Per wedstrijd kan dat omgedraaid worden met `challenger_team_id`.
- Geldige score: winnaar 13, verliezer 0–12.
- Lezen is publiek; inschrijven, commentaar, meldingen en scores
  vragen een account (e-maillink, geen wachtwoord).
- Namen van ingeschreven toeschouwers en reacties zijn publiek
  zichtbaar. Eigen reactie verwijderen kan; beheerders kunnen alles
  verwijderen (via `is_deleted`).
- Voorkeuren per toestel: nieuwe wedstrijden aan/uit, definitieve
  scores aan/uit. Kapiteinsmeldingen gaan altijd naar kapiteins die
  meldingen op hun toestel hebben aangezet.

## 6. A tot Z (toegevoegd 22 december 2026, later op de avond)

Dezelfde SQL-migratie bevat nu ook de volledige flow. Na stap 1
hierboven werkt dus ook:

- **Ploeg inschrijven** onder **Teams**: ploegnaam, straat,
  e-mail van de kapitein, 3 tot 6 deelnemers met één aangeduide
  kapitein (`register_lol_cup_team`). De ploeg krijgt status
  `pending`.
- **Goedkeuren** door de beheerder onder **Wedstrijdbeheer**:
  "Inschrijvingen wachten op goedkeuring" met goedkeuren/afkeuren
  (`admin_lol_cup_set_team_status`). Bij goedkeuring wordt de
  kapitein automatisch aan zijn login gekoppeld als er al een
  account met dat e-mailadres bestaat; anders koppel je na zijn
  eerste login zoals in stap 4.
- **Kapitein plant zelf** onder **Mijn LOL CUP** → "Wedstrijd
  plannen als kapitein" (`captain_plan_lol_cup_match`): tegenstander,
  datum, uur en locatie kiezen, vrij speelplein wordt automatisch
  toegewezen, toeschouwers krijgen de geplande-wedstrijd-push.
- **Klassement** wordt automatisch berekend uit definitieve
  (bevestigde) uitslagen: gewonnen, dan saldo, dan punten voor.

Test A tot Z na installatie: schrijf een testploeg in → keur ze goed
als beheerder → log in als kapitein → plan een wedstrijd tegen een
andere ploeg → geef de score in als uitdagende kapitein → bevestig
als uitgedaagde kapitein → controleer het klassement.

Zolang Supabase niet geïnstalleerd is, kan iedereen de volledige
flow al spelen in de **demo** onder Mijn LOL CUP (alles lokaal op
het toestel, met meldingenlog die toont wie welke push zou krijgen).
