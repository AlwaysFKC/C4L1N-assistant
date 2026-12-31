# CALIN (the assistant)

CALIN is a small helper in the corner of the app. It gives ready-made answers; it does not use AI and makes
no network requests, so it works offline and sends nothing anywhere.

## How it works

1. **Intent.** `detectIntent` normalizes the text (lower case, no accents) and counts keyword matches
   for each topic, in English and Spanish. The topic with the most matches wins; no match means "unknown".
2. **Reply.** `reply` picks an answer for the topic. Some answers change with your data: events today,
   the next event, counts of notes and files, signed in or not. Some topics have two variants that
   alternate, so asking twice does not repeat the same sentence.
3. **Text.** The reply is a translation key plus values, so it appears in the user's language.

Code: `src/assistant/engine.ts` (pure, tested), `src/ui/assistant/` (panel and live data).

## Topics

Greeting, today, next event, tasks, summary, writing notes, uploading files, calendar, sync, search,
installing the app, backup, thanks, help. Anything else gets a short list of what it can do.

## Adding a topic

1. Add the intent and its keywords in `engine.ts` (`Intent`, `KEYWORDS`, `ORDER`) and a case in `reply`.
2. Add the reply text to `src/i18n/en.ts` and `es.ts`.
3. Optionally add a shortcut button in `SHORTCUTS`.
4. Add a phrase for it in `engine.test.ts`. The tests check that every reply exists in both languages
   and that every `{placeholder}` has a value.

## Not included

Free conversation. If you want that later, a language model could be added as an optional mode that
the user turns on and brings their own key for; the ready-made answers would stay as the default.