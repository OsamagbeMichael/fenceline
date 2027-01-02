# Fenceline

A camera spots someone entering a zone. A person checks the alert. The nearest unit goes. Every step is logged.

Open **Watch a full exercise** first. A figure cuts through a fence in a 3D yard. The pictures go to the same AI that watches the real cameras, and the alert that comes back is a real one. If the AI misses the person, the exercise says so and you report it by hand.

Then sign out and press **Watch a guard fall asleep**: about 45 seconds later the guard is woken, and a minute after that the commander is called.

Every incident, unit, vehicle and public report in the demo is invented for practice. The History page is the exception: it holds 9,798 real events in Nigeria from 1990 to November 2026. There is no face recognition.

## What it does

| Page | For | What happens there |
|---|---|---|
| Exercise | Everyone | The whole story in about 45 seconds, by day, at night or in rain |
| Cameras | Operator | Live pictures from several cameras, zones you can redraw, and alerts to confirm or dismiss |
| Incidents | Commander | Acknowledge, send the nearest unit, record arrival, close with an outcome |
| Map | Commander | Open incidents by state and local government area, units, cameras, and pins you add |
| Vehicles | Commander | Sightings of wanted vehicles, and a handover that both states must agree to |
| Reports | Commander | Reports from the public, scored by fixed rules with the reasons shown |
| Watches | Everyone but officers | Follow an area, a point or a road. A new incident there shows a number on every page, and can be read aloud or sent as a browser alert |
| History | Everyone but officers | Real past events. Type a question, and it becomes filters you can see and change. Download the result as a spreadsheet |
| Patterns | Analyst | When and where incidents happen, and what to plan for in each local government area |
| Agencies | Commander | Free units, requests for support and shared messages. Plan a joint operation, record who said yes at each agency, add units and incidents, and end it with a result |
| Night cover | Commander, Commissioner | Who is called when a guard doesn't answer, awake checks, and a scorecard for every shift, as a spreadsheet or PDF |
| Drones | Commander | Send the nearest drone to look, watch its view with the AI, call it back, and keep a record of every flight. Practice drones only |
| Posts and patrol | Commander, Commissioner | Draw a guard's post or a patrol stop on a camera picture. Fenceline wakes a guard who stops moving, and checks that the patrol was walked |
| Records | Commissioner | The log, and who may do what |
| Summary | Commissioner | One page to read aloud or print, with the proposed rollout |
| Connect another system | Commander, Commissioner | Keys that let another program read incidents and past events as JSON, a spreadsheet or map data |
| How it works | Everyone, no sign-in | How sure we are of each incident, and what the cameras and the record miss |
| My unit | Officer | One job at a time. It keeps working with no signal and sends the taps later |
| Report something | The public | A web form, and one tap that sends your position if you're in danger |

The Reports page has a practice phone with the three other ways to report: a phone menu, SMS and WhatsApp. The Map page can start a practice feed, which invents a new incident or report every few seconds for 10 minutes.

## How it fits together

```
cameras ──> detector (Python) ── new alerts ──> Postgres <── website (Next.js) <── every role
                 └────── live pictures and boxes, one WebSocket ──────> operator
3D exercise ── its camera's pictures ──> the same detector
```

| Part | Job |
|---|---|
| `detector/` | Finds people and vehicles, follows them, applies the zone rule, saves alerts |
| `db/` | The tables, the append-only log, and a separate login for the detector |
| `web/` | Every page, the permissions and the phone menu |
| `online/` | Runs all of it on one server |

## Run it

Needs Docker, uv and Node 24.

1. Copy the settings, then fill in the empty values in `.env`. `USSD_KEY` can stay empty.
   ```bash
   cp .env.example .env
   ```
2. Start the database:
   ```bash
   docker compose up -d
   ```
3. Download the model (34 MB):
   ```bash
   ./detector/get-model.sh
   ```
4. Start the camera service, and leave it running:
   ```bash
   ./detector/run.sh
   ```
5. In a second terminal, install the website, load the accounts and practice data, and start it:
   ```bash
   cd web && npm install && npm run migrate && npm run seed && npm run dev
   ```
6. Open http://localhost:3040

## Put the practice site online

Two ways. **Free:** the website on Vercel, the database on Neon and the camera service on Railway, with `ON_DEMAND=true` so each can sleep; `.github/workflows/demo-database.yml` fills the database and resets it nightly. Night cover then runs only while a page is open. **Always on:** one server with Docker, as below.

