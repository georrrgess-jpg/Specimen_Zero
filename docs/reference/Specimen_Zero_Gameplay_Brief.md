# Specimen Zero — Gameplay and Systems Brief

An orbital research station has lost containment. Players place towers along a fixed route and stop escaped specimens from reaching the evacuation gate. The signature play is to freeze a Splitjaw and finish it before it thaws, preventing it from releasing two fast offspring.

**Codex reference.** This brief owns playable rules, content, and progression. The [art book](https://chatgpt.com/library?file_id=libfile_32874133b4008191a43e2fa9188645c9&account_id=personal) owns visual direction. The [build prompt](https://chatgpt.com/library?file_id=libfile_5e3bc6b8d564819192aed1305cf36a25&account_id=personal) owns plan, implementation order, and model handoff. Use the written rules for any HUD values shown in concept art. Aim for a five-to-seven-minute full match. Prices, timings, combat stats, and wave counts are starting values for playtesting.

## 1. Modes and match flow

| Mode | Player goal |
|---|---|
| **Containment** | Clear authored solo missions. Finish the last wave with at least one base life. A four-wave training mission can teach the basics. The full Specimen Bay mission runs eight waves and ends with the Breach Titan. |
| **Duel** | Defend your own lane and send specimens to pressure a rival. Both sides start with the same kit, credits, health, and scheduled waves. The initial release supports local Vs Bot. The rules also support a future private match. |
| **Test Bay** | Spawn practice packs, place or upgrade towers using a resettable budget, and repeat the same encounter. The Specimen Log opens a preset. A solo defeat opens a replay of the failed wave from its starting setup. |

1. **Deploy.** Show the map, entry and exit, first-wave previews, and three tower cards. Start with **20 base lives and 240 credits**. Give the player 12 seconds of setup in a duel. Solo gives the player time to place towers before tapping **Start Wave**.
2. **Defend.** Towers act automatically. Players can build and upgrade during combat or intermission. Enemies follow the route and deduct their fixed life cost at the gate. A base at zero ends the match immediately after resolving that simulation tick.
3. **Settle the wave.** A wave ends when every pending group, send, and split spawn has entered and all active enemies have been defeated or reached the gate. In a duel, both boards must finish before the shared wave advances. The next wave starts after an eight-second intermission in duel. Solo intermissions wait for **Start Wave**, which also skips any unanswered contract offer.
4. **Debrief.** In solo, surviving the last wave wins. In duel, the first base to reach zero loses. If both survive the last wave, higher remaining lives wins. Equal lives, or both going to zero on the same tick, means a draw. Duel rematch starts a fresh run with the same settings. A solo loss offers practice or a fresh retry.

## 2. Economy

| Entry | Credits | When it applies |
|---|---:|---|
| Starting balance | +240 | Once at deployment, per side |
| Wave income | +80 | After a completed wave that leads to another wave, even if you lost lives |
| Contract bonus | +30 | Once per completed contract, paid with that wave's income |
| Cryo Jet / Bolt Array / Seismic Mortar | −100 / −120 / −160 | On successful placement |
| Cryo Jet / Bolt Array / Seismic Mortar upgrade | −90 / −100 / −120 | On purchase of either branch for that tower |
| Skitter pack / Hull Crawler send | −30 / −60 | When a legal send is accepted |

**One wallet.** Credits buy towers, upgrades, and sends. After deployment, credit income comes from wave pay and completed contracts. Credits carry forward within the match. Each new match starts fresh. A full match can make **860 credits** available before final-wave spending, including deployment and both contract bonuses.

**Specimen Contracts.** Before waves **3 and 6** of the full mission, offer two objectives and let the player accept one or skip. An unanswered offer expires at wave start. Show the target, progress, and 30-credit reward. Count only the scheduled creatures named in the goal. Use the same two offers on both duel boards. Lock the accepted contract for that wave and pay it once at settlement if completed. A loss before settlement ends the opportunity.

| Offer | Choice A | Choice B |
|---|---|---|
| Before wave 3 | Defeat 2 frozen Splitjaws | Defeat 3 Hull Crawlers before the flag |
| Before wave 6 | Defeat 3 frozen Splitjaws | Defeat 4 Skitters before the flag |

Put the early-stop flag at a map-authored distance along the path. Start at 65% of route length in Specimen Bay. A defeat qualifies when the enemy's path position is strictly before the flag. Each authored wave must contain enough eligible enemies for either objective. Training can introduce contracts separately. The main campaign and duel use this single-wallet economy.

## 3. Build, combat, and specimens

**Placement.** Tap a tower card and then an empty build pad to preview its coverage and price. Confirm to install it and charge the wallet. Each pad holds one tower and sits clear of the enemy route. Placements and upgrade choices last for the match. Tap an installed tower to read its status or choose one of two mutually exclusive branches. Unaffordable actions show the price and leave the board and balance as they were.

**Targeting.** Towers select the enemy farthest along the route among targets in range. Break ties by spawn order. Use tiles as the shared distance unit. Each tick, apply status changes and move enemies, then resolve damage at their resulting positions. Process lethal hits before applying any gate leaks, then check the outcome on both boards together. A lethal hit on the gate tick therefore saves the lives.

| Tower | Starting attack | Upgrade branches |
|---|---|---|
| **Cryo Jet** | Range 3.4 tiles. Chills one target for 30% slow. After 0.9 seconds of uninterrupted chill, freezes it in place for 1 second. | **Deep Freeze** extends the freeze to 1.6 seconds. **Wide Spray** chills up to three targets in range with independent freeze progress. |
| **Bolt Array** | Range 5.2 tiles. Deals 7 damage to one target every 0.45 seconds. | **Piercing Bolts** ignores half the target's armor mitigation. **Rapid Cycle** shortens the interval to 0.34 seconds. |
| **Seismic Mortar** | Range 6.4 tiles. Lobs a shot every 1.5 seconds at the target's position when fired. After 0.35 seconds of travel, deals 16 damage in a 1.4-tile radius. | **Heavy Shell** increases blast radius to 2 tiles. **Quake Shell** slows survivors by 20% for 1 second. |

Chill from multiple Cryo Jets can maintain contact with a target. It builds freeze progress at the same rate as a single Jet. Losing contact resets unfinished freeze progress. After thawing, the creature has a 2-second period before hard freeze can build again. If several Jets trigger a freeze together, apply the longest available duration. Apply the strongest active slow. Armor multiplies incoming damage by the unblocked percentage. Keep armor math precise so small hits still deal damage.

| Specimen | HP | Speed in tiles/sec | Lives lost | Key behavior |
|---|---:|---:|---:|---|
| **Skitter** | 12 | 2.5 | 1 | Fast, fragile. Use slow or splash against packs. |
| **Hull Crawler** | 64 | 0.9 | 2 | Reduces incoming damage by 40%. |
| **Splitjaw** | 34 | 1.4 | 2 | On defeat, spawns two offspring at its route position on the next tick. A lethal hit during hard freeze suppresses the spawn. A slow alone still allows a split. |
| **Splitjaw offspring** | 8 | 2.6 | 1 | Runs toward the gate without splitting. Counts as its own creature for life-loss reporting. |
| **Breach Titan** | 340 | 0.9 | 8 | Takes 75% less damage with its core closed and full damage while open. Cannot be hard-frozen. Cryo chills it by 15%. |

Mark two short core-opening sections of the boss route and preview them before wave 8. The core opens when the Titan enters a section and closes when it leaves. In Specimen Bay, start with openings at 30–43% and 68–81% of travel distance. A Titan that escapes deducts 8 lives like any other leak. In the first full mission, surviving with lives left still clears the mission. Defeating the Titan can be that mission's optional star objective.

## 4. First wave set and rival sends

Start with about 32 tiles of total path length. Use authored packs in the displayed order, opening them at 0, 8, 16, and 24 seconds as needed. Space creatures within a pack by 0.6 seconds. Start the next intermission as soon as the settlement conditions are met. Tune route length and pack spacing on the playable map. These are the initial Specimen Bay waves.

| Wave | Spawn groups in order |
|---|---|
| 1 | 3 Skitters / 4 Skitters / 4 Skitters |
| 2 | 4 Skitters / 2 Hull Crawlers / 5 Skitters |
| 3 | 2 Splitjaws / 3 Hull Crawlers / 2 Splitjaws / 4 Skitters |
| 4 | 6 Skitters / 2 Splitjaws / 5 Skitters |
| 5 | 3 Hull Crawlers / 2 Splitjaws / 3 Hull Crawlers / 5 Skitters |
| 6 | 5 Skitters / 3 Splitjaws / 3 Hull Crawlers / 5 Skitters |
| 7 | 6 Skitters / 4 Hull Crawlers / 3 Splitjaws / 6 Skitters |
| 8 | 2 Hull Crawlers / 1 Breach Titan / 5 Skitters / 2 Splitjaws |

**Send rules.** Allow sends during the first 24 seconds of combat on waves 3 through 8. One purchase sends either four Skitters or one Hull Crawler. A send is available when the sender has enough credits, the wave's send window is open, and the sender's eight-second cooldown is ready. On acceptance, deduct the cost and start the shared cooldown immediately. The timer keeps running across wave transitions. Show the receiver an entrance warning with the creature type three seconds before the first sent creature enters. Sent pack members use the normal pack spacing and path. Accepted sends count toward wave settlement and combat, while contract progress uses scheduled creatures. Bots use a simple placement and send plan, following the same options, prices, warning, and cooldown.

## 5. Progression and interface

| System | What the player sees and earns |
|---|---|
| **Campaign** | Specimen Bay teaches counters through speed, armor, and splitting. Hydroponics rewards overlapping coverage at tight bends. Exterior Array favors long lines and separated pads. Plan three missions per sector. Clearing a mission opens the next, and clearing the sector finale opens the next sector. |
| **Mission stars** | Award one for clearing, one for clearing without life loss, and one for the authored mission objective on a successful clear. Store the best stars earned per objective across clears. Optional stars reward replays. Clearing the mission is enough to advance. |
| **Specimen Log** | Record each species on first encounter in a real match, even during a loss. Explain its counter and link directly to the relevant Test Bay preset. |
| **Tower Mastery** | Count feats across completed real matches, including losses. Defeat 12 frozen Splitjaws to earn the Cryo Jet Glacier Finish. Reward paint, badges, and entrance effects. All duel players have the same combat kit. |
| **Debrief and replay** | In defeat, show the wave reached and which creature type cost the most lives in the failed wave. Use earliest leak to break ties. Practice restores the recorded start-of-wave towers, upgrades, credits, lives, and scheduled spawns. Reset restores that snapshot again. Solo Retry starts a fresh run. |
| **Phone layout** | Landscape play with a pale fixed path, dark station floor, and thick enemy silhouettes. Keep wave, lives, and credits at the top, three build cards at the bottom, and previews or contextual actions on the right. Use cyan for selection and amber for incoming threats. Pair colors with distinct shapes and labels. |

Save new species when encountered. At the end of a completed real match, save eligible mission clears, stars, and mastery progress. Save equipped cosmetics between sessions. Test Bay actions and replays use a separate practice state. Apply real-match results once so retrying a result screen or rematching cannot duplicate rewards.

## 6. Content boundaries and rule examples

**Release content.** The campaign targets three sectors with three missions each, with local Vs Bot and Test Bay. The core economy uses wave income and optional contracts. Battery salvage and merging are outside the release scope.

**Keep content separate from mode rules.** Define towers, upgrade branches, creatures, bosses, routes, missions, packs, sends, contracts, and mastery feats with stable IDs and editable data. Route data owns entry, exit, build pads, and landmarks. Missions reference a route and wave list. New enemies can combine shared behaviors such as armor, splitting, slow resistance, or route-triggered phases. Give unique bosses their own behavior when necessary. When the roster grows, let players select three towers from the same competitive pool before a duel. Starter content uses the fixed three-card kit. Validate references and keep existing progress keys readable when new content ships.

**Expected rule outcomes.** With 20 credits left after deploying Cryo and Bolt, two wave payouts bring the balance to 180. A successful wave 3 contract and its wave pay bring it to 290 if the player spends nothing else. A skipped or unsuccessful contract leaves 260. A frozen Splitjaw dies with zero offspring, a slowed one spawns two, and defeating rival-sent creatures earns zero contract points. An accepted late send resolves before either side advances. A practice retry changes neither mastery nor campaign progress.
