# FIT CHECK — handoff context

> Paste this file as the first message of a new session and attach the latest project zip.

## 0. Working with the user
- User: 이준 (Korean). **Talk to him in Korean. Every deliverable is in English**: game UI, code comments, docs, catalog data, Devpost copy, Studio UI.
- Be direct, no hedging. **Never bring up time or deadline pressure** (he explicitly forbade it).
- He reports bugs in a few words with no screenshot ("다 바뀜" = "everything changes", "슬롭티 남" = "still looks like AI slop"). **Reproduce it yourself in the actual screen he is using, find the cause, fix it, and prove it with a screenshot.** Do not declare "the data is fine" — that missed the real bug twice (a bottom visually covering the top in 3D; the Studio preview resetting the outfit).
- Deliver each round as a project zip plus the single-file Studio HTML.

## 1. What this is
- Entry for **Reddit's Game of the Day Hackathon** (Devpost). Deadline 2026-12-08 18:00 PST.
- Game: **FIT CHECK**, Devvit Web app `fitcheck-daily`.
- Loop: each day has one situation (e.g. "2 AM. Your ex just texted “u up?”" + twist). Players get 180 seconds to dress a 2–3-heads-tall chibi 3D character (clothes, hair, makeup, accessories) and post **one outfit photo** as a Reddit comment. Winner = most upvoted comment; next day the winner gets flair and an announcement.
- Decisions the user made: chibi 3D; situation + absurd humor; photo only (no comic outcome); no budget limit; separate Girl/Guy characters, each with its own saved outfit; men's/women's clothing sections with cross-wearing allowed; everything editable by the user (Studio).

## 2. Run / test
```
npm install
npm run dev          # devvit playtest (real Reddit)
npm run build        # vite build
npx tsc --build && npm run lint
npm run studio:dev   # editor at http://localhost:5310
npm run studio       # single-file build to studio/index.html
node tools/build-icons.mjs [chrome-path]   # re-render tile thumbnails → public/icons.webp + src/shared/icons.json
                     # rerun after changing catalog items, hair, faces or the drawing style
```
Local mock (whole flow without Reddit):
```
npx esbuild .harness/dev.ts --bundle --platform=node --format=esm \
  --alias:@devvit/web/server=./.harness/mock-server.ts --outfile=.harness/dev.mjs --packages=external
node .harness/dev.mjs        # :5199; POST /ctl {shift, day, user, reset} controls time and user
```
- WebGL screenshots: Playwright chromium with `--use-gl=swiftshader --enable-webgl --ignore-gpu-blocklist`.
- `.harness/snap.ts` → `window.snap(...)`, `window.snapLook(look)`; `.harness/sheet.ts` → renders all 300 items (`one(id, 'f'|'m')`); `.harness/doll-test.ts` → fixed 8-outfit grid.
- **After any change**: render the full 300-item sheet for both bodies and look at it, then run the game flow (top → bottom → outer → several accessories → switch body → reload) and the Studio flow (pick items across categories; nothing else should undress).

## 3. Layout
```
devvit.json                 permissions (redis, reddit SUBMIT_COMMENT asUser, media), cron daily-post "5 0 * * *", entrypoints splash/game
src/shared/catalog.json     300 items, 50 per category (Tops, Bottoms, Dresses & Sets, Outerwear, Shoes, Accessories)
                            fields: id, category, name_en, features, base, params, gender (f|m|u), coins
src/shared/style.json       drawing-style knobs (headScale, headY, bodyWiden, legLength, outline, lineWidth, lineStrength, wobble, paper, folds, toonBands, rim, eyeSize, eyeColor, lashes, blushStrength, bounce, shadowTint, skins[], backdrops[])
src/shared/situations.json  30 daily situations {title, twist}; order = day order
src/shared/wardrobe.ts      ItemDef, Garment{id,color,pattern,pcolor,zip?}, Look{body?,…,top,bottom,dress,outer,shoes,acc[]}, Wardrobe{body, looks:{f,m}, at}
                            validateLook / validateWardrobe, fitsBody, accGroup (same-group accessories replace each other), HAIR_FOR, setCatalog/setSituations (Studio live edit)
src/client/three/doll.ts    the whole 3D renderer (section 4)
src/client/three/ink.ts     screen-space ink-line post pass
src/client/game.tsx         game UI (edit → confirm → runway); tabs face, hair, top, bottom, dress, outer, shoes, acc, bg
src/client/splash.tsx       feed card (pre-rendered public/mannequin.jpg)
src/client/studio/          editor (Items / Drawing style / Situations, live 3D preview with accumulated outfit, JSON export)
src/server/core/game.ts     submitFit (media.upload → comment as the user, falls back to app), refreshScores (comment score, 45 s throttle), resolveDay, readDraft/saveDraft
src/server/routes/api.ts    GET /api/splash, /api/init (includes draft), /api/runway; POST /api/submit, /api/draft
```
Redis keys: `fc:{day}:entries|scores|refreshed|winner|lock`, `fc:user:{u}`, `fc:wins`, `fc:posted:{day}`, `fc:draft:{u}` (30-day TTL).

