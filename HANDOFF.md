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
- Loop: each day has one situation ("First day at your new job." + absurd twist "Your boss is a pigeon."). Players dress a 2–3-heads-tall chibi 3D character (clothes, hair, makeup, accessories, stickers) and post **one outfit photo** as a Reddit comment. Winner = most upvoted comment; next day the winner gets flair and an announcement.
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
src/shared/wardrobe.ts      ItemDef, Garment{id,color,pattern,pcolor,zip?}, Look{body?,…,top,bottom,dress,outer,shoes,acc[],stickers[]}, Wardrobe{body, looks:{f,m}, at}
                            validateLook / validateWardrobe, fitsBody, accGroup (same-group accessories replace each other), HAIR_FOR, setCatalog/setSituations (Studio live edit)
src/client/three/doll.ts    the whole 3D renderer (section 4)
src/client/three/ink.ts     screen-space ink-line post pass
src/client/game.tsx         game UI (edit → confirm → runway); tabs face, hair, top, bottom, dress, outer, shoes, acc, point, bg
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


## 6. Coins, animals, community prints (added 2026-12-07 by Jeonsubb's side)
- `wardrobe.ts`: `SPECIES` (human + 8 animals, cost, fur palette, muzzle), `Look.species?`, `skinOf(look)` (skin or fur), `isStarter` (25 cheapest per slot are free), `unlockCost = price × 3`, `rewardFor(rank)`, `lockedIn(look, owned)`, prints: `PRINT_SIZE` 12, `PRINT_CHARS`, `ArtDef`, `ARTS` registry, `Garment.art` + pattern `'print'`.
- `doll.ts`: `addAnimalEars`, `addTail`, animal face markings/nose/whiskers in `addHead` (large face discs use `RingGeometry(…, 8 rings)` so they don't sag under the skin), `printTexture` (nearest-filtered 12×12 tile), `addBody(…, limbs)` for panda limbs. Animals skip `addHair`.
- Server (`game.ts`): Redis `fc:wallet:{u}` (coins, welcomed, lastReward), `fc:owned:{u}` (item ids, `sp:<species>`), `fc:{day}:rewards`, `fc:{day}:royalty`, `fc:art:{id}`, `fc:arts:top|new`, `fc:arts:by:{u}`, `fc:{day}:artcount`. `resolveDay` pays the whole runway (idempotent per user). `submitFit` rejects locked pieces and removed prints, then pays royalties.
- API: `POST /api/unlock {kind:'item'|'species', id}`, `POST /api/reward-seen`, `GET /api/arts`, `POST /api/art {name, px}`. `/api/init` now returns `wallet` and `arts`.
- UI (`game.tsx`): new tabs *Character* and *Prints ✎* (12 tabs, 6×2 grid), 🔒 cost badges on tiles, try-on bar with one-tap unlock on the stage, coin chip in the header, payout card, payout table on the runway.
- Verified with the local harness: post → bots + votes → shift a day → payout card (1st of 9, +300) → unlock Cat (400 → 280) → publish a print → wear it → post → another user posts in it → maker +5 (285).


## 7. Magazine redesign + Reddit-native extras (2026-12-08)
- **Look**: `index.css` was rewritten. Typefaces are bundled in `public/fonts` (Anton, Archivo variable, Instrument Serif italic; SIL OFL): no external font requests. One accent color (`--red`). The old beige/typewriter/hard-border styling is gone.
- **Editor layout** (`game.tsx`): the stage fills the top; `.topbar` (situation chip + coins), `.tools` (4 groups: `GROUPS`), `.trybar` (locked try-ons) float over it; `.sheet` holds a `.rail` of that group's tabs and the panel. Garment/accessory panels are now one horizontal row of tiles (`.grid.hrow`) with filters above and color/pattern below. Girl/Guy moved into the Character panel. Overlays on the stage must `stopPropagation` on pointerdown or the stage captures the pointer.
- **Character thumbnails**: `public/species.webp`, one 180×200 cell per entry in `SPECIES` order (`SPECIES_SPRITE` in game.tsx). `tools/build-icons.mjs` now renders it together with the tile sprite (`window.buildSpecies()` in `.harness/icons.ts`); bump `SPECIES_SPRITE` when characters are added. Entries past the sprite fall back to a color tile.
- **Runway / Results / Confirm** were rebuilt (`Runway`, `Results`, `PageHead`). `Results` replaces the old popup.
- **Feed card** (`splash.tsx`): magazine cover. The fit image is shown twice: a blurred, zoomed copy fills the card with the fit's own backdrop color, and the sharp copy is masked and clipped above its caption band.
- **Snapshot caption** in `doll.ts` uses the new fonts (falls back to Georgia/Impact if they have not loaded).
- **Server**: `ensureThread(day, postId)` creates and pins a comment that explains the runway (`fc:{day}:thread`); fits stay top-level comments on the post. (Fits were replies to that pinned comment for one build; on real Reddit replies under a pinned comment are folded behind "1 more reply", so that was reverted.) `syncFlair` sets crowns + streak flair on every post. `/api/init` adds `avatar`, `subreddit`, `joined`; `POST /api/join` subscribes (`SUBSCRIBE_TO_SUBREDDIT` was added to `devvit.json` asUser). `/api/splash` adds `closed`, `topName`, `topScore`, `winnerScore`.
- **Not done**: Devvit Journeys (needs the app to be allowlisted; playtest builds are rejected by the API). Print moderation (report/remove).
- **Checked on real Reddit** (app `fitcheck-daily` owned by u/Jeonsubb, private test sub r/fitcheck_daily_dev, v0.0.3, 2026-12-08): install creates the post and the pinned comment; a fit goes up as a top-level photo comment from the player with their optional line; flair is set; bundled fonts load; feed cover shows the leader; desktop (724x596) and mobile-preview (375x596) viewer sizes.
- **Found there and handled**: (1) replies under a pinned comment are folded, so fits are top-level again; (2) `subscribeToCurrentSubreddit` fails with `permission not granted` until an app version is approved, so Join shows a pointer to the subreddit's own Join and hides; (3) until approval `runAs: 'USER'` posts from the app account for everyone except the app owner, so the comment text always credits `u/<player>` and `postedAs` is derived from the comment's author.
- **Not yet checked on real Reddit**: day rollover and the Results screen (scheduler runs 00:05 UTC), prints, unlocks, the native mobile apps.
- **Small touches added after the playtest**: the editor camera eases in on the head for Face/Hair and on the feet for Shoes (`Doll.setFocus`; the posted picture always frames the whole figure); the doll does a short squash when the outfit changes; one white flash when a fit lands on the runway; the player's optional line is stored with the entry (`Entry.note`) and shown on the leader card; the runway header counts down to close. All of it is off under `prefers-reduced-motion`.
- **Re-testing a post**: one fit per player per day, so to post again `npx devvit uninstall fitcheck_daily_dev`, `npx devvit upload`, `npx devvit install fitcheck_daily_dev` (this wipes the app's Redis and makes a new post).


## 8. Character restyle (2026-12-08)
The doll read as muddy and stiff, so its look was reworked without touching the wardrobe data. Every look saved before still loads; only how it is drawn changed.
- **Colors render as picked.** Ambient + key light now add up to about pi (they totalled 2.4, which drew every palette color roughly 20% darker and greyer). Shade band is 0.84 instead of 0.6, so there is no dark patch across the chest.
- **Cleaner drawing.** `style.json`: paper grain 0.6 → 0.3, fold strokes 0.6 → 0.2, line wobble 0.6 → 0.3, thinner and slightly warmer outline.
- **Proportions.** Head 1.75 → 1.86, body width 1.3 → 1.14, arms hang closer to the body (`WRIST`), rounder hands.
- **Face.** Features sit 0.03 lower on the head (`FY` in `addHead`), eyes slightly larger and wider apart, blush moved below and outside the eyes so it no longer crosses them. Eye, eyeshadow and blush discs are ring-tessellated (a flat fan sagged under the skin and left a skin-colored nick in big eyes), and tinted under-layers pass `UNDER` so they cannot z-fight the eyes.
- **Hair shine** is a lighter tone of the hair color instead of grey.
- **Everything pre-rendered was re-rendered** from the new doll: `public/icons.webp` + `src/shared/icons.json` (crop boxes in `.harness/icons.ts` were retuned), `public/species.webp`, `public/mannequin.jpg`, `.harness/bots.json`.
- **Re-rendering without Playwright**: bundle `.harness/icons.ts` / `.harness/snap.ts` with esbuild as an IIFE, serve next to a page with `<div id="h" style="width:440px;height:760px">`, and call `window.build()`, `window.buildSpecies()`, `window.snap('mannequin','','Fit Check')` in any browser with WebGL. Note that `vite build` empties `dist/client`.
- **Second pass (same day)**: the doll blinks every few seconds (all layers of an eye are tagged `blinkY` in `addHead` and squashed toward that height; closed, line and crying eyes are left alone) and the head sways slightly from a pivot at the neck (`headPivot`; off while stickers are on the doll, because stickers live in figure space). Both are off under `prefers-reduced-motion` and when `STYLE.bounce` is 0, and `snapshot()` always renders eyes open and head straight. Legs are 10% shorter (`legLength` 0.9). Feet and shoes are 24% chunkier (`FOOT_GROW`, applied in `chibify` to meshes tagged `foot`, around each ankle). Fringe locks end rounder, and the hair shine band is thinner.
- **Third pass**: eye color is a new optional field (`Look.eye`, index into `EYE_COLORS`; 0 is the original brown, so old looks are unchanged; picked under Face → Eyes; checked in `validateLook`). The figure stands on a pale round rug (`floor` mesh in the scene) in a soft pool of light (`SPOT_CSS` on the canvas in the editor, the same radial gradient painted in `snapshot()`), so posted pictures have it too.
- To go back: `git checkout <before> -- src/shared/style.json src/client/three/doll.ts public/ src/shared/icons.json`.


## 9. Player data (coins, unlocks) and deletions (2026-12-08)
- **Where it lives**: Redis, per subreddit install. `fc:wallet:{user}` (coins, welcome flag, last reward), `fc:owned:{user}` (unlocked items and characters), plus per-day keys. A player's coins do not follow them to another subreddit that installs the app.
- **Size**: a few hundred bytes per player. Unpublished apps get 100 MB of Redis per install, published apps 5 GB.
- **Survives**: new app versions (`devvit upload` + install/upgrade) keep all data. `devvit uninstall` wipes it.
- **Spending is race-safe**: `unlock()` claims the item with `hSetNX` first, then takes the coins with `hIncrBy`; if the balance goes negative both are undone. Tested locally: six taps at once on the same item charge once; two different unlocks at once cannot overspend. Runway payouts are once per (day, player) via `hSetNX` on `fc:{day}:rewards`.
- **Deletions**: `onCommentDelete` trigger (`/internal/triggers/on-comment-delete`) looks the comment up in `fc:fit-by-comment` and takes that fit off the runway (`forgetFit`). Coins already paid stay paid. Checked on Reddit: after deleting the fit comment the post showed 0 fits and the player could post again.
- **Test purse in the mock**: `POST /ctl {"user":"x","coins":400}`.
