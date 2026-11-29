# Claude Code build prompt — Specimen Zero

You are working in Claude Code. Build **Specimen Zero**, a complete landscape mobile tower defense game, in the current workspace. Implement, run, and playtest the game. Use the attached gameplay brief and art book throughout the build. This prompt owns the plan, priority order, model handoff, and release verification. The goal is a playable first release with a distinct identity, polished controls, and a campaign worth replaying.

## Use the attached references

- **Specimen_Zero_Gameplay_Brief.md** governs the rules, starting values, economy, tower and creature behavior, eight-wave Specimen Bay mission, and progression. Keep the numbers in editable content data so they can be tuned after playtesting.
- **Specimen_Zero_Design_and_Art_Direction.pdf** governs the art, screen composition, and visual hierarchy. Inspect concept pages **1–14 visually**. Render the pages to local images if needed. If a reference is unavailable, report the gap before claiming visual fidelity. Start with the Command Deck on page 1 and live containment on page 4. Check each subsequent screen against its corresponding page.
- Where an illustration shows a different price, route, or wave count, implement the written rule and derive the HUD from live game state. A full match uses eight waves. Some companion references mention Codex. Follow this prompt for how you plan, implement, verify, and hand off the work in Claude Code.

Read relevant repository instructions, including `CLAUDE.md` if present. Inspect the existing repository and preserve its working engine and conventions. If the workspace is empty, default to a Godot 4 project with a 2D gameplay layer, touch-first UI, and desktop mouse support for development. Keep the core game offline-capable. Verify mobile exports where the necessary platform tooling is available and document a reproducible launch and export path.

## Plan first in Claude Code

I’ll start on a higher-capability Claude model, such as Opus, and may switch to a more economical model, such as Sonnet, to conserve usage. Use the opening session for decisions that would be expensive to undo and for implementation that needs the most reasoning or visual judgment. I’ll choose when to switch models.

Read the attachments and repository, inspect the concept pages as images, and draft a short, actionable plan. Establish the existing project state, what belongs in this release, the order and dependencies, and how each milestone will be verified. Resolve these questions before broad production work:

- How will one combat simulation handle same-tick freeze, deaths, splits, gate leaks, wave settlement, and two-board duel outcomes? Where do map data, content definitions, match state, and saved player progress live?
- What is the mobile rendering and asset pipeline? Which reference pages set the camera, UI, silhouettes, and palette? How will the level route, pads, overlays, sprites, and touch coordinates stay aligned across viewport sizes?
- What is the smallest playable sequence that proves combat, the economy, and the art direction together? What can fail, what proof would catch it, and which tasks become safe to hand off once that sequence works?

If I start in Plan Mode, present the plan there and follow the session’s approval rules. Once editing is enabled, save the agreed plan in `SPECIMEN_ZERO_HANDOFF.md` and start the first milestone. Give each milestone a concrete pass condition.

## Implement the expensive work early

1. **Prove the game end to end on Specimen Bay.** Build the shared simulation, editable content definitions, snapshot/save boundaries, input and camera, and live HUD. Bring the Command Deck and live match to the visual quality of the references now. Establish the asset look with reusable lane and pad art, the three tower silhouettes, a Splitjaw and its offspring, the Breach Titan, and the freeze and core-open effects. Finish one real eight-wave solo match with both outcomes, placement and upgrades, payouts and contracts, saved results, and a reproducible failed-wave replay. This is a working game milestone, including touch validation and a screenshot comparison.
2. **Prove the complex duel rules in the opening model budget.** Reuse the solo simulation for two boards. Implement a local bot, the opponent preview, separate player wallets, send costs and cooldowns, incoming warnings, shared wave settlement, same-tick outcomes, and one-action rematch. Label the mode **Vs Bot**. Test a late send and a simultaneous outcome. Favor this work and the visual foundation over extra mission count or cosmetic variants during the higher-capability session.
3. **Finish the release with the proven patterns.** Extend the campaign to Specimen Bay, Hydroponics, and Exterior Array, targeting three authored missions per sector. Finish the sector chart, loadout, Specimen Log, Test Bay presets, debrief, persistent stars, and cosmetic mastery. Integrate content, complete consistent responsive styling, run regression checks, and verify exports where platform tools are available. Private online lobbies belong to a follow-up unless the project already has a working multiplayer foundation.

Treat the attached brief as the authority for gameplay values, branches, special cases, and progression. Keep salvage and battery merging outside the main release. Build with stable content IDs so missions, bosses, creatures, and towers can expand without changing the core rules.

## Leave a runnable handoff for the next Claude session

