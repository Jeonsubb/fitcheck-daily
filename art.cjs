// src/shared/wardrobe.ts
var COLORS = [
  { hex: "#d9412b", name: "Tomato", family: "red" },
  { hex: "#9e1f2c", name: "Wine", family: "red" },
  { hex: "#f19bb4", name: "Bubblegum", family: "pink" },
  { hex: "#e8608f", name: "Raspberry", family: "pink" },
  { hex: "#f08a24", name: "Tangerine", family: "orange" },
  { hex: "#f4c542", name: "Butter", family: "yellow" },
  { hex: "#e6d36b", name: "Mustard", family: "yellow" },
  { hex: "#3f8f5a", name: "Fern", family: "green" },
  { hex: "#a9c97d", name: "Matcha", family: "green" },
  { hex: "#2d5fb3", name: "Cobalt", family: "blue" },
  { hex: "#8fbfe6", name: "Sky", family: "blue" },
  { hex: "#22335c", name: "Navy", family: "blue" },
  { hex: "#7e57b8", name: "Grape", family: "purple" },
  { hex: "#c9b2e8", name: "Lilac", family: "purple" },
  { hex: "#8a5a3b", name: "Cocoa", family: "brown" },
  { hex: "#d7b98e", name: "Camel", family: "brown" },
  { hex: "#26221f", name: "Ink", family: "black" },
  { hex: "#f4efe6", name: "Cream", family: "white" },
  { hex: "#9a9a98", name: "Pebble", family: "grey" }
];
var SKINS = ["#f6d7c3", "#efc3a1", "#e0a57e", "#c98a5f", "#a46a45", "#7d4e32", "#5a3624", "#f3d2b6"];
var HAIR_COLORS = ["#1e1814", "#3b2a1f", "#6b4428", "#a8743f", "#e1c27a", "#c4552e", "#e8e3da", "#e889b0", "#5b7fd1", "#7cc5a6"];
var LIP_COLORS = ["#c96a6a", "#b0283a", "#e0607e", "#8e3b5c", "#d9826b", "#5a2a3a"];
var SHADOW_COLORS = ["#c58bd6", "#d9a066", "#6fa0d9", "#e07a8a", "#7fbf8f", "#c9b38a"];
var BLUSH_COLORS = ["#f09a9a", "#f0a77a", "#e88bb8"];
var BACKDROPS = ["#f2e6d0", "#cfe3d4", "#f3cfc6", "#d2d9f0", "#f5e39a", "#e9d3ef"];
var ITEMS = [
  // hair
  ...[
    ["h_bob", "Bob"],
    ["h_long", "Long & straight"],
    ["h_pony", "High ponytail"],
    ["h_bun", "Top bun"],
    ["h_curls", "Big curls"],
    ["h_pixie", "Pixie"],
    ["h_braids", "Two braids"],
    ["h_wolf", "Wolf cut"]
  ].map(([id, name]) => ({ id, slot: "hair", name, price: 0, colorable: true, patternable: false })),
  // brows
  ...[
    ["b_soft", "Soft"],
    ["b_arch", "Arched"],
    ["b_bold", "Bold"],
    ["b_thin", "90s thin"],
    ["b_worried", "Worried"]
  ].map(([id, name]) => ({ id, slot: "brows", name, price: 0, colorable: false, patternable: false })),
  // tops
  { id: "t_tee", slot: "top", name: "Boxy tee", price: 10, colorable: true, patternable: true },
  { id: "t_tank", slot: "top", name: "Tank", price: 8, colorable: true, patternable: true },
  { id: "t_turtle", slot: "top", name: "Turtleneck", price: 18, colorable: true, patternable: true },
  { id: "t_puff", slot: "top", name: "Puff-sleeve blouse", price: 24, colorable: true, patternable: true },
  { id: "t_crop", slot: "top", name: "Crop top", price: 12, colorable: true, patternable: true },
  { id: "t_shirt", slot: "top", name: "Button shirt", price: 20, colorable: true, patternable: true },
  // bottoms
  { id: "p_straight", slot: "bottom", name: "Straight jeans", price: 22, colorable: true, patternable: true },
  { id: "p_wide", slot: "bottom", name: "Wide trousers", price: 26, colorable: true, patternable: true },
  { id: "p_shorts", slot: "bottom", name: "Shorts", price: 12, colorable: true, patternable: true },
  { id: "p_mini", slot: "bottom", name: "Mini skirt", price: 14, colorable: true, patternable: true },
  { id: "p_pleat", slot: "bottom", name: "Pleated midi", price: 24, colorable: true, patternable: true },
  { id: "p_cargo", slot: "bottom", name: "Cargo pants", price: 20, colorable: true, patternable: true },
  // dresses
  { id: "d_slip", slot: "dress", name: "Slip dress", price: 30, colorable: true, patternable: true },
  { id: "d_aline", slot: "dress", name: "A-line midi", price: 34, colorable: true, patternable: true },
  { id: "d_gown", slot: "dress", name: "Ball gown", price: 60, colorable: true, patternable: true },
  { id: "d_shift", slot: "dress", name: "Mod mini", price: 28, colorable: true, patternable: true },
  { id: "d_overall", slot: "dress", name: "Overalls", price: 26, colorable: true, patternable: true },
  // outerwear
  { id: "o_blazer", slot: "outer", name: "Open blazer", price: 40, colorable: true, patternable: true },
  { id: "o_trench", slot: "outer", name: "Trench coat", price: 55, colorable: true, patternable: true },
  { id: "o_bomber", slot: "outer", name: "Cropped bomber", price: 35, colorable: true, patternable: true },
  { id: "o_cardi", slot: "outer", name: "Long cardigan", price: 28, colorable: true, patternable: true },
  // shoes
  { id: "s_sneaker", slot: "shoes", name: "Sneakers", price: 15, colorable: true, patternable: false },
  { id: "s_boot", slot: "shoes", name: "Knee boots", price: 30, colorable: true, patternable: false },
  { id: "s_heel", slot: "shoes", name: "Pumps", price: 25, colorable: true, patternable: false },
  { id: "s_loafer", slot: "shoes", name: "Loafers", price: 20, colorable: true, patternable: false },
  { id: "s_platform", slot: "shoes", name: "Platforms", price: 22, colorable: true, patternable: false },
  // accessories
  { id: "a_round", slot: "acc", name: "Round glasses", price: 10, colorable: true, patternable: false },
  { id: "a_shades", slot: "acc", name: "Cat-eye shades", price: 14, colorable: true, patternable: false },
  { id: "a_beret", slot: "acc", name: "Beret", price: 12, colorable: true, patternable: false },
  { id: "a_beanie", slot: "acc", name: "Beanie", price: 9, colorable: true, patternable: true },
  { id: "a_cap", slot: "acc", name: "Cap", price: 9, colorable: true, patternable: false },
  { id: "a_hoops", slot: "acc", name: "Hoop earrings", price: 8, colorable: true, patternable: false },
  { id: "a_pearls", slot: "acc", name: "Pearl necklace", price: 16, colorable: false, patternable: false },
  { id: "a_scarf", slot: "acc", name: "Scarf", price: 11, colorable: true, patternable: true },
  { id: "a_tote", slot: "acc", name: "Tote bag", price: 12, colorable: true, patternable: true },
  { id: "a_bow", slot: "acc", name: "Hair bow", price: 6, colorable: true, patternable: true },
  { id: "a_phones", slot: "acc", name: "Headphones", price: 20, colorable: true, patternable: false },
  { id: "a_choker", slot: "acc", name: "Choker", price: 5, colorable: true, patternable: false }
];
var defaultLook = () => ({
  skin: 1,
  hair: "h_bob",
  hairColor: 1,
  brows: "b_soft",
  shadow: null,
  liner: false,
  blush: 0,
  lips: 0,
  freckles: false,
  top: { id: "t_tee", color: 17, pattern: "solid", pcolor: 16 },
  bottom: { id: "p_straight", color: 9, pattern: "solid", pcolor: 17 },
  dress: null,
  outer: null,
  shoes: { id: "s_sneaker", color: 17, pattern: "solid", pcolor: 16 },
  acc: [],
  stickers: [],
  bg: 0
});

