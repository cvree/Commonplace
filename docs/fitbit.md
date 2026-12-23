# Fitbit sync (Fitbit Air, any Fitbit, Pixel Watch)

Dodo can read your **steps, sleep and weight** from your watch every hour. Weight and sleep fill in your
⚖️ Weight and 😴 Sleep check-ins, so Dodo doesn't ask you something your watch already knows.
Steps show on your printout.

It uses the **Google Health API**, which replaced the old Fitbit Web API (Google turned that off on
Nov 2, 2026). It's **off** until you add two keys to `.env`. Nothing changes for anyone until then.

## Turn it on (about 10 minutes, once, works from a phone)

**Use the Google account your Fitbit app signs in with** for every step below. In the Cloud console on a
phone, tap your profile picture (top right) to check which account you're in.

1. Open <https://console.cloud.google.com/auth/overview> and tap **Get started**.
   - App name: `Dodo`. Support email: yours.
   - Audience: **Personal**. Only your own Google account can sign in, and Google skips the app review,
     the "unverified app" screen and the 7-day sign-out that test apps get.
   - Application type: **Desktop app**. Accept the terms and tap **Continue**.
   - Google makes a new project and shows the **Client ID** and **Client secret**. Copy both now
     (into Notes is fine). The secret isn't shown again.
   - Don't see **Personal**? Pick **External** instead, add your Google account under **Audience → Test users**,
     then tap **Publish app** on the Audience page (otherwise Google signs you out every 7 days). Make the client
     under **Clients → Create client → Desktop app**.
2. Make sure the new project is picked in the bar at the top, open
   <https://console.cloud.google.com/apis/library/health.googleapis.com> and tap **Enable**.
3. Open <https://console.cloud.google.com/auth/scopes>, tap **Add or remove scopes**, and tick these three
   (search "googlehealth"), then **Update** and **Save**:
   - `.../auth/googlehealth.activity_and_fitness.readonly` (steps)
   - `.../auth/googlehealth.sleep.readonly` (sleep)
   - `.../auth/googlehealth.health_metrics_and_measurements.readonly` (weight)
4. Open <https://console.cloud.google.com/compute/instances> (switch back to your **Dodo server's** project
   in the top bar), tap **SSH** on the Dodo VM and run:
   ```
   cd ~/dodo && bash deploy/fitbit.sh
   ```
   Paste the Client ID, press Enter, paste the Client secret (it stays hidden), press Enter. It saves both in
   `.env` and restarts Dodo. (By hand instead: put `GOOGLE_HEALTH_CLIENT_ID=` and `GOOGLE_HEALTH_CLIENT_SECRET=`
   in `~/dodo/.env`, then `sudo systemctl restart dodo`.)
5. In Discord, run `/server roles` to redraw the menu. A new **⌚ Fitbit sync** role appears in the welcome channel.
   Tap it and follow the DM: open the sign-in link, pick your Fitbit's Google account, tap **Allow**, and copy the
   `http://localhost/…` address you land on (the page won't load; that's expected). Tap **Paste the link** and paste it.
   Dodo syncs right away and then every hour.

## Good to know

- A **Personal** app works for your account only. For friends on your server, make an **External** app instead
  (step 1's fallback) and add them as test users; Google may show a "hasn't verified this app" screen, and since it's
  your own app, tap **Continue**.
- If Google ever signs Dodo out (you removed it at myaccount.google.com/permissions, or changed your password),
  Dodo DMs you a fresh sign-in card once and pauses syncing until you reconnect.
- If a read fails, the reason is in the server log: `sudo journalctl -u dodo | grep fitbit`.
- Your Fitbit app must sync with your phone for new data to show up.