Keep `SPECIMEN_ZERO_HANDOFF.md` current after each milestone, especially if a switch is approaching. Record the working state, relevant paths and entry points, decisions and their reasons, reference pages, reproducible launch and test commands, what actually passed, open issues, and the next two or three concrete tasks with acceptance checks. Mention the latest commit if one exists. Record outstanding high-effort items honestly and leave the build runnable at each checkpoint.

When I resume on a different Claude model or after a context reset, start with the handoff and the code and reference pages it cites. Run the baseline checks, then pick up the next unfinished task. Reuse the proven simulation, art and UI patterns. Change established decisions only to fix a concrete issue or meet a requirement. Give priority to repeatable work such as mission definitions, asset integration, screen variants, progression wiring, and regression fixes.

## Make the visuals feel authored

Stay close to the art book's **industrial orbital quarantine station**. Match its overhead three-quarter camera, proportions, angular construction, cel-shaded silhouettes, and clean mobile HUD. Use navy and steel for the facility, a pale route as the clearest shape on the board, cyan for player actions, amber for incoming threats, and violet with lime accents on the creatures. Keep the mood tense and readable like a finished arcade sci-fi game.

- **Command Deck.** Use the observation window and Splitjaw behind reinforced glass as the main visual. Preserve the clear hierarchy between Containment, Duel, and Test Bay. Put supporting navigation where it can be reached without crowding the three actions.
- **In a match.** Keep the route and gate visible, including when a tower, upgrade, or send is selected. Use the top strip for wave, lives, and credits, three build cards along the bottom, and the right rail for contextual actions. Render the path, pads, towers, enemies, and HUD as independently working game elements. Build any minimap from the live route and game state.
- **Make each role recognizable at phone size.** Cryo has one broad nozzle and coolant canister. Bolt has a low barrel cluster. Mortar has an upright tube. The Splitjaw has two lime ridges, the Hull Crawler has a broad armored shell, and the Titan has a visible amber core opening. Develop sprites and effects as a coherent set with consistent scale, angle, edges, shading, and shadows. Generated art can support individual assets when available. Curate the final set and correct inconsistent silhouettes, lighting, details, or text.
- **Give actions specific motion and sound.** Build placement should snap cleanly to a pad. Give Cryo a short hiss and crisp ice shell, the frozen finish a quick visual payoff, and the Titan a distinct core-open cue. Keep motion and effects brief enough to preserve combat readability. Add sound and effects controls, and provide a reduced-flash option.
- **Keep the interface specific to the game.** Use compact, purposeful in-world copy and the composition of the matching reference. Use one display typeface for headings, one legible UI typeface for controls, and consistent spacing across screens. Every label, card, icon, and animation should help the player read a threat, make a decision, navigate, or see progress. Use understated material detail and save stronger glow for gameplay feedback. Give the campaign arenas distinct lighting and backgrounds while keeping shared controls consistent.

Establish the Command Deck and live-match visual style early. Carry that style through the sector chart, loadout, contracts, upgrades, boss, duel, Specimen Log, Test Bay, debrief, and mastery. Keep interactive labels and panels in live UI. Reserve baked illustrations for scenery, portraits, and other static artwork.

## Verify before handing it back

- **Play a full solo run through wave 8** from the normal entry point. Verify a win, a loss, retry, mission unlocks, persistent progress after relaunch, and a Test Bay retry that leaves the real save untouched.
- **Verify the economy with specific cases.** Start with 240 credits and deploy Cryo and Bolt for 220, leaving 20. Two wave payouts bring it to 180. After wave 3, the unspent balance is 260 without a contract payout or 290 with one. Verify that insufficient funds, occupied pads, and repeated taps cannot spend twice or leave state halfway updated.
- **Test the combat and duel cases.** Check Splitjaw defeat while frozen versus slowed, core-open damage and leak behavior, zero-life outcomes and draws, send charges and cooldowns, and an accepted late send settling before the next wave. Verify that rival-sent creatures cannot satisfy a contract.
- **Review actual screenshots against the PDF.** Compare at the same scale and rework the largest mismatches in camera, composition, palette, silhouettes, and control placement. Capture and review at least the menu, normal combat, upgrades, boss wave, and two of the progression or practice screens. Record screenshot paths and matching reference pages in the handoff.
- **Exercise touch layout on compact and wide landscape viewports.** Cover safe areas, readable text, reachable buttons, placement near the viewport edges, and a clear battlefield when contextual panels open. Test the densest wave for smooth input and report the devices or viewport sizes actually used.

Deliver the runnable game and concise instructions to launch, test, and export it. Report what you implemented, which build and playtest checks passed, and any platform exports or real-device checks still pending. Work through the phases in the current session and bring each implemented feature through its normal gameplay entry point.
