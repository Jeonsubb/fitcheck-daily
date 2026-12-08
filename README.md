# T.P.O

**Time · Place · Occasion.** A daily dress-up game that lives in a Reddit post.

Every day brings one situation with a twist. You get 180 seconds to dress a chibi 3D character for it, the picture goes into the comments under your name, and upvotes pick the winner at 00:00 UTC.

<table>
  <tr>
    <td><img src="docs/images/cover.jpg" width="200" alt="Feed card: today's leader on the cover, today's situation as the cover line"></td>
    <td><img src="docs/images/who.jpg" width="200" alt="Editor: four tools beside the stage, animal characters in the sheet"></td>
    <td><img src="docs/images/print-wear.jpg" width="200" alt="Wearing a community print drawn by another player"></td>
    <td><img src="docs/images/confirm.jpg" width="200" alt="The picture that gets posted, with an optional one-line comment"></td>
  </tr>
  <tr>
    <td align="center"><sub>The post in the feed</sub></td>
    <td align="center"><sub>Who are you today</sub></td>
    <td align="center"><sub>Wearing someone's print</sub></td>
    <td align="center"><sub>Your fit, ready to post</sub></td>
  </tr>
</table>

> _“I'm just grabbing my hoodie back” after a breakup._
>
> _First trip with your girlfriend. She booked the campsite. It's inside an active volcano._
>
> _2 AM. Your ex just texted “u up?”_

## How a day goes

1. **Read the situation.** 30 situations rotate, one per day. A new post goes up by itself at 00:05 UTC.
2. **Dress for it in 180 seconds.** The clock runs on the server, so leaving doesn't pause it.
   - **Who**: human (girl or guy) or one of 8 animals, plus a backdrop.
   - **Face**: 8 expressions, 24 hairstyles, 10 hair colours, skin, brows, makeup.
   - **Wear**: 439 pieces across tops, bottoms, dresses and sets, outerwear, shoes and accessories. Each comes in 19 colours and 13 patterns.
   - **Prints**: wear a pattern another player drew, or draw your own.
3. **Post it.** The fit is rendered to a picture and posted as a comment on today's post, with an optional one-line caption and a credit line (`T.P.O #2 · “…” · styled by u/you in 1:42`).
4. **Walk the runway.** Every fit of the day is on the runway in 3D. Voting is just upvoting the comment.
5. **Crown at 00:00 UTC.** The most upvoted fit wins. The app announces the winner in the thread, the winner is the cover model of the next day's post until someone takes the lead, and user flair shows crowns and streak (`👑 3 · 🔥 5-day streak`).

## Coins, animals and prints

- Every fit on a closed runway earns coins by rank: 300 / 200 / 150 / 80 for 4th–10th / 30 for everyone else. New players start with 100.
- Coins buy animal characters: cat and dog 120, bunny 150, bear and frog 200, fox 250, panda 300, gorilla 400. You can try any of them before buying.
- **Clothes are always free.**
- **Community prints**: draw a 12×12 pixel tile in the garment palette (up to 3 a day) and publish it. Anyone can wear it on any garment that takes a pattern. Each time another player posts a fit wearing your print, you get 5 coins (once per player per day).

## Why it's a Reddit game

- **The comment section is the runway.** Fits are picture comments, votes are upvotes, arguing about fits is replying.
- **One post a day, made by the app.** A pinned comment on each post explains the rules; the winner is announced in the same thread.
- **Your name stays on your fit.** The credit line names the player even when the app account has to post the picture.
- **Deletes are respected.** Delete your fit comment and it leaves the runway (`onCommentDelete` trigger), so you can post again.
- **Fair.** One fit per account per day, and the server validates every look and every purchase.

## Built with

[Devvit Web](https://developers.reddit.com/docs) 0.15 · React 19 · three.js · Hono · Redis · media uploads · scheduler · triggers.

The character and all 439 garments are generated in code from catalog parameters (fit, length, sleeve, neckline, leg shape…). There are no model files, and a new item is one row in `catalog.json`. Rendering is toon shading with ink outlines and pen hatching in the shadows. See [docs/ASSETS.md](docs/ASSETS.md).

```
src/
  client/
    splash.tsx           feed card (magazine cover)
    game.tsx             intro → editor → confirm → runway
    three/doll.ts        parametric 3D character, garment builders, picture snapshot
    three/ink.ts         ink-line post pass
    magazine.css         the magazine look, layered over index.css
    studio/              Studio: edit items, drawing style and situations without code
  server/
    core/game.ts         post fit as comment, scores, daily winner, coins, flair, prints
    core/post.ts         daily post
    routes/              api, scheduler, triggers, moderator menu
  shared/
    catalog.json         439 items with 3D params
    situations.json      30 daily situations, in day order
    style.json           drawing-style knobs
    wardrobe.ts          palettes, faces, hair, look validation
    economy.ts           coins, animals, prints, credit line (unit tested)
```

## Develop

```
npm install
npm run dev            # devvit playtest on a test subreddit
npm run build
npm run test:types && npm run lint && npm run test:unit
npm run studio:dev     # Studio at http://localhost:5310
```

Pushing to `main` runs CI and deploys to the test subreddit (`.github/workflows/deploy.yaml`, needs the `DEVVIT_TOKEN` secret).

A local mock of the Devvit server runs the whole game without Reddit; see [docs/HANDOFF.md](docs/HANDOFF.md) for the harness, the Studio workflow and the design notes behind each version.

## Team

- **이준** ([@besummiiit](https://github.com/besummiiit)): game design, 3D character and wardrobe, Studio, coins and animals
- **전동훈** ([@Jeonsubb](https://github.com/Jeonsubb)): Reddit integration, community prints, magazine look, deploy

Made for Reddit's Game of the Day hackathon. BSD-3-Clause.
