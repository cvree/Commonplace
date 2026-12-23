# Fitbit sync (Fitbit Air, any Fitbit, Pixel Watch)

Dodo can read your **steps, sleep and weight** from your watch every hour. Weight and sleep fill in your
⚖️ Weight and 😴 Sleep check-ins, so Dodo doesn't ask you something your watch already knows.
Steps show on your printout.

It uses the **Google Health API**, which replaced the old Fitbit Web API (Google turned that off on
Nov 2, 2026). It's **off** until you add two keys to `.env`. Nothing changes for anyone until then.

## Turn it on (about 10 minutes, once)

1. Go to <https://console.cloud.google.com> and pick the project your Dodo server is in (or make a new one).
2. Search **Google Health API** → **Enable**.
3. Search **Google Auth Platform** (it used to be called "OAuth consent screen") → **Get started**:
   - App name: `Dodo`. Support email: yours.
   - Audience: **External**.
   - Under **Audience → Test users**, **add your own Google account** (the one your Fitbit app uses).
     Add anyone else on your server who wants sync, too.
   - Under **Data access**, add these three scopes:
     - `.../auth/googlehealth.activity_and_fitness.readonly`
     - `.../auth/googlehealth.sleep.readonly`
     - `.../auth/googlehealth.health_metrics_and_measurements.readonly`
4. **Clients → Create client** → Application type **Desktop app** → name it `Dodo` → **Create**.
   Copy the **Client ID** and **Client secret**.
5. On your server: `nano ~/dodo/.env` and fill in:
   ```
   GOOGLE_HEALTH_CLIENT_ID=the client id
   GOOGLE_HEALTH_CLIENT_SECRET=the client secret
   ```
   Then `sudo systemctl restart dodo`.
6. In Discord, run `/server roles` to redraw the menu. A new **⌚ Fitbit sync** role appears
   in the welcome channel. Tap it and follow the DM: open the sign-in link, tap Allow, and paste the
   `http://localhost/…` address you land on (the page won't load; that's expected).

## Good to know

- Google calls these "restricted" health scopes. For you and a few friends as **test users**, that's fine.
  Making it public for strangers would need Google's app review.
- Google may show a "Google hasn't verified this app" screen. It's your own app: tap **Continue**.
- If sync stops working, tap **Reconnect** on the Fitbit card in your DMs.
- Your Fitbit app must sync with your phone for new data to show up.
