# A CREW player statistics

A football statistics website for A CREW: every player's goals and wins, two leaderboards (Top Goal Scorers and
Most Wins), and a private admin panel at `/admin/`. It is separate from the Veilé shop in the rest of this
repository: its own pages, database and logins.

## Using the admin panel

* **Players:** press + or −, or type a number, to update goals and wins. It saves by itself.
  Use *Add player*, *Edit* (name, goals, wins, photo) and *Delete* for everything else.
* **Logins:** change your password, or add and remove other admins.
* Visitors with the site already open see changes within about 15 seconds.
* **First login or forgotten password:** on the login page, choose *First time here, or forgot your password?* and
  enter the private recovery code. Anyone with that code can take over the site, so keep it somewhere safe.

Players with equal totals share a position in the rankings.

## Security

* The server checks the login on every change. Visitors can only read.
* Passwords are stretched in the browser (PBKDF2, 600,000 rounds), then salted and hashed again before storage. Sessions
  use a cookie that page scripts can't read. Repeated wrong passwords are blocked for 15 minutes.
* The database itself also refuses negative numbers.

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