## 4. 3D pipeline (doll.ts)
- three.js 0.187. Garments are modeled at **adult proportions**, then `chibify()` remaps vertex Y piecewise (ADULT_Y → CHIBI_Y) and widens x/z. The head group is scaled by `STYLE.headScale`, centered at `STYLE.headY`.
- Bodies: `TORSO_F` / `TORSO_M` profiles (male: no waist pinch, broader shoulders). `setBody()` runs at the start of setLook and switches `torsoR()`, `SHOULDER()`, `WRIST()`, `HIP()`.
- Garments: LatheGeometry shells (**points must go in increasing y or normals flip and the piece renders black**), sleeves/legs via `limb()`, patterns via CanvasTexture.
- Layering: bottoms first → tops always over bottoms (the bottom's waist is capped at the top's hem + 0.06) → outerwear sits at `max(fit, 0.085) + 0.055`, **open front by default**, closed when `Garment.zip` is true. Capes/ponchos are always closed.
- Shading: 2-band MeshToonMaterial (`toonBands`); faces use a separate near-flat gradient (no diagonal terminator across cheeks). Lights: one Ambient + one side Directional only — Hemisphere/back lights bring back the airbrushed slop look. No Phong gloss.
- Lines: (1) inverted-hull silhouettes (`addOutlines`, `STYLE.outline`); (2) `ink.ts` post pass — color RT (MSAA 4) + normal/depth RT, draws ink at depth jumps and sharp normal changes, then an FXAA pass. Transparent, BackSide and `userData.noInk` meshes are skipped in the normal pass. Line width is in CSS px (multiplied by the pixel ratio).
- Hand-drawn look (v12, option c): `STYLE.wobble` jitters/swells the ink lines with screen-space noise; `STYLE.paper` prints paper grain on the figure (shader) and on the backdrop (`paperGrain()` PNG as the canvas CSS background, and in the snapshot); `STYLE.folds` multiplies a tile of tapered crease strokes (`foldTexture()`) into garment materials (not shoes/accessories/knit) via `addRim(m, folds)`.
- Patterns: stripes/check/zigzag repeat ×0.6 (bolder, no moiré in thumbnails); pattern textures use anisotropy (max 8) + mipmaps.
- The chibi head covers the real neckline, so necklaces and scarves hang on the upper chest (adult y ≈ 2.5).
- Snapshot: rendered 2× supersampled (1200×1800, pixel ratio 2) + FXAA, downscaled with high-quality smoothing to 600×900, + 160 px caption band → JPEG → server media.upload → comment image.

- Character details (v13): anime hair shine (broken light band on the hair cap, `shine()` in addHair), blush hatching, a small nose.
- Game UI (v13): every item/hair/expression/brow tile shows a rendered thumbnail from the sprite (`iconStyle()` in game.tsx; Studio-added items without one fall back to text tiles); tabs are a 5×2 grid so all ten are visible; the item panel grows to 32vh. All text is English; Korean name/feature fields were removed from the catalog, types and Studio.

