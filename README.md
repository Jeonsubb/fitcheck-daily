# Fit Check — a daily dress-up runway in the comments

Every day drops a new **situation** with an absurd twist:

> *First day at your new job.* Your boss is a pigeon. He has opinions about your shoes.
> *First trip with your girlfriend.* She booked the campsite. It's inside an active volcano.
> *Alien abduction.* They take one human to represent Earth. It's you. Today.

Players dress a chibi 3D avatar for the situation, pick how today is going for them (smug, dead inside, panicking, main character…), post the fit, and **Reddit's own upvotes pick the winner.**

## How it plays
1. **Read the situation.** There are 30 situations in rotation, each one with a twist.
2. **Style a chibi 3D avatar.** Pick from 8 facial expressions. Drag to spin it. There are 8 hair styles and 10 hair colors. The face has skin, eye color, brows, eyeshadow, winged liner, blush, lips and freckles. The wardrobe has **300 items, 50 per category**: tops, bottoms, dresses/jumpsuits/sets, outerwear, shoes and accessories, covering the full range of a high-street fashion floor. Every garment comes in 19 colors × 6 patterns (stripes, dots, gingham, flowers, zigzag) with its own pattern color.
3. **Point details.** Tap anywhere on the 3D outfit to stick up to 8 decals (stars, hearts, patches, studs…). They wrap onto the garment surface. You can drag, resize and recolor them.
4. **Post your fit.** The look is rendered to an image and posted **as a comment from your account**, so the comment section literally becomes the runway.
5. **Upvotes decide.** At 00:00 UTC the most-upvoted fit wins. The winner gets a 👑 flair, the app announces them in the thread, and their fit is shown on the next day's post.

## Why it's built for Reddit
- **The comments are the game.** Voting is just upvoting, and arguing about fits is just replying.
- **Every day is a bit.** The situation sets up the joke, and the outfit is the punchline. People vote for the funniest *and* the best-dressed.
- **Retention.** Streaks, a crowns count, and yesterday's winner shown on every new post. A new post goes up automatically every day at 00:05 UTC.
- **Fair.** One fit per account per day, and every outfit is validated on the server.

## Art
The avatar is a chibi (about 2.3 heads tall), toon-shaded figure with ink outlines and an idle bounce, built with three.js. The head has 8 expressions. All 300 garments are generated from catalog parameters (fit, length, sleeve, neckline, leg shape…), so there are no hand-modelled meshes, and adding an item takes one data row. See [ASSETS.md](ASSETS.md).



## What a session looks like
1. **Feed card = a magazine cover.** Whoever is leading (or yesterday's winner) is the cover star under a big FIT CHECK masthead; today's situation is the cover line; two numbers (fits, time left); one button.
2. **Dressing room.** The character fills the top of the screen. Four tools on the left (Who, Face, Wear, Stick) each open a short row of tabs in the bottom sheet; clothes are one swipeable row with colors right under it. No tutorial screens: the situation chip is open on arrival and folds on first touch.
3. **Runway.** The leader gets a wide card, everyone else a two-column grid, your own fit is outlined. A bottom bar always shows your rank and what it pays.
4. **Results (once a day).** Rank, coins earned, progress to the next character, three things you can afford, then straight into today's situation.

## Built on Reddit, not next to it
- **Fits are real comments.** Every fit is a photo comment on the day's post, posted from the player's own account only when they tap Post, with an optional line of their own. Upvotes on those comments are the votes. The app pins one comment at the top that explains the runway.
- **Flair is the scoreboard.** Posting sets the player's flair to their crowns and current streak (`👑 2 · 🔥 5-day streak`).
- **Avatars.** The player's own Reddit avatar sits next to their rank.
- **Join from the runway.** A separate Join button subscribes the player to the subreddit so tomorrow's situation shows up in their feed. Reddit enables this once an app version is approved; before that the button points to the subreddit's own Join.
- **Scheduler.** 00:05 UTC: close yesterday, pay the whole runway, crown the winner, post today's cover.
- **User content.** Fits (comments), prints (pixel art anyone can wear), and the upvotes that decide everything.

## Coins, animals and community prints
- **Coins.** When a runway closes, every fit on it gets paid by final rank: 1st 300, 2nd 200, 3rd 150, 4th–10th 80, everyone else who posted 30. New players start with 100. A card shows yesterday's payout once.
- **Unlocks.** The cheaper half of each rack (25 per category) is free. Everything else costs 3× its catalog price. Try-ons are always free; a locked piece only has to be unlocked to post. The server re-checks ownership on submit.
- **Animals.** Cat, Dog, Bunny, Bear, Frog, Fox, Panda and Gorilla (120–400 coins). They wear every garment, hat and sticker; the Face tab switches skin tones for fur colors. Girl/Guy still sets the body shape.
- **Community prints (player-made assets).** The *Prints* tab is a 12×12 pixel editor in the garment palette. Published prints show up for everyone under *community print ✦* on any patternable piece. The maker earns 5 coins the first time each other player posts a fit wearing it that day. 3 new prints per player per day.

## Tech
Devvit Web · React 19 · three.js · Hono · Redis · media uploads · scheduler.
```
src/shared/catalog.json    300 items (6 × 50) with 3D params
src/shared/wardrobe.ts     palettes, expressions, 30 daily situations, look validation
src/client/three/doll.ts   parametric 3D doll + garment builders + sticker decals + snapshot
src/client/game.tsx        editor, confirm, runway
src/server/core/game.ts    upload → comment as user, upvote sync, daily winner, flair, streaks
```

## Commands
`npm run login` · `npm run dev` (playtest) · `npm run deploy`


## Studio — edit clothes, drawing style and situations without code

```
npm run studio:dev    # http://localhost:5310, rebuilds on every code change
npm run studio        # builds a single file, studio/index.html (opens with a double-click)
```

- **Items**: all 300 garments. Change the name, category, men's/women's section, base shape and parameters (len, fit, sleeve, collar…) and the 3D preview updates live. Duplicate, delete, add. Picking an item dresses it onto the preview without undressing the rest; the "Wearing" chips recolor or remove pieces.
- **Drawing style**: head size and height, chubbiness, leg length, outline and inner-line width/strength, shading bands, rim light, eye size and color, lashes, blush, bounce, skin tones, backdrops.
- **Situations**: the daily prompt (title + absurd twist). List order = day order.
- Edits auto-save in the browser. When done, **Export JSON** and drop the downloaded `catalog.json`, `style.json` and `situations.json` into `src/shared/`, then `npm run build`.

The game reads only those three files, so no code changes are needed.
