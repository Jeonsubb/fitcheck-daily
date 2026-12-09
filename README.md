<p align="center"><img src="docs/images/banner.jpg" alt="T.P.O: Time · Place · Occasion. A daily dress-up game in your Reddit comments." width="100%"></p>

<p align="center">
  <b><a href="https://www.reddit.com/r/TPOdaily/">Play on r/TPOdaily</a></b>
  &nbsp;·&nbsp; <a href="https://youtu.be/nFO8VaMJisk">Watch the 57-second demo</a>
  &nbsp;·&nbsp; <a href="https://devpost.com/software/t-p-o">Devpost</a>
  &nbsp;·&nbsp; <a href="https://developers.reddit.com/apps/fitcheck-daily">Devvit app</a>
</p>

# T.P.O

**Time · Place · Occasion.** A daily dress-up game that lives in a Reddit post.

Every day brings one situation that calls for a special look. You get 180 seconds to dress a chibi 3D character for it, the picture goes into the comments under your name, and upvotes pick the winner at 00:00 UTC.

<table>
  <tr>
    <td><img src="docs/images/cover.jpg" width="190" alt="Feed card: today's leader on the cover, today's situation as the cover line"></td>
    <td><img src="docs/images/edit.jpg" width="190" alt="Editor: four tools beside the stage, a suit and shades for meeting a secret billionaire dad"></td>
    <td><img src="docs/images/who.jpg" width="190" alt="Trying on the fox before buying it with coins"></td>
    <td><img src="docs/images/print-wear.jpg" width="190" alt="Trousers in a pixel print drawn by another player"></td>
    <td><img src="docs/images/runway.jpg" width="190" alt="The runway: today's leader gets the wide card with the crown"></td>
  </tr>
  <tr>
    <td align="center"><sub>The post in the feed</sub></td>
    <td align="center"><sub>Dress for it</sub></td>
    <td align="center"><sub>Or show up as a fox</sub></td>
    <td align="center"><sub>Wear someone's print</sub></td>
    <td align="center"><sub>Upvotes pick the winner</sub></td>
  </tr>
</table>

> _Your ex’s wedding. You’re a guest._
>
> _Court date for 47 parking tickets._
>
> _Abducted by aliens. First impressions matter._

## How a day goes

1. **Read the situation.** 30 situations rotate, one per day. A new post goes up by itself at 00:05 UTC.
2. **Dress for it in 180 seconds.** The clock runs on the server, so leaving doesn't pause it.
   - **Who**: human (girl or guy) or one of 8 animals, plus a backdrop.
   - **Face**: 8 expressions, 24 hairstyles, 10 hair colours, skin, brows, makeup.
   - **Wear**: 439 pieces across tops, bottoms, dresses and sets, outerwear, shoes and accessories. Each comes in 19 colours and 13 patterns.
   - **Prints**: wear a pattern another player drew, or draw your own.
   - The girl and the guy stand differently (feet together and a head tilt, or a wide stance), and every day has its own colour, so no two issues look alike.
3. **Post it.** The fit is rendered to a picture and posted from your account as a reply under the pinned runway comment, with a credit line (`T.P.O #2 · “…” · styled by u/you in 1:42`). Add a one-line caption and it stands as its own comment on the post.
4. **Walk the runway.** Every fit of the day is on the runway in 3D. Voting is just upvoting the comment.
5. **Crown at 00:00 UTC.** The most upvoted fit wins. The app announces the winner in the thread, the winner is the cover model of the next day's post until someone takes the lead, and user flair shows crowns and streak (`👑 3 · 🔥 5-day streak`).
6. **Old posts never dead-end.** A closed post shows its winner, links straight to today's post, and lets you try its situation as an unranked practice round.
7. **One card after you post**: your streak, the countdown to the crown, and links to your comment and to joining the subreddit.
8. **Back issues.** The start screen and the runway keep the last ten days, with their winners, one tap away.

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
- **Moderation.** Any player can flag a community print (⚑ on the tile). Flagged prints go to the top of the moderators' takedown menu (`T.P.O: remove a community print`), and a print flagged by three players comes down on its own. Removed prints can't be worn or revived.
- **The daily post can't silently stop.** The 00:05 UTC job posts each day; if it ever misses, the first person who opens an older post makes today's post (locked, so never twice), and moderators can check the schedule from the subreddit menu.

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

Bigger changes are designed first and reviewed by fresh-eyes reviewers before code; the design docs and reviews are in [docs/designs/](docs/designs/).

A local mock of the Devvit server runs the whole game without Reddit; see [docs/HANDOFF.md](docs/HANDOFF.md) for the harness, the Studio workflow and the design notes behind each version.

## Team

- **이준** ([@besummiiit](https://github.com/besummiiit)): game design, 3D character and wardrobe, Studio, coins and animals
- **전동훈** ([@Jeonsubb](https://github.com/Jeonsubb)): Reddit integration, community prints, magazine look, deploy

Made for Reddit's Game of the Day hackathon. BSD-3-Clause.
