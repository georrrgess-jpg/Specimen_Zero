# Music Manifest (AUDIO)

Generator: Higgsfield `elevenlabs_music_v2_5` (instrumental, `force_instrumental: true`, 75 s each, 1 variation).
Credits: 10.9 each, **32.7 total** (3 generations, no retries). Raw 75 s MP3 downloads are not kept in the repo.
Licence: generated for this project via the project owner's Higgsfield account; no third-party samples or
stock tracks. Check Higgsfield's current terms for the plan used before a commercial release.

Sound effects are **not** files: they are synthesised live in `src/render/audio.js` (no licence concerns).

## Processing (reproducible)

1. Decode the 75 s MP3 to float PCM, find the steady-energy region (drops the generated fade-in / fade-out,
   0.25 s RMS windows >= 80% of the median, plus 0.5 s margin).
2. Make a seamless loop: the last 3.0 s of that region are crossfaded (equal-power) onto its first 3.0 s and
   removed from the end, so the loop point is sample-continuous (end-to-start step < 0.02 full scale,
   1 s RMS across the seam within ~15%).
3. Loudness-normalised to -18 LUFS integrated, -2 dBTP (headroom for SFX; `music.js` scales by the music volume).
4. Encoded to Ogg Vorbis (`-q:a 2`) and MP3 (96 kbps). Ogg is preferred at runtime (gapless), MP3 is the fallback.

| File | Mood / prompt (abridged) | Loop length | Ogg | MP3 |
|---|---|---|---|---|
| `menu` | Tense, atmospheric sci-fi quarantine-station ambience: slow ~70 BPM sub-bass pulse, cold evolving pads, distant metallic hums, sparse eerie bell tones, no drums, steady energy, no build/ending | 64.75 s | 548 KB | 778 KB |
| `battle` | Driving industrial synth pulse, mid tempo ~110 BPM, steady analog bass arpeggio, tight understated percussion, dark cold stabs, uncluttered mid-range for SFX, no build-ups/breakdowns/ending | 71.0 s | 819 KB | 853 KB |
| `boss` | Heavy boss variant: ominous and powerful ~120 BPM, distorted industrial bass pulse, pounding low percussion, dissonant brass-like synth drones, constant energy, no intro/ending | 65.25 s | 820 KB | 784 KB |

Full prompts are in the generation history of the Higgsfield account (jobs `3898ae62-...` menu,
`b9e8b1ae-...` battle, `5fbc1b0f-...` boss).

## Runtime

`src/render/music.js` (`MusicPlayer`) decodes a loop into an `AudioBuffer`, plays it with `loop = true`
through the existing music bus and crossfades (1.6 s) between moods. If a file is missing the procedural drone in
`audio.js` stays the fallback. See `docs/EXPORT.md` / README for the three UI calls.