It needs one server that stays on, with Docker. Point a domain at it, then:
```bash
./online/make-env.sh fenceline.example.com
docker compose --env-file .env.online -f online/compose.yml up -d --build --wait
```
The first command writes the address and new random passwords to `.env.online`. The second starts the website, the camera service, Postgres and Caddy, which gets the HTTPS certificate. Every night at 03:00 UTC the database goes back to a clean copy. Anyone can sign in, so never add a real camera to it.

## Add a real camera

1. Add its row to the database. The zone is four corners, as fractions of the picture. You can redraw it later on the Cameras page.
   ```bash
   docker exec fenceline-db psql -U fenceline fenceline -c "INSERT INTO cameras (id, name, zone) VALUES ('gate', 'Front gate', '[[0.2,0.4],[0.8,0.4],[0.8,0.9],[0.2,0.9]]')"
   ```
2. Add a block to `detector/cameras.toml`. For this computer's webcam, use `source = "webcam:0"` instead.
   ```toml
   [[camera]]
   id = "gate"
   source = "rtsp://${CAMERA_USER}:${CAMERA_PASSWORD}@192.168.1.20/stream1"
   ```
3. Put `CAMERA_USER` and `CAMERA_PASSWORD` in `.env`, then restart the camera service.
4. On the Map page, place the camera. Until then, its incidents say the position is unknown.

## The record of past events

