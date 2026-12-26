# Tend: a personal project time tracker

A small, local-first web app for tracking time per project. No build step, no server, no account.

## Run it

Open `index.html` in any modern browser (double-click it). That's it.

If you prefer a local server (handy if you later want to add modules):

```bash
cd tend-time-tracker
python3 -m http.server 5173
# then open http://localhost:5173
```

## Features

- A card per project with its own timer: start, pause, resume, stop. Several can run at once.
- A note per session, typed right on the running card or edited later.
- Weekly goal per project, shown as a progress ring (weeks start Monday).
- Manual sessions: add, edit (date, start, end, break, note, project) or delete.
- Daily time bar chart (7, 14 or 30 days), stacked by project.
- Day-over-day panel: for each project, how much more or less time you spent than the day before, with days up and down, biggest jump and drop.
- Calendar heatmap of the last 26 weeks.
- Filter insights by project.
- Weekly review: where the hours went, which projects are behind or neglected against their goals, suggestions for what to shift next week, a breakdown by kind of work, and a note to self per week. A banner reminds you on Sundays and Mondays.
- Weekly report (weeks run Monday 00:00 to Sunday night): goals met, goal gap, done and missed, day by day, what to shift, copy or download as Markdown, and a Compare weeks table for the last 8 weeks.
- A running project shows a light travelling around its border; other rows step back while it runs.
- Focus mode: Pomodoro-style blocks (25 min by default) with breaks that are not counted, plus a soft chime.
- Idle nudge: if a timer runs longer than 2 hours (adjustable), Tend asks whether you're still working and lets you stop it 30 or 60 minutes in the past.
- Kinds of work: tag sessions (Deep work, Meetings, Admin, Creative, Learning, or your own list).
- Time-of-day heatmap: which hours of the week you work most, over the last 8 weeks.
- Energy rating: rate 1 to 5 when you stop a session; averages appear in the weekly review.
- **Settings** (top right) switches each of these extras on or off. Your data is kept either way.
- CSV export (or copy to clipboard) of the filtered session list.
- JSON backup and restore.
- Always opens in light mode, even if your browser or device is set to dark.

## Data

Everything is stored in your browser's `localStorage` under the key `tend.v1`.
It never leaves your machine. Clearing site data for the page erases it, so use
**Download backup** in the footer now and then.

The first launch shows sample projects so the charts aren't empty. Use
**Clear sample data** to start fresh.

## Files

- `index.html` – markup
- `styles.css` – design tokens and styles (mint, blush pink, silver beige, a little red)
- `app.js` – all logic, plain JavaScript

Fonts (Geist, Geist Mono) load from Google Fonts; without internet it falls back to system fonts.

## Use it from GitHub Pages

The app is plain static files, so GitHub Pages can serve it as-is:

1. Push this folder to a GitHub repository (public on a free account).
2. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. After a minute it is live at `https://<your-username>.github.io/<repo-name>/`.

### Bring your logged time with you

Browser storage belongs to each address, so the Pages link starts empty (with sample data).
In your current copy click **Download backup** (footer), then open the Pages link and click
**Restore backup** with that file. Projects, sessions, settings, tags and weekly notes all move over.

## Sync between devices (Supabase)

Tend can sync your laptop, phone and any other device through a free Supabase project.
Each person signs in with their email and sees only their own data.

One-time setup in your Supabase project:

1. **SQL Editor → New query**: paste `supabase/setup.sql`, press **Run**.
2. **Authentication → URL Configuration**: set **Site URL** to your Pages link
   (for example `https://rohitrjn.github.io/Tend-Clock/`) and add the same link under **Redirect URLs**.

Then open Tend, click **Sign in to sync**, enter your email and tap the link in the email on that device.
Do the same on your other devices. Sign-ins last a long time, so you rarely need to repeat it.

The project URL and publishable key live at the top of the sync section in `app.js`.
The publishable key is meant to be public; row-level security keeps each person's data private.
Never put the secret / service_role key in this app.
