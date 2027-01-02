# Lesson: Fenceline

## 1. The job, in one breath
"It watches a camera, notices when someone steps into a zone, asks a person to check, then sends the nearest unit and logs every step."

## 2. Follow one person through the code
Read in this order. Each file does one thing.

1. `detector/fenceline/model.py`: a picture goes in, boxes come out.
2. `detector/fenceline/tracker.py`: gives each box a number that stays with the person.
3. `detector/fenceline/zone.py`: **the heart.** `inside`, `feet`, then `ZoneWatcher`.
4. `detector/fenceline/camera.py`: `process()` joins those three and queues an alert.
5. `detector/fenceline/store.py`: saves the alert.
6. `web/src/app/desk/Queue.tsx`: the operator presses **Send incident**.
7. `web/src/app/actions.ts`, then `web/src/lib/incidents.ts`: checks who is asking, then saves.
8. `web/src/lib/workflow.ts`: **the second heart.** The only moves an incident can make, in order.
9. `web/src/app/command/`: the commander sends the nearest unit.
10. `web/src/app/unit/UnitPhone.tsx` and `web/src/lib/outbox.ts`: the officer arrives, with or without signal.

11. `web/src/lib/cover-rules.ts`, then `tick()` in `web/src/lib/cover.ts`: what happens when the guard is asleep.
12. `detector/fenceline/places.py`, then `web/src/lib/guard-rules.ts`: is somebody there, are they moving, and was the patrol walked?
13. `web/src/lib/drone-rules.ts`, then `sendDrone` in `web/src/lib/drones.ts`: can it get there, look, and come home?
14. `web/src/lib/operation-rules.ts`, then `change` in `web/src/lib/operations.ts`: who has agreed, and to which plan?

## 3. The heart: is a point inside a shape?
Stand on the point and walk right until you leave the picture. Count the fence lines you cross.
**Odd = you started inside. Even = outside.** That is all `inside()` does.

## 4. Why it is built this way

| Decision | Why |
|---|---|
| Python for vision, TypeScript for the site | Each does what it's best at. They meet only in the database and one WebSocket. |
| The boxes travel with their picture | Sent apart, they'd drift and the box would trail behind the person. |
| `UPDATE ... WHERE state = 'pending'` | Two operators click at once: the first changes the row, the second finds nothing. No extra lock needed. |
| The change and its log line share a transaction | Both save or neither does, so the log can't disagree with the data. |
| The zone is copied into every alert | If the zone is redrawn tomorrow, yesterday's evidence still shows the zone as it was. |
| One permission list, `permissions.ts` | The server checks it and the Records page shows it. Two lists would drift apart. |
| The 3D exercise sends its pictures to the real AI | A scripted demo proves nothing. This one can fail, and says so when it does. |
| Report scores come from fixed rules | An officer can ask "why is this 80?" and read the reasons. |
| Every offline tap has its own key | The phone can send it twice and the database still saves it once. |
| Dark desk, light commander page | One person watches video all shift. The other reads one incident, often on a phone. |
| Yellow = zone and main button, red = someone inside | Colour carries meaning only. |

**A real bug found by testing.** With the database switched off, two alerts were kept and saved later, but stamped with the *saving* time. Evidence with the wrong time is worthless. `seen_at` in `store.py` fixed it. This is a good interview story: "I broke it on purpose, and here's what I found."

**A second one, found by switching the website off mid-tap.** The officer's phone showed "1 update saved", then lost it. Two tabs were open, and each kept its own copy of the list. The idle tab wrote its empty list over the other tab's tap. The fix is `openOutbox` in `outbox.ts`: read what is saved first, then add or remove only your own taps. The rule: **never write back a remembered copy of something shared.**

**Check the numbers, not the demo.** The clips looked perfect. On real street photos, the AI found 79% of people on a clear day and 43% on a rainy night. Saying that number in an interview is stronger than hiding it.

**Refuse, don't ignore.** The API first ignored a misspelled state and sent back all of Nigeria. A wrong answer that looks right is worse than an error, so it now names the setting it doesn't know. A page for people can be forgiving. A page for programs should be strict.