// src/client/art/art.ts
var INK = "#2b211c";
var SW = 2.6;
var col = (i) => COLORS[i]?.hex ?? "#ccc";
var shade = (hex, amt) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v + amt)));
  const r = c(n >> 16 & 255), g = c(n >> 8 & 255), b = c(n & 255);
  return `#${(r << 16 | g << 8 | b).toString(16).padStart(6, "0")}`;
};
var path = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
var line = (d, w = 1.6, color = INK, extra = "") => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
var mirror = (svg) => `<g transform="translate(300,0) scale(-1,1)">${svg}</g>`;
var both = (svg) => svg + mirror(svg);
var patternDef = (id, p, bg, fg) => {
  const open = `<pattern id="${id}" patternUnits="userSpaceOnUse"`;
  switch (p) {
    case "solid":
      return "";
    case "stripes":
      return `${open} width="14" height="14" patternTransform="rotate(90)"><rect width="14" height="14" fill="${bg}"/><rect width="6" height="14" fill="${fg}"/></pattern>`;
    case "dots":
      return `${open} width="16" height="16"><rect width="16" height="16" fill="${bg}"/><circle cx="4" cy="4" r="2.6" fill="${fg}"/><circle cx="12" cy="12" r="2.6" fill="${fg}"/></pattern>`;
    case "check":
      return `${open} width="16" height="16"><rect width="16" height="16" fill="${bg}"/><rect width="8" height="16" fill="${fg}" opacity=".45"/><rect width="16" height="8" fill="${fg}" opacity=".45"/></pattern>`;
    case "flowers":
      return `${open} width="28" height="28"><rect width="28" height="28" fill="${bg}"/>${[
        [7, 7],
        [21, 21]
      ].map(
        ([x, y]) => `<g transform="translate(${x},${y})" fill="${fg}">${[0, 72, 144, 216, 288].map((a) => `<ellipse rx="2.4" ry="4" transform="rotate(${a}) translate(0,-4)"/>`).join("")}<circle r="2" fill="${bg}"/></g>`
      ).join("")}</pattern>`;
    case "zigzag":
      return `${open} width="18" height="12"><rect width="18" height="12" fill="${bg}"/><path d="M0,9 L4.5,3 L9,9 L13.5,3 L18,9" fill="none" stroke="${fg}" stroke-width="2.6"/></pattern>`;
  }
};
var fillOf = (key, g, defs) => {
  const bg = col(g.color);
  if (g.pattern === "solid") return bg;
  const id = `p-${key}`;
  defs.push(patternDef(id, g.pattern, bg, col(g.pcolor)));
  return `url(#${id})`;
};
var NECK = "M138,150 L138,190 L162,190 L162,150 Z";
var FACE = "M108,100 C108,62 130,48 150,48 C170,48 192,62 192,100 C192,138 174,162 150,164 C126,162 108,138 108,100 Z";
var TORSO = "M150,186 C128,186 112,190 102,198 C96,204 98,214 99,226 L104,300 C105,320 104,334 100,350 C98,362 98,372 100,384 L108,548 L134,548 L146,404 L154,404 L166,548 L192,548 L200,384 C202,372 202,362 200,350 C196,334 195,320 196,300 L201,226 C202,214 204,204 198,198 C188,190 172,186 150,186 Z";
var ARM = "M103,198 C90,203 86,218 85,236 L78,330 C76,342 75,352 78,360 C81,372 94,371 94,359 L95,338 L102,244 Z";
var body = (skin) => [
  path(NECK, skin),
  path(TORSO, skin),
  both(path(ARM, skin)),
  both(`<ellipse cx="121" cy="556" rx="17" ry="7" fill="${skin}" stroke="${INK}" stroke-width="${SW}"/>`),
  // collarbone + knee hints
  line("M132,198 Q140,202 146,199", 1.2, shade(skin, -60)),
  line("M168,198 Q160,202 154,199", 1.2, shade(skin, -60))
].join("");
var head = (l, skin) => {
  const parts = [
    both(`<ellipse cx="107" cy="110" rx="7" ry="11" fill="${skin}" stroke="${INK}" stroke-width="${SW}"/>`),
    path(FACE, skin)
  ];
  if (l.blush !== null) {
    const b = BLUSH_COLORS[l.blush];
    parts.push(both(`<ellipse cx="124" cy="130" rx="11" ry="6" fill="${b}" opacity=".55"/>`));
  }
  if (l.shadow !== null) {
    const s = SHADOW_COLORS[l.shadow];
    parts.push(both(`<path d="M120,110 C122,100 142,98 146,108 C140,106 126,106 120,110 Z" fill="${s}" opacity=".85"/>`));
  }
  parts.push(
    both(
      `<ellipse cx="133" cy="113" rx="4.6" ry="6.2" fill="${INK}"/><circle cx="134.6" cy="110.6" r="1.6" fill="#fff"/>`
    )
  );
  if (l.liner) parts.push(both(line("M126,110 Q134,106 140,109 L146,104", 2.2)));
  parts.push(line("M150,118 Q145,128 150,131", 1.6, shade(skin, -70)));
  const lc = LIP_COLORS[l.lips];
  parts.push(
    `<path d="M138,142 Q144,137 150,140 Q156,137 162,142 Q156,150 150,150 Q144,150 138,142 Z" fill="${lc}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`,
    line("M139,142 Q150,145 161,142", 1.2),
    `<ellipse cx="146" cy="146" rx="3" ry="1.2" fill="#fff" opacity=".45"/>`
  );
  if (l.freckles) {
    const f = shade(skin, -55);
    parts.push(
      both(
        [
          [122, 124],
          [127, 121],
          [131, 126],
          [125, 128],
          [119, 120]
        ].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="${f}"/>`).join("")
      )
    );
  }
  return parts.join("");
};
var BROWS = {
  b_soft: "M123,98 Q133,93 143,97",
  b_arch: "M122,100 Q132,88 144,97",
  b_bold: "M121,99 Q132,91 145,96",
  b_thin: "M124,96 Q134,90 143,95",
  b_worried: "M123,94 Q134,96 144,101"
};
var brows = (id, hair) => {
  const d = BROWS[id] ?? BROWS["b_soft"];
  const w = id === "b_bold" ? 5 : id === "b_thin" ? 1.6 : 3.2;
  return both(line(d, w, shade(hair, -20)));
};
var hairLines = (c, ds) => ds.map((d) => line(d, 1.3, shade(c, -45))).join("");
var HAIR = {
  h_bob: {
    back: (c) => path("M100,110 C96,60 124,38 150,38 C176,38 204,60 200,110 L205,170 C190,178 176,172 170,166 L130,166 C124,172 110,178 95,170 Z", c),
    front: (c) => path("M106,102 C106,58 130,42 152,42 C176,42 196,60 194,104 C182,86 166,70 140,72 C126,76 114,88 106,102 Z", c) + hairLines(c, ["M140,76 Q120,86 112,98", "M160,74 Q180,82 188,96"])
  },
  h_long: {
    back: (c) => path("M98,110 C94,58 124,36 150,36 C176,36 206,58 202,110 L214,300 C192,314 168,306 160,296 L140,296 C132,306 108,314 86,300 Z", c),
    front: (c) => path("M108,106 C106,60 130,42 150,42 C170,42 194,60 192,106 C186,82 168,60 150,58 C132,60 114,82 108,106 Z", c) + both(path("M108,104 C102,150 100,210 94,262 L112,262 C116,206 118,150 120,112 Z", c)) + hairLines(c, ["M150,60 L150,48", "M104,180 L110,240"])
  },
  h_pony: {
    back: (c) => path("M168,44 C196,34 222,58 218,96 C222,150 214,206 196,248 C192,204 186,150 172,110 Z", c),
    front: (c) => path("M106,104 C104,62 128,42 150,42 C172,42 196,62 194,104 C182,80 166,70 150,70 C134,70 118,80 106,104 Z", c) + `<circle cx="176" cy="50" r="7" fill="${shade(c, -40)}" stroke="${INK}" stroke-width="${SW}"/>` + hairLines(c, ["M150,46 Q130,52 118,80", "M156,46 Q176,54 186,80", "M200,90 Q206,150 200,200"])
  },
  h_bun: {
    back: () => "",
    front: (c) => `<circle cx="150" cy="34" r="24" fill="${c}" stroke="${INK}" stroke-width="${SW}"/>` + path("M106,104 C104,62 128,46 150,46 C172,46 196,62 194,104 C182,80 166,72 150,72 C134,72 118,80 106,104 Z", c) + hairLines(c, ["M136,30 Q150,20 164,32", "M140,44 Q150,38 160,46"])
  },
  h_curls: {
    back: (c) => [
      [104, 70, 26],
      [150, 42, 32],
      [196, 70, 26],
      [92, 118, 24],
      [208, 118, 24],
      [96, 164, 22],
      [204, 164, 22],
      [120, 52, 24],
      [180, 52, 24]
    ].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${INK}" stroke-width="${SW}"/>`).join(""),
    front: (c) => [
      [118, 76, 13],
      [136, 66, 13],
      [154, 64, 13],
      [172, 68, 13],
      [186, 82, 12],
      [110, 92, 11]
    ].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${INK}" stroke-width="2"/>`).join("")
  },
  h_pixie: {
    back: (c) => path("M104,100 C104,130 108,142 114,146 L186,146 C192,142 196,130 196,100 Z", c),
    front: (c) => path("M104,104 C102,58 128,38 154,40 C180,42 198,62 194,98 C186,84 172,74 160,78 C150,92 128,94 104,104 Z", c) + hairLines(c, ["M154,46 Q142,70 120,88", "M170,52 Q166,66 160,76"])
  },
  h_braids: {
    back: (c) => path("M100,110 C96,60 124,38 150,38 C176,38 204,60 200,110 L200,150 L100,150 Z", c),
    front: (c) => path("M108,106 C106,60 130,44 150,44 C170,44 194,60 192,106 C186,82 168,62 150,60 C132,62 114,82 108,106 Z", c) + both(
      [150, 174, 198, 222, 246, 270].map((y, i) => `<ellipse cx="${108 - i * 1.2}" cy="${y}" rx="11" ry="13" fill="${c}" stroke="${INK}" stroke-width="2"/>`).join("") + `<rect x="98" y="282" width="16" height="7" rx="3" fill="${shade(c, -50)}" stroke="${INK}" stroke-width="1.6"/>`
    ) + line("M150,60 L150,46", 1.4, shade(c, -45))
  },
  h_wolf: {
    back: (c) => path("M98,100 C94,56 124,36 150,36 C178,36 206,56 202,100 L208,170 L196,162 L200,204 L182,178 L178,214 L162,184 L138,184 L122,214 L118,178 L100,204 L104,162 L92,170 Z", c),
    front: (c) => path("M106,106 C104,60 128,40 152,40 C178,40 198,60 194,106 L184,92 L178,104 L168,86 L158,100 L150,84 L140,100 L132,86 L122,104 L116,92 Z", c)
  }
};
var SLEEVE_SHORT = "M104,196 C92,200 86,214 84,236 L82,254 L101,258 L102,236 Z";
var SLEEVE_LONG = "M104,196 C92,200 86,214 84,236 L75,344 L95,349 L101,244 Z";
var SLEEVE_PUFF = "M104,194 C76,192 70,236 84,258 C92,266 103,260 104,246 Z";
var cuff = (c) => mirrorBoth(path("M75,340 L95,345 L94,354 L74,350 Z", shade(c, -25)));
var mirrorBoth = both;
var TOPS = {
  t_tee: (f) => both(path(SLEEVE_SHORT, f)) + path("M116,190 C130,186 140,196 150,196 C160,196 170,186 184,190 L198,204 L197,334 L103,334 L102,204 Z", f) + line("M136,192 Q150,206 164,192", 1.8),
  t_tank: (f) => path("M118,196 L124,188 C132,208 168,208 176,188 L182,196 C190,210 198,214 198,232 L197,334 L103,334 L102,232 C102,214 110,210 118,196 Z", f),
  t_turtle: (f, g) => both(path(SLEEVE_LONG, f)) + path("M104,198 C114,190 128,186 136,186 L164,186 C172,186 186,190 196,198 L199,334 L101,334 Z", f) + path("M134,166 L166,166 L168,190 C156,196 144,196 132,190 Z", shade(col(g.color), -12)) + line("M136,174 L164,174 M135,182 L165,182", 1.1),
  t_puff: (f) => both(path(SLEEVE_PUFF, f)) + path("M112,192 C128,186 140,200 150,200 C160,200 172,186 188,192 L198,208 L197,334 L103,334 L102,208 Z", f) + both(line("M92,206 Q96,230 94,250", 1.2)) + `<circle cx="150" cy="218" r="2.5" fill="${INK}"/><circle cx="150" cy="240" r="2.5" fill="${INK}"/>`,
  t_crop: (f) => both(path(SLEEVE_SHORT, f)) + path("M116,190 C130,186 140,196 150,196 C160,196 170,186 184,190 L198,204 L199,272 L101,272 L102,204 Z", f),
  t_shirt: (f) => both(path(SLEEVE_LONG, f)) + path("M106,196 C116,190 128,186 138,186 L150,204 L162,186 C172,186 184,190 194,196 L199,334 L101,334 Z", f) + both(path("M138,186 L150,204 L142,214 L128,194 Z", f)) + line("M150,204 L150,334", 1.4) + [226, 254, 282, 310].map((y) => `<circle cx="155" cy="${y}" r="2.2" fill="${INK}"/>`).join("")
};
var BOTTOMS = {
  p_straight: (f) => path("M103,298 L197,298 L199,340 C201,360 201,372 200,384 L193,550 L164,550 L152,398 L148,398 L136,550 L107,550 L100,384 C99,372 99,360 101,340 Z", f) + line("M103,312 L197,312", 1.3) + line("M150,312 L150,360", 1.3) + both(line("M112,326 Q124,332 128,318", 1.2)),
  p_wide: (f) => path("M103,298 L197,298 C206,360 216,450 224,552 L158,552 L151,402 L149,402 L142,552 L76,552 C84,450 94,360 103,298 Z", f) + line("M103,312 L197,312", 1.3) + both(line("M118,330 L106,548", 1.1)),
  p_shorts: (f) => path("M103,298 L197,298 L201,384 L205,414 L156,418 L150,398 L144,418 L95,414 L99,384 Z", f) + line("M103,312 L197,312", 1.3),
  p_mini: (f) => path("M103,298 L197,298 L214,406 C180,414 120,414 86,406 Z", f) + line("M103,312 L197,312", 1.3),
  p_pleat: (f) => path("M103,298 L197,298 L230,472 C190,482 110,482 70,472 Z", f) + [118, 134, 150, 166, 182].map((x) => line(`M${x},312 L${150 + (x - 150) * 1.9},476`, 1.1)).join("") + line("M103,312 L197,312", 1.3),
  p_cargo: (f) => path("M102,298 L198,298 L202,340 C206,370 206,380 204,392 L198,552 L162,552 L152,400 L148,400 L138,552 L102,552 L96,392 C94,380 94,370 98,340 Z", f) + both(path("M100,392 L126,392 L126,432 L102,432 Z", f) + line("M100,402 L126,402", 1.2)) + line("M102,312 L198,312", 1.3)
};
var DRESSES = {
  d_slip: (f) => both(line("M122,206 L126,188", 1.8)) + path("M110,208 C128,216 172,216 190,208 L198,300 C200,340 206,420 214,472 C180,480 120,480 86,472 C94,420 100,340 102,300 Z", f) + line("M112,218 Q150,230 188,218", 1.2),
  d_aline: (f) => path("M118,190 C130,202 170,202 182,190 L198,212 L196,300 L234,480 C190,492 110,492 66,480 L104,300 L102,212 Z", f) + line("M104,300 Q150,310 196,300", 1.4),
  d_gown: (f, g) => path("M118,192 C130,204 170,204 182,192 L196,214 L194,298 C240,380 262,480 270,562 C200,576 100,576 30,562 C38,480 60,380 106,298 L104,214 Z", f) + [80, 115, 150, 185, 220].map((x) => line(`M${150 + (x - 150) * 0.25},306 Q${x},440 ${x + (x - 150) * 0.35},566`, 1.1)).join("") + path("M106,296 Q150,312 194,296 L194,306 Q150,322 106,306 Z", shade(col(g.color), -20)),
  d_shift: (f) => both(path(SLEEVE_SHORT, f)) + path("M114,192 C130,200 170,200 186,192 L200,206 L206,410 L94,410 L100,206 Z", f) + line("M136,194 Q150,204 164,194", 1.6),
  d_overall: (f, g) => (
    // built-in cream tee underneath
    both(path(SLEEVE_SHORT, "#f4efe6")) + path("M116,190 C130,186 140,196 150,196 C160,196 170,186 184,190 L198,204 L197,320 L103,320 L102,204 Z", "#f4efe6") + path("M103,298 L197,298 L199,340 C201,360 201,372 200,384 L193,550 L164,550 L152,398 L148,398 L136,550 L107,550 L100,384 C99,372 99,360 101,340 Z", f) + path("M122,238 L178,238 L180,300 L120,300 Z", f) + both(line("M124,240 L112,196", 4, shade(col(g.color), -30))) + both(`<circle cx="126" cy="246" r="3" fill="#e6d36b" stroke="${INK}" stroke-width="1.2"/>`) + path("M138,254 L162,254 L162,276 L138,276 Z", f)
  )
};
var OUTERS = {
  o_blazer: (f, g) => both(path(SLEEVE_LONG, f)) + both(path("M104,196 C116,190 128,188 136,190 L146,300 L136,348 L101,348 L102,250 Z", f)) + both(path("M136,190 L146,262 L126,232 L132,214 Z", shade(col(g.color), -18))) + cuff(col(g.color)),
  o_trench: (f, g) => both(path(SLEEVE_LONG, f)) + both(path("M104,196 L134,188 L146,300 L150,472 L90,472 L100,250 Z", f)) + both(path("M134,188 L146,250 L124,226 L128,206 Z", shade(col(g.color), -15))) + path("M100,300 L200,300 L200,314 L100,314 Z", shade(col(g.color), -25)) + `<rect x="143" y="298" width="14" height="18" fill="none" stroke="${INK}" stroke-width="2"/>` + both([330, 370, 410].map((y) => `<circle cx="136" cy="${y}" r="2.6" fill="${INK}"/>`).join("")),
  o_bomber: (f, g) => both(path("M104,196 C92,200 86,214 84,236 L76,336 L96,340 L101,244 Z", f)) + both(path("M104,196 C118,188 132,186 146,188 L148,292 L102,292 Z", f)) + path("M100,288 L200,288 L200,308 L100,308 Z", shade(col(g.color), -30)) + both(path("M74,332 L97,336 L96,350 L73,346 Z", shade(col(g.color), -30))) + line("M150,190 L150,300", 1.6) + both(line("M116,240 L136,236", 2)),
  o_cardi: (f, g) => both(path(SLEEVE_LONG, f)) + both(path("M106,196 C118,190 132,188 140,190 L144,300 L142,424 L98,424 L100,250 Z", f)) + both([230, 270, 310].map((y) => `<circle cx="138" cy="${y}" r="3" fill="${shade(col(g.color), -50)}"/>`).join("")) + both(path("M98,410 L142,410 L142,424 L98,424 Z", shade(col(g.color), -18))) + cuff(col(g.color))
};
var SHOES = {
  s_sneaker: (f) => both(
    path("M103,544 L136,544 L139,560 C139,569 98,569 99,560 Z", f) + `<path d="M98,561 L140,561 L140,566 C120,570 104,570 98,566 Z" fill="#fff" stroke="${INK}" stroke-width="1.6"/>` + line("M112,548 L126,548 M112,553 L126,553", 1.2)
  ),
  s_boot: (f) => both(path("M105,436 L135,436 L137,556 L140,566 C126,570 104,570 97,566 L101,548 Z", f) + line("M105,450 L135,450", 1.2)),
  s_heel: (f) => both(path("M104,546 L134,546 L138,558 L132,566 L104,562 C99,560 99,552 104,546 Z", f) + line("M131,561 L132,574", 3.2)),
  s_loafer: (f) => both(path("M102,546 L136,546 L139,562 C139,568 98,568 98,562 Z", f) + line("M108,551 L130,551", 2, "#e6d36b")),
  s_platform: (f, g) => both(
    path("M103,544 L136,544 L139,556 L99,556 Z", f) + path("M97,556 L141,556 L141,572 L97,572 Z", shade(col(g.color), -35))
  )
};
var ACC = {
  a_round: (_f, g) => both(`<circle cx="133" cy="113" r="13" fill="#fff" fill-opacity=".18" stroke="${col(g.color)}" stroke-width="3"/>`) + line("M146,111 Q150,108 154,111", 2.6, col(g.color)) + both(line("M120,110 L108,106", 2.4, col(g.color))),
  a_shades: (_f, g) => both(`<path d="M119,106 L148,104 L146,118 C142,126 126,126 121,119 Z" fill="#1d1a18" stroke="${col(g.color)}" stroke-width="3" stroke-linejoin="round"/><path d="M119,106 L114,100" stroke="${col(g.color)}" stroke-width="3" stroke-linecap="round"/>`) + line("M148,107 L152,107", 3, col(g.color)),
  a_beret: (f) => path("M98,70 C96,44 140,24 180,34 C206,42 214,62 196,70 C170,78 124,80 98,70 Z", f) + `<path d="M150,30 l2,-8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  a_beanie: (f, g) => path("M102,82 C102,40 128,26 150,26 C172,26 198,40 198,82 Z", f) + path("M98,74 L202,74 L202,94 L98,94 Z", shade(col(g.color), -20)) + [110, 124, 138, 152, 166, 180, 194].map((x) => line(`M${x},76 L${x},92`, 1)).join(""),
  a_cap: (f) => path("M104,80 C104,40 128,30 150,30 C172,30 196,40 196,80 Z", f) + path("M168,80 L226,82 C226,92 196,94 168,90 Z", f) + `<circle cx="150" cy="31" r="4" fill="${INK}"/>`,
  a_hoops: (_f, g) => both(`<circle cx="106" cy="132" r="9" fill="none" stroke="${col(g.color)}" stroke-width="3"/>`),
  a_pearls: () => Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI * (0.15 + i / 10 * 0.7);
    return `<circle cx="${150 - Math.cos(a) * 28}" cy="${194 + Math.sin(a) * 14}" r="4" fill="#fbf7ee" stroke="${INK}" stroke-width="1.2"/>`;
  }).join(""),
  a_scarf: (f) => path("M126,176 C140,188 160,188 174,176 L178,196 C160,208 140,208 122,196 Z", f) + path("M160,196 L176,198 L182,280 L164,284 Z", f) + line("M166,280 L166,292 M172,280 L173,292 M178,279 L180,290", 1.4),
  a_tote: (f) => line("M196,200 Q232,240 236,320", 4) + path("M210,318 L262,318 L266,396 L206,396 Z", f) + line("M216,330 Q236,340 256,330", 1.2),
  a_bow: (f) => `<g transform="translate(182,52) rotate(18)">${path("M0,0 L-24,-14 L-24,14 Z", f)}${path("M0,0 L24,-14 L24,14 Z", f)}<circle r="6" fill="${f}" stroke="${INK}" stroke-width="${SW}"/></g>`,
  a_phones: (f) => line("M102,104 C98,40 202,40 198,104", 7, INK) + line("M102,104 C98,40 202,40 198,104", 4, "#ccc") + both(`<rect x="92" y="92" width="22" height="36" rx="9" fill="${f}" stroke="${INK}" stroke-width="${SW}"/>`),
  a_choker: (_f, g) => path("M136,170 Q150,176 164,170 L164,177 Q150,183 136,177 Z", col(g.color))
};
var ACC_BEFORE_HAIR = /* @__PURE__ */ new Set(["a_pearls", "a_scarf", "a_choker", "a_tote"]);
var stickerSvg = (s, color) => {
  const f = color;
  switch (s) {
    case "star":
      return path("M0,-14 L4,-4 L14,-4 L6,3 L9,13 L0,7 L-9,13 L-6,3 L-14,-4 L-4,-4 Z", f);
    case "heart":
      return path("M0,12 C-16,0 -14,-14 -6,-14 C-2,-14 0,-10 0,-8 C0,-10 2,-14 6,-14 C14,-14 16,0 0,12 Z", f);
    case "flower":
      return [0, 72, 144, 216, 288].map((a) => `<ellipse rx="5" ry="8" transform="rotate(${a}) translate(0,-8)" fill="${f}" stroke="${INK}" stroke-width="1.8"/>`).join("") + `<circle r="4.5" fill="#f4c542" stroke="${INK}" stroke-width="1.8"/>`;
    case "bolt":
      return path("M3,-15 L-9,2 L-1,2 L-4,15 L9,-3 L1,-3 Z", f);
    case "cherry":
      return line("M-5,0 Q-2,-12 6,-14 M5,2 Q4,-8 6,-14", 1.8) + `<circle cx="-6" cy="5" r="6" fill="${f}" stroke="${INK}" stroke-width="1.8"/><circle cx="6" cy="7" r="6" fill="${f}" stroke="${INK}" stroke-width="1.8"/>`;
    case "moon":
      return path("M4,-13 C-10,-12 -14,6 -2,12 C6,15 12,10 13,6 C2,9 -6,-2 4,-13 Z", f);
    case "sparkle":
      return path("M0,-14 Q2,-2 14,0 Q2,2 0,14 Q-2,2 -14,0 Q-2,-2 0,-14 Z", f);
    case "smile":
      return `<circle r="12" fill="${f}" stroke="${INK}" stroke-width="1.8"/><circle cx="-4" cy="-3" r="1.6" fill="${INK}"/><circle cx="4" cy="-3" r="1.6" fill="${INK}"/>` + line("M-6,3 Q0,9 6,3", 1.8);
    case "patch":
      return `<rect x="-14" y="-10" width="28" height="20" rx="3" fill="${f}" stroke="${INK}" stroke-width="1.8" stroke-dasharray="3 2"/><text x="0" y="4" font-family="Courier New, monospace" font-size="10" font-weight="700" text-anchor="middle" fill="${INK}">OK</text>`;
    case "stud":
      return `<circle r="5" fill="${f}" stroke="${INK}" stroke-width="1.6"/><circle cx="-1.5" cy="-1.5" r="1.4" fill="#fff" opacity=".7"/>`;
  }
};
var ART_OVERRIDES = {
  // e.g. 'd_gown': '/art/d_gown.png',
};
var overrideOr = (id, tint, draw, defs) => {
  const href = ART_OVERRIDES[id];
  if (!href) return draw();
  const fid = `tint-${id}`;
  defs.push(
    `<filter id="${fid}"><feFlood flood-color="${tint}"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in="SourceGraphic" mode="multiply"/></filter>`
  );
  return `<image href="${href}" x="0" y="0" width="300" height="600" filter="url(#${fid})"/>`;
};
var garment = (key, table, g, defs) => {
  if (!g) return "";
  const fn = table[g.id];
  if (!fn) return "";
  const fill = fillOf(key, g, defs);
  return overrideOr(g.id, col(g.color), () => fn(fill, g), defs);
};
var renderLook = (l, opts = {}) => {
  const defs = [
    // risograph-style misregistration: a soft offset ghost behind the figure
    `<filter id="riso" x="-10%" y="-10%" width="120%" height="120%"><feOffset in="SourceAlpha" dx="5" dy="3" result="o"/><feFlood flood-color="#ff6f91" flood-opacity=".38"/><feComposite in2="o" operator="in" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .09 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`
  ];
  const skin = SKINS[l.skin] ?? SKINS[0];
  const hairC = HAIR_COLORS[l.hairColor] ?? HAIR_COLORS[0];
  const hair = HAIR[l.hair] ?? HAIR["h_bob"];
  const accBefore = l.acc.filter((a) => ACC_BEFORE_HAIR.has(a.id));
  const accAfter = l.acc.filter((a) => !ACC_BEFORE_HAIR.has(a.id));
  const figure = [
    overrideOr(l.hair + "_back", hairC, () => hair.back(hairC), defs),
    body(skin),
    head(l, skin),
    brows(l.brows, hairC),
    l.dress ? "" : garment("bottom", BOTTOMS, l.bottom, defs),
    l.dress ? garment("dress", DRESSES, l.dress, defs) : garment("top", TOPS, l.top, defs),
    garment("shoes", SHOES, l.shoes, defs),
    garment("outer", OUTERS, l.outer, defs),
    ...accBefore.map((a, i) => garment(`accb${i}`, ACC, a, defs)),
    overrideOr(l.hair, hairC, () => hair.front(hairC), defs),
    ...accAfter.map((a, i) => garment(`acca${i}`, ACC, a, defs)),
    ...l.stickers.map(
      (s) => `<g transform="translate(${s.x},${s.y}) rotate(${s.r}) scale(${s.k})">${stickerSvg(s.s, col(s.c))}</g>`
    )
  ].join("");
  const bg = BACKDROPS[l.bg] ?? BACKDROPS[0];
  const cap = opts.caption;
  const H = cap ? 680 : 600;
  const backdrop = opts.noBackdrop ? "" : `<rect width="300" height="${H}" fill="${bg}"/><rect width="300" height="${H}" fill="${bg}" filter="url(#grain)"/><ellipse cx="150" cy="572" rx="96" ry="12" fill="${INK}" opacity=".12"/>`;
  const caption = cap ? `<rect y="600" width="300" height="80" fill="${INK}"/><text x="16" y="628" font-family="Georgia, serif" font-size="17" fill="#f4efe6">${esc(cap.title)}</text><text x="16" y="656" font-family="Courier New, monospace" font-size="12" fill="#f4c542">FIT CHECK #${cap.day} \xB7 u/${esc(cap.user)}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 ${H}" width="300" height="${H}"><defs>${defs.join("")}</defs>${backdrop}<g filter="url(#riso)">${figure}</g>${caption}</svg>`;
};
var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// .harness/art-test.ts
var import_fs = require("fs");
var looks = [
  defaultLook(),
  { ...defaultLook(), skin: 4, hair: "h_long", hairColor: 0, brows: "b_arch", shadow: 0, liner: true, lips: 1, top: null, bottom: null, dress: { id: "d_gown", color: 12, pattern: "solid", pcolor: 17 }, shoes: { id: "s_heel", color: 16, pattern: "solid", pcolor: 0 }, acc: [{ id: "a_pearls", color: 0, pattern: "solid", pcolor: 0 }, { id: "a_hoops", color: 5, pattern: "solid", pcolor: 0 }], bg: 5 },
  { ...defaultLook(), skin: 2, hair: "h_curls", hairColor: 3, brows: "b_bold", freckles: true, top: { id: "t_turtle", color: 16, pattern: "solid", pcolor: 0 }, bottom: { id: "p_pleat", color: 7, pattern: "check", pcolor: 17 }, outer: { id: "o_trench", color: 15, pattern: "solid", pcolor: 0 }, shoes: { id: "s_boot", color: 14, pattern: "solid", pcolor: 0 }, acc: [{ id: "a_round", color: 16, pattern: "solid", pcolor: 0 }, { id: "a_tote", color: 17, pattern: "stripes", pcolor: 9 }], bg: 1 },
  { ...defaultLook(), skin: 6, hair: "h_braids", hairColor: 0, brows: "b_soft", blush: 2, top: { id: "t_puff", color: 2, pattern: "flowers", pcolor: 17 }, bottom: { id: "p_wide", color: 11, pattern: "solid", pcolor: 0 }, shoes: { id: "s_platform", color: 17, pattern: "solid", pcolor: 0 }, acc: [{ id: "a_bow", color: 3, pattern: "dots", pcolor: 17 }], stickers: [{ s: "heart", x: 170, y: 250, r: -10, k: 1, c: 0 }, { s: "star", x: 120, y: 420, r: 15, k: 1.2, c: 5 }, { s: "patch", x: 180, y: 360, r: 8, k: 1, c: 5 }], bg: 2 },
  { ...defaultLook(), skin: 0, hair: "h_pony", hairColor: 7, brows: "b_thin", top: { id: "t_crop", color: 16, pattern: "solid", pcolor: 0 }, bottom: { id: "p_cargo", color: 8, pattern: "solid", pcolor: 0 }, outer: { id: "o_bomber", color: 13, pattern: "solid", pcolor: 0 }, shoes: { id: "s_sneaker", color: 0, pattern: "solid", pcolor: 0 }, acc: [{ id: "a_shades", color: 4, pattern: "solid", pcolor: 0 }, { id: "a_phones", color: 9, pattern: "solid", pcolor: 0 }], bg: 3 },
  { ...defaultLook(), skin: 3, hair: "h_wolf", hairColor: 8, brows: "b_worried", top: { id: "t_shirt", color: 17, pattern: "stripes", pcolor: 9 }, bottom: { id: "p_mini", color: 16, pattern: "zigzag", pcolor: 5 }, outer: { id: "o_blazer", color: 0, pattern: "solid", pcolor: 0 }, shoes: { id: "s_loafer", color: 14, pattern: "solid", pcolor: 0 }, acc: [{ id: "a_beret", color: 1, pattern: "solid", pcolor: 0 }, { id: "a_scarf", color: 5, pattern: "check", pcolor: 0 }], bg: 4 },
  { ...defaultLook(), skin: 5, hair: "h_bun", hairColor: 1, top: { id: "t_tank", color: 5, pattern: "solid", pcolor: 0 }, bottom: { id: "p_shorts", color: 9, pattern: "solid", pcolor: 0 }, outer: { id: "o_cardi", color: 13, pattern: "solid", pcolor: 0 }, acc: [{ id: "a_cap", color: 3, pattern: "solid", pcolor: 0 }, { id: "a_choker", color: 16, pattern: "solid", pcolor: 0 }], bg: 0 },
  { ...defaultLook(), skin: 7, hair: "h_pixie", hairColor: 9, top: null, bottom: null, dress: { id: "d_overall", color: 9, pattern: "solid", pcolor: 0 }, shoes: { id: "s_boot", color: 16, pattern: "solid", pcolor: 0 }, acc: [{ id: "a_beanie", color: 4, pattern: "solid", pcolor: 0 }], bg: 1 }
];
var html = `<html><body style="margin:0;display:flex;flex-wrap:wrap;background:#333">${looks.map((l, i) => `<div style="width:300px">${renderLook(l, i === 3 ? { caption: { title: "Grandma\u2019s favorite grandkid", user: "tester", day: 4 } } : {})}</div>`).join("")}</body></html>`;
(0, import_fs.writeFileSync)(".harness/art.html", html);
