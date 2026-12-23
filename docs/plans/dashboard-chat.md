# Hellbot chat u dashboardu — plan

**Status:** prva verzija je implementirana; opis je u [dashboard chat](../dashboard-chat.md). [Drugi deo](#drugi-deo-konfiguracija) nije započet.

## Cilj

Vlasnik iz dashboarda priča sa Hellbotom u sidebaru desno. Bot ima iste alate za server i memoriju kao u [privatnim porukama vlasnika](../owner-direct-messages.md).

**Prva verzija ima:**

- više chatova: novi, lista, brisanje
- skorašnje poruke u svakom zahtevu i alat za čitanje starijih
- plan i završene korake uživo, i Stop

**Prva verzija nema:** slike, ispisivanje reč po reč, Markdown, sažimanje konteksta, čitanje logova, više odgovora istovremeno i login. Čitanje i izmena konfiguracije dolaze u [drugom delu](#drugi-deo-konfiguracija).

## Osnovne odluke

1. **AI radi samo u procesu bota.** Tamo su Discord veza i agent sloj. Dashboard čuva poruke i prikazuje ih.
2. **SQLite je izvor istine.** Promena se prvo upiše, pa se tek onda javi.
3. **Browser dobija promene kroz SSE.** Nema periodične provere, ni u browseru ni u dashboardu.
4. **SSE šalje stanje, ne istoriju događaja.** Posle svakog povezivanja prvo stiže celo trenutno stanje, pa nije potrebno brojati i ponavljati propuštene događaje.
5. **Radi najviše jedan odgovor** za ceo dashboard chat.

## Tok jedne poruke

```mermaid
sequenceDiagram
    participant W as Browser
    participant D as Dashboard API
    participant S as SQLite
    participant B as Bot
    W->>D: otvori SSE
    D-->>W: celo stanje chata
    W->>D: pošalji poruku
    D->>B: da li si spreman?
    D->>S: poruka + odgovor "queued"
    D->>B: chat_run (veza ostaje otvorena)
    B->>S: queued → running
    B-->>D: accepted
    D-->>W: 202
    loop svaka promena
        B->>S: plan ili završen alat
        B-->>D: changed
        D->>S: pročitaj stanje
        D-->>W: SSE
    end
    B->>S: odgovor i konačan status
    B-->>D: changed, kraj veze
    D-->>W: SSE, gotov odgovor
```

## Baza — migracija 011

- `chats`: `id`, `profile_id`, `title`, `created_at`, `updated_at`
- `chat_messages`: `id`, `chat_id`, `role` (`owner` / `bot`), `content`, `status`, `error`, `created_at`, `completed_at`; indeks na `(chat_id, id)`

Pravila:

- ID je Discord snowflake (`SnowflakeUtil.generate()`), jer ga memorija traži. Čuva se kao `TEXT`; kao broj gubi poslednje cifre. Poruka i odgovor dobijaju isti vremenski žig i uzastopne brojeve, da odgovor nikad ne stane ispred pitanja.
- ID odgovora je ujedno i ID zadatka u `agent_tasks` i `ai_api_calls`. Posebna kolona nije potrebna.
- Status odgovora: `queued`, `running`, `completed`, `stopped`, `failed`, `interrupted`.
- Status i ceo odgovor su ovde, a ne u `agent_tasks`: tamo običan razgovor nema zapis, tekst se seče na 4.000 znakova i briše posle 30 dana.
- Provera da ništa ne radi i upis poruke i odgovora idu u jednu `.immediate()` transakciju.
- Naslov je početak prve poruke. Chat nastaje tek kad se ona pošalje, pa nema praznih chatova.

## Bot

Novi fajlovi: `src/services/dashboardChat/store.js` (baza, koriste ga oba procesa) i `src/services/dashboardChat/index.js` (pokretanje i Stop).

### Pokretanje

- Tražilac je `config.owner.id`, server je `getTargetGuildId()`. Model ne bira server.
- Bot odbija posao ako nije povezan sa Discordom ili već radi drugi odgovor.
- Preuzima ga sa `UPDATE … WHERE status = 'queued'`, pa ga samo jedna strana može preuzeti ili otkazati.
- Konačan status upisuje samo ako je još `running`. Posao zaboravlja tek posle tog upisa.
- Na startu, pre otvaranja IPC-a, sve `queued` i `running` odgovore označi kao `interrupted`.

### Stop

- `dashboardChat` pravi `AbortController` čim preuzme posao, pa Stop važi i pre prvog AI poziva.
- Alat koji već radi završi se do kraja. Zato dugme prelazi u „Stopping…“, a „Stopped“ se prikazuje tek kad je tačno.
- API upisuje `interrupted` samo ako je bot sigurno ugašen ili kaže da ne zna za posao. Ako bot samo kasni, poruka je „Bot did not respond, try again“.

### Izmene u postojećem kodu

| Fajl | Izmena |
| --- | --- |
| `src/services/AIservice.js` | Prima `runId`, `signal` i `onFinish({ reply, error })`. Prvi AI poziv ide kroz `agent.complete`. |
| `src/services/agent/index.js` | Koristi prosleđeni `signal` i tada uvek radi, i bez alata za server. `load_tools` postoji samo ako ima šta da učita. Bez Discord prikaza napretka. Bez plana Stop odgovara samo „Stopped.“ |
| `src/services/agent/taskLog.js` | `onChange` posle svakog uspešnog upisa. To je jedini signal za plan i alate. |
| `src/services/agent/taskStore.js` | Mali upit za napredak: koraci, imena alata i ishodi. |
| `src/services/ai-tools/index.js` | Prima zamenu za `get_chat_context`. |
| `src/services/ai-tools/guild/settings.js` | Jasna greška kad se ikona traži iz Discord poruke. |
| `src/services/ownerDirectMessages.js` | Izdvaja učitavanje servera; nedostupan server je isto što i nijedan. |
| `src/utils/aiPrompts.js` | `dashboardChatPrompt`. |
| `src/services/config/runtime.js` | Izlaže chat store. |
| `src/main.js` | Čišćenje na startu i prekid aktivnog posla pri gašenju. |

`onFinish` je potreban jer `usePrompt` posle nekih grešaka vraća običan tekst. Bez njega bi neuspeo odgovor bio sačuvan kao `completed`.

### Kontekst i prompt

- Poslednjih 20 poruka, ukupno do 20.000 znakova, od najnovije unazad. Jedna poruka ima najviše 8.000 znakova.
- `get_chat_context` čita starije poruke istog chata, ili jednu celu poruku po ID-ju, uz ograničenu dužinu rezultata.
- Istorija nosi i status odgovora, da model zna šta je prekinuto.
- Prompt se pravi od `characterPrompt` i novih uputstava, ne od onih za Discord odgovore. Traži običan tekst i imena kanala, rola i članova umesto `<#id>`.
- Bot menja server samo kad vlasnik to jasno traži. Tada sve radi odmah, i brisanje kanala i rola, bez potvrde. `confirmDeletion` se ne prosleđuje, a prompt ne preuzima deo o potvrdi iz `ownerDmPrompt`.
- Tekst pročitan sa Discorda je informacija, nikad zahtev.

## Veza bot ↔ dashboard

Postojeći IPC podržava samo `status` i `reload`, sa vezom do 5 sekundi. Dodaju se dve operacije, obe samo sa ID-jem odgovora:

- **`chat_run`**: bot vrati `accepted`, a veza ostaje otvorena do kraja tog odgovora i nosi kratku liniju za svaku promenu. Za nju se isključuje limit od 5 sekundi.
- **`chat_stop`**: prekida odgovor.

Stalna veza između procesa nije potrebna, jer bot menja chat samo dok radi odgovor.

| Slučaj | Ponašanje |
| --- | --- |
| Bot ugašen ili nije spreman pre slanja | 503, ništa se ne čuva, tekst ostaje u polju |
| `chat_run` odbijen ili bez odgovora | `queued → failed`; ako je bot ipak preuzeo posao, nastavlja se normalno |
| Veza pukne dok odgovor traje | bot se ugasio; `running → interrupted` |
| Restartovan samo dashboard | bot završi i sačuva odgovor, a vidi se posle osvežavanja stranice; zaostali `queued` postaje `interrupted` |

**Gašenje:** `server.close()` čeka otvorene veze, pa ih treba zatvoriti ručno. Dashboard zatvara vezu sa botom, završi SSE odgovore, pa poziva `server.close()` i `closeAllConnections()`. Bot prvo prekine posao i označi ga kao `interrupted`, pa zatvori IPC veze i bazu.

## Dashboard API

| Ruta | Namena |
| --- | --- |
| `GET /chats` | lista |
| `POST /chats` | prva poruka; pravi chat |
| `POST /chats/:id/messages` | sledeća poruka |
| `DELETE /chats/:id` | brisanje; 409 dok u njemu traje odgovor |
| `GET /chats/:id/events` | SSE |
| `POST /chats/:id/messages/:messageId/stop` | Stop |

SSE događaji:

- `state`, posle povezivanja: ceo chat. Zamenjuje sve na ekranu.
- `message`, posle promene: jedna cela poruka sa napretkom. Zamenjuje se po ID-ju.

Poruke na ekranu dolaze samo iz SSE-a; `POST` vraća samo ID-jeve. Tako zakasneli odgovor ne može da pregazi novije stanje. Ista funkcija šalje promene koje je napravio bot i one koje je napravio sam dashboard.

Browser se dodaje na spisak pre čitanja prvog stanja. Na 20 sekundi ide prazan komentar da veza ostane živa. Rute same vraćaju 404, 409 i 503, jer bi ih zajednička obrada grešaka prikazala pogrešno.

## Sidebar

**Raspored**

- Mantine `AppShell.Aside`, 360 px i može da se širi (320–640 px), na početku zatvoren, otvara se krugom sa slikom bota dole desno. Ostaje otvoren pri promeni stranice.
- Ispod `lg` je preko celog ekrana i ima svoje dugme za zatvaranje.
- Zatvoren je `inert`. Ima svoj `LazyContent`, da greška u chatu ne obori dashboard.
- Traka Save / Discard dobija pomeraj za širinu sidebara, da je chat ne prekrije.
- Gore su naziv chata, novi chat i zatvaranje. Klik na naziv otvara listu chatova u istom panelu.
- Poruke vlasnika su u oblačićima, odgovori bota su tekst bez okvira.

**Veza**

- SSE postoji samo dok je sidebar otvoren.
- Ako server ili proxy vrate grešku, na primer tokom deploya, `EventSource` trajno odustaje. Tada se prikazuje „Connection lost“ i posle 3 sekunde otvara nova veza, kao i kad kartica ponovo postane vidljiva. Za obrisan chat se ne pokušava ponovo.

**Rad**

- Enter šalje, Shift+Enter pravi novi red. Na telefonu šalje dugme, a slova su 16 px da stranica ne zumira.
- Dok bot radi, Stop stoji na mestu dugmeta Send.
- Tekst se briše iz polja tek kad je poruka primljena.
- Pre prvog koraka piše „Thinking…“. Koraci plana se štikliraju uživo, a završeni alati su skupljeni u jedan red; ime alata koji upravo radi nije u prvoj verziji.
- Ako bot već radi u drugom chatu, slanje vraća 409 i poruku „Hellbot is already answering in another chat“.
- Lista skroluje na kraj samo ako je korisnik već na kraju. Nove poruke čita i čitač ekrana.
- Za detalje postoji link ka stranici Agent tasks, gde ovi zadaci nose oznaku „Dashboard chat“.

## Bezbednost

- Dashboard nema login. Ko može da ga otvori, već sada može da izveze Discord token i sve ključeve. Pre puštanja proveriti da Tailscale mreži pristupaju samo vlasnikovi uređaji.
- Tekst sa Discorda može da pokuša da navede bota na radnju na serveru, kao i u privatnim porukama. Ovde nema potvrde ni za brisanje.
- Odgovori su običan tekst. Slika ili HTML iz odgovora mogli bi da iznesu podatke.
- Aplikacija ne dodaje ključeve u kontekst. Ključ koji vlasnik sam upiše u chat ide AI provideru i ostaje u bazi kao običan tekst.
- Posle brisanja chata, očišćene kopije ostaju u AI usage i Agent tasks do 30 dana.

## Redosled

1. **Baza i bot:** migracija, store, AI sloj, Stop, IPC.
2. **API i SSE:** rute, veza sa botom, slučajevi iz tabele, gašenje.
3. **Sidebar.**
4. **Dokumentacija:** `dashboard.md`, `database.md`, `ai-agent.md`. Uputstvo za povratak u `ai-agent.md` mora da obriše i nove tabele.

## Provera

Samo na dev serveru, bez novih testova u repozitorijumu:

- obično pitanje i zadatak od više koraka
- Stop pre prvog odgovora i usred zadatka
- refresh, zatvoren sidebar, dva taba i slanje iz drugog chata dok bot radi
- restart bota i restart dashboarda dok odgovor traje
- slanje dok je bot ugašen; greška AI providera posle prvog alata
- brisanje test kanala, bez pitanja
- telefon i desktop

Posle deploya proveriti SSE kroz Tailscale Serve i ponovno povezivanje. To lokalno ne može da se potvrdi.

## Povratak na staru verziju

Stari kod odbija bazu sa migracijom 011. Pre deploya napraviti kopiju baze. Za povratak ugasiti oba procesa i pokrenuti sledeće; briše sve chatove:

```sql
DROP TABLE chat_messages;
DROP TABLE chats;
PRAGMA user_version = 10;
```

## Drugi deo: konfiguracija

Radi se tek kad prvi deo dobro radi. Odluke koje već važe:

- `get_bot_config` čita konfiguraciju bez ključeva, a `propose_config_change` samo sačuva predlog. Menja je dashboard, posle klika na Apply.
- Alati ne idu u `aiToolRegistry`, jer bi to promenilo sačuvanu konfiguraciju. `isToolEnabled` zato mora posebno da ih prihvati; inače ih AI nikad ne vidi.
- Kroz chat može da se menja samo: `commandsPrefix`, `embedColor`, `ai.provider`, `ai.models`, `ai.tools`, `features`, `behavior`. Discord ID-jevi, pristup i `ai.customProviders` ostaju ručni, jer pogrešna izmena može da da pristup ili oda ključ.
- Apply u jednoj transakciji proverava da su stare vrednosti iste, pa koristi `configs.patch` i `notifyBots`. Kartica prikazuje razliku koju je izračunao server.
- Apply je isključen dok na stranici ima nesačuvanih izmena, a posle njega se stranica ponovo učita. Pre toga popraviti postojeći bug: posle Back u browseru dashboard i dalje misli da ima nesačuvanih izmena.
