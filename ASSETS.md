# How the 3D wardrobe works

The doll and all 300 items are generated in code. There are no model files to edit or redraw.

- `src/shared/catalog.json` holds the catalog: 6 categories × 50 items, the same data as the "SPA brand catalog 300" sheet (English only).
- Each item has a **3D base** (`top`, `pants`, `shorts`, `skirt`, `dress`, `jumpsuit`, `set`, `outer`, `shoe`, `bag`, `hat`, `eyewear`, `jewelry`, …) and **params** such as `fit=oversized;len=crop;sleeve=puff;neck=square`.
- `src/client/three/doll.ts` turns base + params into toon-shaded meshes with ink outlines.

## Adding or changing an item
Edit a row in `catalog.json` (or in the sheet, then export it). Change `params`, run `npm run build`, and the item updates. The params the builder understands:

| Base | Params |
|---|---|
| top / outer | fit (slim, regular, relaxed, oversized) · len (bust, crop, waist, hip, thigh, knee, calf) · sleeve (none, cap, short, elbow, 3q, long, puff, bell) · neck (crew, v, scoop, square, turtle, mock, cami, halter, strapless, offshoulder, oneshoulder, collar, polo, hood, bow) · collar (notch, peak, shawl, hood, stand, fur…) · close (single, double, zip, open, wrap) · belt, buttons, peplum, cape, pocket=kangaroo, rib=hem, puffer, knit, denim |
| pants / shorts | rise (low, mid, high) · leg (skinny, straight, wide, flare, bootcut, barrel, baggy, tapered, jogger, relaxed, skin) · len (micro, mini, thigh, knee, calf, ankle, full) · pocket=cargo, sidestripe, drawstring, denim |
| skirt | shape (straight, pencil, slip, aline, ball, mermaid, tiered, bubble) · len · pleats=all · slit · sheen |
| dress / jumpsuit | bodice (crew, v, square, cami, shirt, wrap, halter, strapless, turtle, hood, bib…) · skirt (shape) · len · sleeve · waist=empire · undertee |
| shoe | type (sneaker, runner, loafer, maryjane, flat, pump, slingback, mule, sandal, slide, boot…) · heel · height · sole · toe |
| accessories | type per base (tote, crossbody, cap, beret, round, cateye, hoop, necklace, muffler, belt…) |

## Look and feel
The style is a vinyl figure: 3-step toon shading plus a dark ink outline (#2b211c). To change its personality, start with `gradient` (the shading steps), `INK`, and the proportions in `Y`/`TORSO` in `doll.ts`.


## Fonts
Bundled in `public/fonts`, all SIL Open Font License 1.1: **Anton** (display), **Archivo** (UI, variable 400–800), **Instrument Serif** italic (situation lines). Downloaded from Google Fonts.

## Character thumbnails
`public/species.webp` is rendered from the game's own doll (default outfit per character). See HANDOFF section 7.