**Ask what the data leaves out.** The real record loaded perfectly and matched a second count. It still misled: Zamfara showed 3 events in 2024 because unnamed bandits are left out of finished years. No test catches that. Only asking "does this fit what everyone knows?" does.

**A guess must look like a guess.** With no position, an incident was pinned to the middle of the state, and the officer's phone offered directions there. Now `guessed` travels with the incident to every place that uses its position.

**Count phones, not reports.** Five reports from one phone are one witness. `confidence.ts` counts different phones, and web reports never count, because one person can send any number.

**Ask who is watching the watcher.** The first plan put the alarm's timer in the guard's browser. If the guard closes the laptop, the timer dies with it, exactly when it's needed. So `tick()` runs on the server every 5 seconds, and `/api/health` lets something outside check on the server.

**Looking twice must not ring twice.** `tick()` doesn't remember what it did. The `calls` table has one key, alarm plus person, so a second call is refused. Work that is safe to repeat is called *idempotent*. Say that word in the interview.

**A bug found by thinking like the robber.** An alert was saved once a second, but not while the camera was disconnected. Cut the cable right after being seen, and the alert waited in memory. Now a lost connection saves first.

**Record facts, then judge.** The camera service writes only two facts: when it could *see* a place (`looks`) and when somebody was *there* (`visits`). The rules read them later. That's how one small table answers three questions: asleep, gone, patrol done. It also makes a missing `look` mean "we don't know", so a blind camera never blames the guard.

**Measure the limit.** `MOVED = 0.06` isn't a guess. `measure/stillness.py` compares a real person standing still with a frozen one. The frozen one scored 0.000, and the real one passed the limit at least every 3 seconds.

**A sleeper who disappears hasn't woken up.** The AI loses sight of people and finds them again. Restarting the clock each time would let a sleeping guard look awake forever. So we compare with the last picture of them *moving*, even after a gap.

**Switching role without a gap.** Deleting the old sign-in at once signed people out: a page still polling with the old cookie got a 401 halfway through. `switchSession` lets the old one live 10 more seconds.

**No timer flies the drone.** Four times are saved at takeoff: launched, arrives, turns back, lands. `where(flight, now)` works out the rest. The server and the browser run the same function, so they agree, and closing the page changes nothing.

**Two people, one drone.** `sendDrone` locks the drone's row before checking it is free. The second person waits, then reads "already out". Checking first and saving after would send it twice.

**A yes belongs to one version.** Every operation has a `version` number that goes up when the plan changes. Each button sends the version it was looking at. If someone else has changed the plan since, the server refuses. So nobody can record a yes to a plan the agency never saw.

**Measure before promising.** From 25 m, the AI found a standing person 3 times in 12. Zooming to 4x made it 11. Lying down, only 4. That is why the page zooms by itself and still tells you to look.

**One server, not serverless.** The night timer and the camera service must never sleep. `online/compose.yml` runs six programs from one file, and only Caddy can be reached from the internet.

**The website isn't the database's owner.** Online it signs in as `web`, which can add to the log but never change it. If somebody breaks into the website, the log still holds.

**Test the real package, not only the code.** Every test passed, and the first online build still had a dead camera service: Docker had made a folder nobody could open. Only pressing the button showed it.

## 5. Your piece: `waitingText`
File: `web/src/lib/waiting-text.ts`. It tells the commander how long a new incident has waited. Until you write it, the line is hidden.

- **Open first:** a terminal in `~/Projects/fenceline/web`.
- **Do:** write the function, then run `npm run test:mine`.
- **You should see:** `5 passed` (it starts at 5 failed). On the commander page, each New incident then shows its wait.

Hints, one at a time:
1. `now.getTime() - sentAt.getTime()` gives milliseconds. How many are in a minute?
2. `Math.floor` rounds down. Deal with "under a minute" first and return early.
3. `%` gives what's left over: `65 % 60` is `5`.

