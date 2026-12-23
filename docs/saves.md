# 🔖 Instagram saves library

Instagram has no way for apps to read your saved posts, so Dodo gets them two ways:

1. **Anything you share.** Share a post or reel to **#inbox** (Share → Discord). Dodo already summarizes it; now it also goes into your saves library, with that summary as its text.
2. **A one-time import.** `/saves` (or 🔖 in the routines menu) walks you through Instagram's **Download your information**: tick only **Saved**, pick **Format: JSON**, wait for the email, then drop the .zip into Dodo's DMs (or `/saves file:`). No need to unzip it. Importing again later is safe: saves you already have are skipped.

## What you get
- **Folders.** Your Instagram collections come over as folders. **Sort into folders for me** has the AI file the rest (40 at a time, your folders first, at most ~12 broad ones). Rename, remove (the saves stay), make new ones, move any save.
- **Search by meaning.** `/saves find: that pasta reel` or the 🔎 button. In #ask or DMs, questions that mention Instagram, reels or "my saves" are answered from your library, by DM.
- **Browse and Surprise me.** Page through everything or one folder, newest first.
- **Private.** Every card is only shown to you. **Delete library** removes it all.

## How it works (and what it costs)
- Instagram's file has links, saved dates and collections, **no captions**. Dodo reads each post's public preview text in the background, 4 a minute, and pauses for an hour if Instagram turns it away. Posts Instagram won't show without a login are still found by who posted them and their folder.
- Search uses Gemini embeddings (`GEMINI_EMBED_MODEL`, default `gemini-embedding-001`, 256 numbers per save). One request covers 100 saves, so 1,000 saves cost 10 requests. A search is 1 request. Limits: `GEMINI_EMBED_PER_MINUTE` (30) and `GEMINI_EMBED_PER_DAY` (900).
- The import writes 250 rows per transaction and yields in between, so the bot keeps answering on the 1 GB server.

Code: `src/library.ts` (parsing, zip reader, store, ranking), `src/saves.ts` (cards, buttons `lib:*`, background work).