## 5. Bugs already fixed (don't regress)
| Symptom | Cause | Fix |
|---|---|---|
| Changing the bottom changed the top | High-waisted bottoms drew over the top | Tops always over bottoms; bottom waist capped |
| Adding outerwear "changed everything" | Closed jacket hid the whole top; hoodie pocket poked through | Open front by default + zip toggle; larger outer offset |
| Studio: picking an item undressed the rest | Preview was "default look + one selected item" | Accumulated outfit (`fitcheck-studio-outfit`), Wearing chips |
| Character looked chopped into pieces | Hull lines missing on open shells/hair; floating hem rings | Screen-space ink lines; rings removed |
| Glass-ball heads | Hemisphere + rim + Phong | Flat cel lighting |
| Accessories "not showing" | Big head hid necklaces/scarves | Moved onto the chest |
| Outfit lost in the Reddit app (suspected) | Webview may wipe localStorage | Server copy via /api/draft; newest `at` wins |
| Headband stuck up like a mohawk arc | Torus rotated front-to-back | Ear-to-ear arc tilted back over the hair |
| Bow / claw clip / scrunchie invisible from the front | Placed on the back of the head | Bow + claw on the side; scrunchie on the bun, else on the wrist |
| Cap brim read as a thin line; fringe poked through hats | Flat 0.02 brim, fringe above crown edge | Thick curved bill tipped down; fringe tucks under any hat; hats scale up over big curls |
| Bob sides looked like slabs | Smooth lathe walls | Strand grooves, scalloped ends, loose cheek locks |
| Jagged ink lines in posted images | 1× render, binary edge test | 2× supersample + FXAA |
| Eyes/lashes cut in half, smug eyelid boxes, crying mouth missing | Face features were flat planes aimed by a rough `lookAt`, so they tilted into the head and each other | `onFace()` drapes every vertex onto the head ellipsoid (`faceZ`) + polygonOffset; smug eye redrawn as a half circle |
| Soft, upscaled lines on phones | Pixel ratio capped at 2 | `resize()` renders at the device ratio up to 3 (≤ 2.6 MP); wobble default 0.6 |
| Picking a top/bottom while wearing a dress left the doll half-dressed | The dress had nulled both halves | `GarmentPanel.set` restores the missing half from `defaultLook`; removing a dress restores both |
| Old saved Studio style lacked new knobs | load() replaced style wholesale | Saved style merged over defaults |

