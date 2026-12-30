# A CREW team website

The official A CREW site: squad, goals, wins, rankings and match results, with a private admin panel at `/admin/`.
It is separate from the Veilé shop in the rest of this repository: its own pages, database and logins.

## Using the admin panel

| You want to… | Where |
|---|---|
| Add a goal, a win or a match played | **Players**: press + or −, or type the number. It saves by itself |
| Add, rename, renumber or delete a player, or change a photo | **Players**: *Add player*, *Edit* or *Delete* |
| Record, correct or delete a result | **Matches** |
| Add results from before the website, start a season, switch the current season | **Team & seasons** |
| Change the team name, homepage photo, logo, About page or social links | **Website** |
| Change your password, or add another admin | **Logins** |

Visitors with the site already open see changes within about 15 seconds.

**After a match, use one method, not both.** Either record the match and tick who played (goals, wins and
matches played are then filled in for you), or use the + buttons on the Players page.

**First login or forgotten password:** on the login page, choose *First time here, or forgot your password?* and
enter the private recovery code. Anyone with that code can take over the site, so keep it somewhere safe.

## How totals are worked out

* A player's total = what an admin typed + what they earned in recorded matches. Correcting or deleting a match updates it.
* Matches won, drawn and lost = recorded matches + the earlier results typed for that season.
* Team goals = the higher of "all player goals" and "all match scores" for the season, plus *Extra team goals*. The same
  goal is usually in both, so they are never added together.

## Security

* The server checks the login on every change. Visitors can only read.
* Passwords are stretched in the browser (PBKDF2, 600,000 rounds), then salted and hashed again before storage. Sessions
  use a cookie that page scripts can't read. Repeated wrong passwords are blocked for 15 minutes.
* The database itself also refuses negative numbers and duplicate jersey numbers.

## For developers

Cloudflare Worker (`src/worker.js`) + D1 database (`migrations/`) + plain HTML, CSS and JavaScript (`public/`), no build step.

```sh
npm install
echo 'RECOVERY_CODE=anything-for-local-use' > .dev.vars
npm run db:local && npm run dev      # local site
npm test                             # full browser test on a throwaway database (needs Playwright)
npm run shots -- some-folder         # screenshots at phone, tablet and desktop size
npm run deploy                       # publish
npx wrangler secret put RECOVERY_CODE   # change the recovery code
```