## 6. Rebuild missions (blank file, no peeking)

| # | Rebuild | Done when |
|---|---|---|
| 1 | `feet` | its test passes |
| 2 | `overlap` | `test_overlap` passes |
| 3 | `inside` | the square and the arrow tests pass |
| 4 | `ZoneWatcher.update` | all four `visits` tests pass |
| 5 | `confirmAlert` | clicking Send twice quickly opens one incident |
| 6 | `canMove` | the workflow tests pass, and nothing can skip a step |
| 7 | `openOutbox` | "two open tabs never wipe each other's taps" passes |
| 8 | `kmToLine` | the "nearest part of the leg" test passes |
| 9 | `confidence` | "one person can't make their own report look certain" passes |
| 10 | `calledBy` | "nobody is called early" passes |
| 11 | `nightStart` | the "runs past midnight" test passes |
| 12 | `postTrouble` | the five "is the guard all right?" tests pass |
| 13 | `checkStop` | "a blind camera never blames the guard" passes |
| 14 | `where` | the four "where is it?" tests pass, and nothing jumps when it is called back |
| 15 | `blocked` | the four "may it move?" tests pass |
| 16 | `reset` in `web/scripts/online.ts` | you can say why `clean` is copied before the seed runs, and not after |

Change one thing and predict first: set `confirm` to 1 in `zone.py`. Which test fails, and why?

## 7. Say it aloud
1. Why check the feet and not the middle of the box?
2. What could someone do with the detector's database password? What couldn't they?
3. Why save the picture without the box drawn on it?
4. The phone sends a tap, the server saves it, and the signal drops before the answer comes back. What happens next, and why is it safe?

5. The 2026 bar is tall and the 2024 bar is short. Why can't you say attacks rose?
6. The server was off for ten minutes during an alarm. Who gets called when it starts again, and why not nobody?
7. A guard sleeps, the AI loses them for 30 seconds, then finds them again. Which line keeps the alarm on time?
8. A commander calls the drone back halfway there. How does `landing` know how long the trip home takes?
9. Two commanders have the same operation open. One changes the goal, then the other presses "They agreed". What happens, and why is that right?
10. The nightly reset deletes the live database while people are using it. What brings the website and the cameras back?

## 8. Suggested commits
```
feat(detector): find people, track them and apply the zone rule
feat(db): add tables, append-only log and detector login
feat(web): add sign-in, roles, cameras and incidents
feat(web): add map, vehicles, reports, patterns, agencies and records
feat(web): add officer phone page that works with no signal
feat(web): add 3D exercise driven by the real detector
feat(web): merge public reports and show how sure we are
feat(web): add watches for areas and roads
feat(web): add the record of real past events
feat(web): add read-only keys and the public methods page
feat(detector): report when a camera goes dark, and save alerts before reconnecting
feat(web): add night cover that climbs when a guard doesn't answer
feat(detector): watch guard posts and patrol stops
feat(web): wake a guard who stops moving, check patrols and score each shift
feat(web): send a practice drone to look, and record every flight
feat(web): plan, run and end joint operations with each agency's yes
feat: run the practice site on one server, with a nightly reset
test(detector): measure detection by day, at night and in rain
docs: add README and lesson
```

## Free hosts that sleep (2 January 2027)

**Why it changed.** A free host stops your program when nobody uses it. Anything that ran on a timer now has to run when somebody asks.

**The code, in three places.**
- `detector/fenceline/camera.py`, `sync()`: a recording with no viewer closes its database connection. A real camera never does.
- `web/src/lib/cover.ts`, `tickIfDue()`: an open page asks for the look that the timer used to do.
- `web/scripts/online.ts`, `fresh()`: drops the tables and runs `db/*.sql` again inside one transaction, so a failure changes nothing.

**Say it aloud.** "The free version only watches while someone is looking. That suits a demo and would be wrong for a real guard post."

**Your mission.** Without looking, write the `if` in `sync()` that decides whether to rest, and say why each of its four parts is there. Check with `uv run pytest -q`.