`db/history/nigeria.csv` holds Nigeria's rows from the Uppsala Conflict Data Program. To load it into a new database:
```bash
cd web && npm run history
```
To bring it up to date, download the newest files from [ucdp.uu.se/downloads](https://ucdp.uu.se/downloads/) and pass them oldest first. This replaces the whole table.
```bash
npm run history -- ~/Downloads/GEDEvent_v26_1.csv ~/Downloads/GEDEvent_v26_01_26_09.csv
```

- **Unnamed attackers are missing from finished years.** The yearly file only counts groups that can be named. Zamfara has 3 events for 2024 and 157 in the 2026 draft.
- **2026 is a first draft.** 1,164 of its 1,543 events still need checking, so the site never compares it with finished years.
- It only holds events where someone reported a death.

## How well it sees

Measured on 380 real street photos from [BDD100K](https://huggingface.co/datasets/dgural/bdd100k), where people had marked each pedestrian. Only people at least a tenth of the picture's height count.

| Condition | Photos | People | Found | False boxes per 100 photos |
|---|---|---|---|---|
| Day, clear | 120 | 291 | 79% | 7 |
| Day, rain | 93 | 196 | 72% | 13 |
| Night, clear | 120 | 243 | 60% | 2 |
| Night, rain | 47 | 102 | 43% | 9 |

- **Night and rain are weak.** A site that matters at night needs lighting or a thermal camera, and a model trained on its own footage.
- The confidence limit was lowered from 0.45 to 0.35 using half of these photos. On the other half it found 81%, 70%, 55% and 46%.
- These are single photos from moving cars. A fixed camera sees the same person many times, so this does not tell you the share of intruders it would catch.
- Repeat it, using any empty folder for the photos (about 100 MB):
  ```bash
  cd detector && uv run python measure/conditions.py ~/Downloads/fenceline-photos
  ```

## Tests

`cd detector && uv run pytest` and `cd web && npm test`

## Choices worth knowing

- **A person decides.** The detector's database login can add alerts and nothing else. It cannot confirm one.
- **The feet, not the box.** Someone counts as inside when the bottom middle of their box is in the zone.
- **Four pictures in a row.** One jittery picture on the line raises nothing.
- **One list of permissions.** The server checks it and the Records page shows it, so they can't disagree.
- **No signal, no lost taps.** The officer's phone keeps each tap with the time it happened. Each has its own key, so sending it twice saves it once.
- **No lost alerts while it runs.** If Postgres goes away, alerts wait in memory and keep the time the person was seen.
- **The night timer runs on the server.** A closed laptop or a sleeping guard can't stop it. Each alarm calls each person once, however often the server looks.
- **Nobody is signed up without saying yes.** A joint operation can't start until every agency has agreed. Changing the goal, area, start or lead asks them all again, and the log keeps the old plan.
- **A drone never sends itself.** Fenceline suggests the quickest one. A person presses the button, and the log keeps who and why.
- **The drone comes home without us.** Its return is worked out from its battery before takeoff, so a closed page or a lost connection can't strand it.
- **The log only grows.** A database trigger refuses edits and deletes.
- **Fixed rules, not a chatbot.** Report scores, the briefing and the outlook are counted from the records, so each number can be traced.

## From the air

How often the AI found one person in the 3D yard, looking 50 degrees down from 12 directions. These are drawn pictures, not aerial photos, so expect different numbers outdoors. To repeat it, sign in as commander on the development server and open `/drones/measure`.

| Height, zoom | Standing, day | Standing, night | Lying, day | Lying, night |
|---|---|---|---|---|
| 25 m, 1x | 3 of 12 | 2 of 12 | 1 of 12 | 1 of 12 |
| 25 m, 2x | 8 of 12 | 10 of 12 | 2 of 12 | 3 of 12 |
| 25 m, 4x | 11 of 12 | 10 of 12 | 4 of 12 | 3 of 12 |
| 40 m, 1x | 0 of 12 | 0 of 12 | 0 of 12 | not measured |
| 40 m, 4x | 10 of 12 | 12 of 12 | 3 of 12 | not measured |

A guard in uniform, standing, from 25 m with 4x zoom: 10 of 12 by day and at night.

So the practice drone looks from 25 m with 4x zoom, and the page asks the commander to look for themself.

## Limits

- Live streaming was tested with a network stream made on the same computer, including a cut and reconnect. It has not been tested with a physical camera.
- The phone menu speaks the usual USSD format, but needs a phone company or a gateway to give it a number.
- Night cover rings on the Fenceline page of the person called, which must be open. Ringing a real phone needs a paid phone service.
- Night cover needs a server that stays on. It won't run on hosting that sleeps between visits. Point an outside monitor at `/api/health`: if this computer loses power, nothing here can raise the alarm.
- A camera counts as down after 20 seconds without a picture, or when the picture is all one shade. A lens turned to face a wall isn't noticed.
- **It measures stillness, not sleep.** In our two clips, a person standing still was never without visible movement for more than 2 seconds (`detector/measure/stillness.py`). No real sleeping guard has been tested, and a restless sleeper looks awake.
- It sees that somebody is at a post or a patrol stop, not who. A stranger at the gate counts as a visit.
- The guard's name is spoken by the device showing Fenceline, not by a speaker on the camera.
- `guard-post.mp4` is `warehouse.mp4` with the picture frozen for 150 seconds, to stand in for a guard who fell asleep.
- An awake check shows that somebody pressed a button, not who.
- SMS and WhatsApp work on the practice phone only. Real lines need paid accounts.
- In practice mode, a shared position is always the invented site, because every visitor can see it.
- The area forecast is an average, not a prediction, and has only seen invented data.
- Vehicle sightings are typed in. It does not read number plates.
- Watch alerts need Fenceline open in a browser. There are no emails, and other systems must ask for news: nothing is pushed to them.
- When a reporter gives no position, the incident is marked in the middle of the area and labelled approximate. It never sets off a route watch.
- A watched route is straight lines between the points you choose, not the road itself.
- Other agencies don't sign in to agree. The commander writes down who said yes, so the record is only as honest as the person typing. Agencies hear nothing from Fenceline itself.
- No real drone has been flown. The Drones page is practice: invented drones, and a view drawn in 3D. The speed, battery and charging figures are examples, not a real model's. Flying a real one needs the drone, its maker's software and permission to fly.
- The AI needs a drone to zoom in, and it usually misses someone lying down. See "From the air" below.
- Patrol cars move in the exercise only.
- The tracker matches by overlap, so two people crossing closely can swap numbers.
- Alerts waiting in memory are lost if the detector itself stops during a database outage.
- Wrong-password counts live in memory, which suits one web server only.
- Not a certified security product.

## Credits

- Footage: [Intel sample videos](https://github.com/intel-iot-devkit/sample-videos), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `warehouse.mp4` is `worker-zone-detection.mp4` resized to 960x540 at 15 pictures a second.
- Model: [YOLOX](https://github.com/Megvii-BaseDetection/YOLOX), Apache 2.0.
- Boundaries: [geoBoundaries](https://www.geoboundaries.org/) and [GRID3](https://grid3.org/), CC BY 4.0.
- Past events: [Uppsala Conflict Data Program](https://ucdp.uu.se/), UCDP GED 26.1 and UCDP Candidate 26.0.X (January to November 2026), CC BY 4.0. Only Nigeria's rows are kept, matched to today's states and local government areas. Personal account names were replaced with “A post on X”.
- Map: OpenStreetMap contributors, OpenMapTiles, OpenFreeMap.
- 3D and motion: [Three.js](https://threejs.org/) and [Anime.js](https://animejs.com/), MIT.
- BDD100K photos are used for measuring only and are not included.