## 6. Open work (priority order)
1. **Slop look**: the user chose (c) (a was ruled out: 40–80 h of modelling for a beginner). v12 added wobble/paper/folds; tune the knobs in Studio → Drawing style if he still finds it slop-like. Possible next steps: hatching in the shadow band, per-garment fold placement (currently one shared crease tile in each garment's UVs).
2. ~~Sharper images~~ done in v12 (2× supersample + FXAA).
3. ~~Moiré~~ done in v12 (bolder repeats + anisotropy).
4. ~~Cap brim / hair accessories / bob~~ done in v12. The claw clip is still small; on a wolf cut a few fringe tips can touch the cap brim.
5. No men-only items yet (men's section = 172 unisex). Add `gender: 'm'` items if wanted.
6. Before submitting: `npm run deploy`, Devpost page (video, screenshots, write-up), verify cron, comment posting and upvote tally on a real subreddit.

## 7. Techniques for crisper lines
- Supersampling: render the snapshot with `renderer.setPixelRatio(2)` at 1200×1800 and downscale to 600×900 (cheapest, biggest win).
- `postprocessing` (pmndrs): SMAA/FXAA, edge detection, Outline. Or three's built-ins: `three/addons/postprocessing/SMAAPass.js`, `OutlinePass.js`.
- `three/addons/effects/OutlineEffect.js` — standard hull outlines.
- Blender route: Grease Pencil **Line Art** modifier to bake hand-drawn-looking lines, or Freestyle for a separate 2D line layer.

## v15: 180-second round
- Flow: intro (theme + 3:00 + Start) → edit with a countdown in the header (yellow ≤30 s, red pulsing ≤10 s) → post early when the rules are met, or at 0:00 the outfit is snapshotted and goes to the post screen with no "Keep styling" → runway.
- Server: `POST /api/start` stores the start in `fc:{day}:start` (hSetNX, so reloads and other devices can't reset it); `/api/init` returns `startedAt`. `submitFit` requires a start, skips the rule check once 180 s have passed, and stores `secs` (time used) on the entry; the comment caption says "styled in m:ss". Runway tiles show ⏱m:ss.
- `ROUND_SECONDS` and `fmtClock` live in `src/shared/api.ts`.
- The lock at 0:00 is client-side; the server only knows the start time and the time used.
- v15b: situations rewritten as specific, relatable, funny moments (#1 “2 AM. Your ex just texted ‘u up?’”); header says “today’s situation”; titles may contain quotes, so `bare()` strips them before wrapping in quotes (server captions, post fallback, runway header).
- Offline play test: `npm run build && node .harness/play/build-play.mjs` → `play/fitcheck-play.html` (fake /api in localStorage, 8 bot fits recaptioned with the current situation, “↺ new round” button).
- v15c mobile pass (checked at 360×640, 390×844, splash at 360×320 / 390×512): header label hides “· today’s situation” under 420 px, clock never wraps, short buttons (“Start ▸ 3:00”, “Post it ▸”, splash “Play ▸ 3:00”), compact header/tabs/footer under 720 px tall, quoted phrases kept on one line (`keepQuotes`), snapshot caption wraps by measured width, splash mannequin caption repainted (no old situation).
- v15d: runway entries carry `look`; tapping a fit (or “My fit”) opens `FitViewer`, a full-screen live 3D doll that turns slowly and spins 360° by drag, with “Upvote on Reddit”. Entries without outfit data show the photo.
- v15e: stickers removed entirely (tab, panel, decals, raycast pick, `art.ts`, the stale 2D harness files). `validateLook` drops a legacy `stickers` field so old saved outfits still load.
- v15f: after posting, the runway opens straight on your fit in 3D (`justPosted`); a fit with no stored outfit (posted before v15d) falls back to the player's current outfit. Play test bots now get random outfits per round rendered by the real doll, so every runway fit spins in 3D (stock bots.json photos only if WebGL fails).
- v15g: tapping Start resets the wardrobe to `newWardrobe()` (keeping the chosen body) with `at = now`, so every round starts from a fresh avatar and the reset beats the older local/server draft. Mid-round reloads keep the outfit in progress.

## v16: statement clothes and the hair overhaul
- Why: every garment was the same lathe shell, so the wardrobe read as one tee in fifty names. v16 adds pieces with their own silhouette, print or colour story, and renders several catalog params that were stored but never drawn.
- Catalog: 397 items (was 300). New ids are `to51–70`, `bo51–63`, `dr51–64`, `ou51–62`, `sh51–57`, `ac51–81`.
- Signature look: catalog params `c` (colour index), `pc` (accent colour index) and `pattern` give an item its own default look. `signature(item)` in `wardrobe.ts` reads them; the game, Studio, icon builder, sheet harness and play-test bots all apply it. Picking a plain item after a statement piece falls back to the slot's start colour.
- `twoTone` on `ItemDef`: the item uses the accent colour without a pattern, so the game shows an "Accent color" row.
- Patterns: `hearts, stars, leopard, cow, camo, tiedye, argyle` (big motifs scale their repeat by 0.42 in `setLook`'s `mat`).
- Top / outer params (`buildTop`): `print=heart|star|bolt|smile|flame|num|cat|rainbow|skull|flower|sun|moon|cherry|paw|target` (decal draped on the chest), `belly=1`, `block=sleeves|band|hem|yoke|stripes|half`, `neck=sailor|tie|bowtie|ruff`, `sleeve=bishop|kimono`, `shoulder=spike|epaulet`, `fringe=1`, `tails=1`, `cape=long`, `hoodup=cat|fox|bunny|bear|panda|frog|dino|shark|devil|plain`. Old params now drawn: `ruffle`, `wrap`, `corset`, `sheer`, `raglan` / `sleevecolor` (accent sleeves).
- Hoods worn up are built on the head by `buildHood` from `setLook` (outer first, then dress or top). Under a hood the hair is fringe only and hat / hair / tech accessories are skipped.
- Bottoms: `leg=harem|bell`, `patch=1`, `suspenders=1`, `ripped=1`, `cuff=1`; skirts `shape=tutu`, `hem=zig|scallop|grass`. `leg=skin` now clears the leg (it used to z-fight). The seat has its own pattern repeat, shorts repeat less down the leg.
- Dresses: `apron=1`, `tail=cat|fox|bunny|dino|devil`, `neck=` override, `skirt=tutu`; statement params pass through to the bodice.
- Shoes: `ears=bunny|bear|cat`, `wings=1`, `toe=curl`, `pom=1` (built at foot scale, enlarged 1.7× about the toe).
- Accessories: hats `crown, party, cowboy, witch, wizard, tophat, chef, flowercrown, halo, ears (kind=cat|bunny|bear), horns, antenna, propeller`; new bases `back` (`type=wings;kind=angel|bat|butterfly|fairy`, `type=cape`, `type=tail;kind=…`), `neck` (`bowtie`, `tie`), `held` (`balloon, wand, lollipop, teddy`); eyewear `heart, star, 3d`. `accGroup`: one hat, one back piece, one tail, one neck piece, one held prop.
- Shared helpers in `doll.ts`: `tubeGeo` (tapered tube on a curve), `drape` (lay a flat grid on the torso front / back; the shape must be subdivided, see `ribbon`), `decal` + `printTexture`, `addTail`, `buildHood`, `twoSided`.
- Hair: 24 styles (was 12). New: `h_twin, h_spacebuns, h_wavy, h_hime, h_halfup, h_sidepony, h_afro, h_bowl, h_spiky, h_pomp, h_mohawk, h_bald`. `addHair` has a strand toolkit: `strand` (tubeGeo), `curtain` (grooved, scalloped back hair), `bangs`, `tie`, `nape` (covers the back of the skull; every cap-based style calls it, which fixes the bare nape on updos and short cuts). Reworked: long, ponytail, bun, pixie, braids, wolf, bob, curls. `HAT_COVERS` lists hats that hide top volume (buns, spikes, quiff).
- `snapshot(caption, yaw?)` takes an optional yaw for side / back test renders.
- Icons: `.harness/icons.ts` has crops for hoods, tall hats, wings, tails, props, statement shoes. Re-run `node tools/build-icons.mjs <chrome>` after any catalog or hair change (434 tiles).
- Verified: tsc + lint clean, full item sheet for both bodies, game flow on the mock server (Start, hair, new pieces, post, runway), Studio flow, offline play page, 0 console errors.

## v17: hoodies
- Hoodies now read as hoodies from the front: for `neck=hood` / `collar=hood` (hood down) `buildTop` adds a rolled hood edge as a U on the upper chest plus two drawstrings with tips (open zip hoodies: strings only, on the zip edges). With a chest `print`, the print sits lower/smaller and the strings are shorter.
- 10 new hoodies: `to71` Graphic (smiley), `to72` Color-block, `to73` Long, `to74` Striped, `to75` Tie-dye, `to76` Hood-up (`hoodup=plain`), `to77` Flame, `to78` Heart, `to79` Varsity, `ou63` Color-block zip hoodie. Catalog 407 items; icons rebuilt (444 tiles).

## v18: hoodie shape fix
- The v17 hood-down look (a U-shaped rim on the chest) read as a mouth, zip-hoodie strings floated on the tee underneath, and the kangaroo pocket was a flat box that bridged the gap of an open jacket.
- Hood down (`neck=hood` / `collar=hood`, no `hoodup`) in `buildTop`: a thick collar ring around the neck, two tapered tubes that meet in a V on the chest (skipped when the jacket is open), the empty hood slumped on the upper back, drawstrings from the V. Open jackets carry the strings on their own front edges (`edgeX` / `edgeZ` follow the 0.85 rad opening).
- Kangaroo pocket: a draped pouch with slanted sides, slightly darker than the body; an open jacket gets one half per side.
- Icons rebuilt (444 tiles). Verified with a hoodie sheet for both bodies, the play page flow and the Studio flow, 0 console errors.

## v19: hatching, per-garment folds, men's items, hat/hair fixes
- Shadow hatching (`STYLE.hatch`, default 0.65, Studio → Drawing style → "Shadow hatching"): diagonal pen strokes in screen space wherever the key light doesn't reach (`dot(normal, key) < 0`), plus a cross layer in the core shadow. Injected in `addRim` (`HATCH_GLSL`) with shared uniforms `hatchU`; spacing is 4.5 CSS px × the renderer pixel ratio (`syncHatch()` runs before every render and the snapshot). The head opts out (`userData.noHatch`) so cheeks stay clean.
- Fold lines differ per garment: `foldOffset(m)` hashes the material colour/map into a stable UV shift and horizontal repeat (2.5–4), so a top and a skirt no longer share crease positions. Never random, so re-dressing doesn't make folds jump.
- Men's section: 32 `gender: 'm'` items (`to80–85`, `bo64–68`, `dr65–69`, `ou64–68`, `sh58–62`, `ac82–87`), all built from existing params. Catalog 439 items; icons rebuilt (476 tiles).
- Claw clip 1.6× larger and turned toward the camera. Wolf cut under a hat: the top flick layer starts below the brim (y0 0 instead of 0.12, shorter), so no tips poke through caps/beanies from the side.
- Situations: replaced with the user's 30 new everyday-US moments (English only). Many have no twist; the game, splash and post title hide an empty twist.
- Verified: tsc + lint clean, new-item sheet (male body), hat × wolf cut at 3 angles, claw clip on 3 hairstyles, play page flow at 390×844 (Guy → men's top/bottom/outer/shoes/acc, hair, switch body, reload keeps the outfit), Studio flow across 5 categories, 0 console errors.
- Round music (`src/client/bgm.ts`): Web Audio, no audio files. Two loops pre-rendered with an OfflineAudioContext (a plain groove: kick on every beat, offbeat hats, one-note A bass at 118 BPM; the same at 164 BPM with 16th hats). On play everything is scheduled on the audio clock up front: slow loop until 0:30, fast loop until 0:00, a tick every second from 0:10 (higher for the last 3), buzzer at 0:00. Nothing runs on a JS timer, so tab switches and other main-thread work can't stall it (v19's first timer-based scheduler dropped out on phones when changing tabs). `unlock()` runs in the Start tap; every tap in the editor re-arms it (mid-round reload, phone-suspended audio). Plays only while the editor is open; "♪ on / ♪ off" pill top-right of the stage, saved in localStorage `fitcheck-mute`.

## v20: points (coins) and animal characters
- Asked for: v19 exactly as it was, plus the coins and animal characters from the parallel GitHub build (Jeonsubb/fitcheck-daily). Coins buy **animal characters only**; every clothing item stays free. A first v20 also moved the repo's left tool rail into the editor; the user dropped that, so the v19 layout is unchanged except for a 10th tab, **Character**, placed first (order: Character, Face, Hair, Tops, Bottoms, Dresses, Outer, Shoes, Accessories, Backdrop) and open when the editor starts. The GitHub build's Reddit extras (pinned comment, flair + streak, avatar, Join, the real-Reddit fixes) were not ported: the user decides after reviewing v20.
- **Animals** (`wardrobe.ts`): `Species`, `SPECIES` (human free; cat 120, dog 120, bunny 150, bear 200, frog 200, fox 250, panda 300, gorilla 400), `Look.species?`, `speciesOf`, `isAnimal`, `skinOf` (skin tone, or fur color for animals: `look.skin` indexes `furs`), `lockedSpecies(look, owned)`. `validateLook` checks `skin` against the species' fur list.
- **Doll** (`doll.ts`): `addAnimalEars`, `addAnimalTail` (named so it doesn't clash with the v16 garment `addTail`), muzzle / panda patches / gorilla face drawn with `onFace` ring discs before the eyes, animal noses + whiskers, panda's dark limbs via `addBody(…, limbs)`. Animals skip `addHair`; hats and hoods still go on (they cover cat/fox ears; bunny ears poke through caps).
- **Coins** (server `game.ts`): Redis `fc:wallet:{u}` (coins, welcomed, lastReward), `fc:owned:{u}` (animal ids), `fc:{day}:rewards` (paid users, makes payout idempotent). New players get 100 (`WELCOME_COINS`). `resolveDay` → `payRunway` pays every fit by final rank (`rewardFor`: 300 / 200 / 150 / 80 for 4th–10th / 30). `buySpecies` takes coins with `hIncrBy` and refunds if the balance went negative. `submitFit` rejects an animal the player hasn't bought.
- **API**: `/api/init` returns `wallet`; `POST /api/buy {species}`; `POST /api/reward-seen`.
- **UI** (`game.tsx`): coin chip in the header and on the intro (the intro also explains payouts); Character tab = grid with prices (`public/species.webp`, rendered by `tools/build-icons.mjs` via `window.buildSpecies()` in `.harness/icons.ts`); picking an unbought animal is a free try-on with a "Trying on: Fox · Buy 250" bar on the stage, and Post is blocked until it's bought. If the clock hits 0:00 during a try-on, the fit posts as the human. Face → Skin becomes Fur for animals. A payout card (`RewardCard`) shows once after a runway closes. The chosen character carries over to the next round's fresh avatar.
- Mock fix: `.harness/mock-server.ts` `zRange` now treats a negative stop like Redis (`0, -1` = everything).
- Play test: starts with 300 coins and a sample payout card; "↺ new round" pays you by rank like the scheduler.
- Verified: tsc + lint clean (only the old Studio fast-refresh warnings); species sprite; animal + hat/hood renders; game flow on the play page (payout card → Start → Character → try Fox → Buy → Face fur → Tops → post → 3D runway); server flow on the mock (welcome coins, buy refused without coins, unbought animal refused on submit, payout by rank for player and bots, buy, idempotent re-buy, reward-seen); Studio loads with 0 console errors.

## v20b: tap lag fix
- **Shader recompiles on every tap.** `setLook` disposed the old figure before the new one was drawn, so every shader program dropped to zero users, three.js deleted it and recompiled all of them on the next frame. The old figure now goes to `trash` and is freed right after the next `ink.render` (`emptyTrash`). Measured in the play page (headless, software GL): item / face tap 350–400 ms → 120–160 ms, with `getProgramInfoLog` gone from the profile.
- **Pattern textures re-uploaded on every tap.** `toon()` cloned the pattern texture for each material (new GPU upload + mipmaps, never freed). Clones are now cached per pattern + repeat (`repeatCache`).
- **Tab switches.** Every tile set `background-image: url(/icons.webp)` inline; the sprite URL now lives once in `index.css` (`.tile.pic .ic`, `.tile.char .ic`) and the inline style only carries size/position. In the single-file play build this was a 0.8 MB data URL parsed per tile: tab switch 650–750 ms → ~100 ms. `build-play.mjs` inlines the sprites into the stylesheet instead.
- Not changed: the editor still renders at the device pixel ratio up to 3 (≤ 2.6 MP, from v12's "soft lines on phones" fix) with MSAA + ink + FXAA passes every frame. If low-end phones still struggle, capping the live view at 2× (the posted image is supersampled separately) is the next lever.

## v20c: fewer draw calls, unit tests, on GitHub main
- **Draw calls.** An outfit is hundreds of small meshes (buttons, bands, fringe strands, each with its ink hull), each drawn in all three passes. `mergeByMaterial(figure)` (end of `setLook`, after `addOutlines`) bakes meshes that share a material, attribute layout, render order and `noInk` flag into one geometry. Mirrored meshes (negative determinant) are skipped. Draw calls per frame with an outer on: median ~207 → ~77 (fringe suede jacket 293 → 163). A 68-outer × 2-angle render comparison showed no visible change (only crease order on two layered coats).
- **Coin rules moved to `src/shared/economy.ts`** (no JSON imports) and re-exported from `wardrobe.ts`; `src/shared/economy.test.ts` runs with `npm run test:unit` (node type stripping). Test files are excluded from tsconfig and eslint, like the GitHub build did.
- Devvit packages at 0.15.7 (the dependabot bump that was merged on GitHub).
- **Repository**: v20 now lives on `main` of github.com/Jeonsubb/fitcheck-daily as one commit on top of the parallel build's history (so its work stays recoverable with git). That build's features not in v20 (magazine UI, item unlocks, community prints, pinned comment, flair + streak, Join, avatar) are only in the history.

## v20d: real-Reddit regressions fixed

Four bugs found in real-Reddit testing of v20, fixed with the repo's earlier fixes where they applied:

- **Player name in the comment.** The caption now reads `Fit Check #N · “situation” · styled by u/<player> in m:ss`. Until the app version is approved, Reddit posts `runAs: 'USER'` comments as the app account, so the name has to be in the text. `postedAs` turns to `app` when the returned comment's author isn't the player.
- **Deleted comments leave the runway.** `fc:fit-by-comment` maps comment id → `day:user`. `forgetFit` drops the score and entry; it runs from the new `onCommentDelete` trigger (`/internal/triggers/on-comment-delete`) and from `refreshScores` when a comment comes back removed or spam.
- **Animal bought once, even on double taps.** `buySpecies` claims the animal with `hSetNX` before spending, then refunds and unclaims if the balance went negative.
- **Situation title fits 390px.** `keepQuotes` only glues short quotes (≤20 chars) onto one line; `.theme` has `overflow-wrap: anywhere` as a backstop. Checked all 30 situations on the cover (390×512) and the start screen (390×844): no overflow.

`.harness/play/splash-play.ts` renders the cover offline; `#day=N` picks the situation.

## v20 + magazine look (Jeonsubb, 2026-12-08)
- **Skin, not a rewrite.** `src/client/magazine.css` is imported after `index.css` in `game.tsx` and `splash.tsx` and only restyles existing v20 classes (plus a few new ones). Delete that import to get the v19/v20 look back. Fonts are bundled in `public/fonts` (Anton, Archivo; SIL OFL), one accent colour `--red`.
- **Editor layout.** The 10-tab grid is replaced by four tools on the left of the stage (`GROUPS` in `game.tsx`: Who = Character + Backdrop, Face = Face + Hair, Wear = the six clothing tabs, Prints) and a `.sheet` with a `.rail` of that tool's tabs above the panel. `TABS` still lists every tab (labels come from it). On screens under 680 px tall the tools stack 2×2.
- **Garment panel order.** Pieces first as one swipeable row (`.grid.hrow`), then colour / pattern / worn-open options for the piece you're wearing (they used to sit above the list and pushed it off short screens).
- **Feed card.** `splash.tsx` is a magazine cover: the leader (or yesterday's winner) under a FIT CHECK masthead, the situation as the cover line, fit count and time left. `/api/splash` adds `topName`, `topScore`, `winnerScore`, `closed`.
- **Runway.** The leader's card spans the row with the name, time, upvotes and their line; the payout card (`RewardCard`) is dark with a big rank and the coin amount.
## v20 + prints (community prints)
- **What**: players draw a 12×12 pixel print (Prints tab), publish it (3 a day, name 2–24 chars), and anyone can wear it on a garment that takes a pattern (Pattern → "community print", or tap a print in the Prints tab gallery with an "on Top / Dress / Outer / Bottom" target). Clothes stay free. The maker earns `ROYALTY` (5) coins the first time each *other* player posts a fit wearing it that day; their own fits earn nothing. Every wear adds to the print's `uses` and its "Most worn" rank.
- **Rules** (`src/shared/economy.ts`, tested in `economy.test.ts`): `PRINT_SIZE`, `PRINT_CHARS` ('.' = see-through, '0'–'z' = `COLORS` index), `ArtDef`, `isArtId`, `validPx(px, colors)`, `cleanArtName`, `MAX_PRINTS_PER_DAY`, `ROYALTY`.
- **Look data** (`wardrobe.ts`): `Pattern` includes `'print'` (not in `PATTERNS`, so the normal chips and the Studio don't list it); `Garment.art` holds the print id; `validGarment` accepts `pattern:'print'` only with a valid id. Client registry `ARTS` + `addArts`, and `artsIn(look)`.
- **Doll**: `artTexture(artId, bg)` in `doll.ts` (named so it doesn't clash with the v16 chest-decal `printTexture`) tiles the print over the garment color with nearest-neighbour pixels; cached in `patternCache` by id + color, so `toon()`'s `repeatCache` reuses it. A print not loaded yet draws as the plain garment color; the editor redraws when prints arrive (`useArtsVersion`).
- **Server** (`core/game.ts`): Redis `fc:art:{id}` (JSON), `fc:arts:top` (by uses), `fc:arts:new`, `fc:arts:by:{u}`, `fc:{day}:artcount`, `fc:{day}:royalty` (`{print}:{wearer}`). `createArt`, `readArts`, `readArtsById`, `payRoyalties` (called from `submitFit`). `submitFit` rejects a look wearing a print that no longer exists.
- **API**: `GET /api/arts` → `{top, fresh, mine}`; `POST /api/art {name, px}` → `{art}`. `/api/init` and `/api/runway` include `arts` (prints worn by the runway fits, the player's fit and drafts) so the 3D viewer and the editor can draw them.
- **Client** (`game.tsx`): Tab id `'prints'` (label "Prints"); `PrintsPanel`, `ArtGallery`, `PrintPicker`, `printUrl`, `loadArts`, `addArtsNow` live at the end of the file. CSS for them is the last block of `index.css` (`.make-row`, `.pixgrid`, `.make-side`, `.tiled`, `.namebox`, `.artgrid`, `.art`).
- Not done: reporting/removing a print (moderation). Deleting `fc:art:{id}` by hand hides it everywhere and blocks posting fits that wear it.

## Name: T.P.O + one type family (Jeonsubb, 2026-12-08)
- **The game is called T.P.O** (Time · Place · Occasion) everywhere a player sees it: feed-card masthead (with a "Time · Place · Occasion" tagline), header marks, the posted picture's caption, post titles, the pinned runway comment, the winner comment, the comment credit line (`fitCredit`), page titles and the moderator menu item. Internal ids stay as they were: app `fitcheck-daily`, Redis `fc:*` keys, localStorage `fitcheck-*`.
- **Type**: Anton for the masthead, situations, names and numbers; Archivo for everything else, including the players' quoted lines. No serif, no typewriter face. `--ital` in `magazine.css` now points at Anton. The posted picture's caption is drawn with the same two fonts (`snapshot()` in `doll.ts`); `game.tsx` starts loading them on boot so the canvas has them by the time a fit is posted.

## Poses: guy and girl stand differently (Jeonsubb, 2026-12-09)
- `doll.ts`: `WRIST`, `ANKLE` and the new `HEAD_TILT` depend on the body. Guy: feet wide (ankle x 0.205), arms hanging out (wrist x 0.6). Girl: feet together (ankle x 0.108), head tipped 0.13 rad around the neck, hands tucked behind her back (`HANDS_BACK`) unless she holds a bag or a `held` prop, then hands in front at the old spot. Idle: the girl sways side to side (`figure.rotation.z`), the guy only bobs. The snapshot zeroes the sway.
- Every limb, sleeve, trouser leg, shoe, bracelet and held prop is built from these points, so clothes follow. Checked: tees, shirts, jackets, coats, jeans, shorts, skirts, dresses, jumpsuits, boots, tote/mini bags, wand, balloon, teddy, on both bodies.

## Daily colour (Jeonsubb, 2026-12-09)
- Every situation in `src/shared/situations.json` has a `tint` (hex). `Theme.tint` carries it to the client; `src/client/tint.ts` sets `--paper` (tint mixed 45% toward white), `--paper-2` and `--tint` on `<html>`.
- The feed cover background is the tint at full strength; the leading fit sits in a soft radial spotlight of its own backdrop (`.cover .model` mask), and `.cover .bgfill` is hidden.
- A situation without a tint falls back to `DEFAULT_TINT` (#f4f1ea). The Studio keeps the field when it exports, but has no picker for it yet: edit the hex in the JSON.
