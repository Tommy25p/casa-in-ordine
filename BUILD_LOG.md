# Casa in ordine · build log (v0)

**Live:** https://tommy25p.github.io/casa-in-ordine/ · **Code:** https://github.com/Tommy25p/casa-in-ordine
**Siri link format:** `https://tommy25p.github.io/casa-in-ordine/?who=1&add=<spoken text>` (partner: `who=2`)

Working title. Phone-first web app: household expenses added by voice through a Siri Shortcut, with a weekly spending limit until rent day, a bill calendar, and a Mama card after the result.

## What v0 does
- **Voice entry.** A Siri Shortcut asks "Quanto e per cosa?", then opens `<app>/?who=1&add=<spoken text>`. The app reads the text, saves the expense, and shows a confirmation with Undo. A partner uses `who=2`.
- **Parser.** Reads Italian amounts in digits or words ("12", "45,50", "1.500", "dodici", "ventidue"), "ieri" for yesterday, income words (entrata, stipendio, rimborso), and maps keywords to 8 categories (Casa, Bollette, Fuori casa, Trasporti, Salute, Svago, Spesa, Altro).
- **Weekly limit.** (monthly income − rent − fixed bills + extra income − spending since the last rent day) ÷ weeks left until rent day. A simple estimate, labelled as general information.
- **Bill calendar.** Rent and fixed bills, next 35 days, with "tra N giorni" chips.
- **Chart.** Spending by category since the last rent day.
- **Mama card.** Labelled "Pubblicità · Mama Insurance", shown after the result, never mid-task. It shows "from €4.99 a month for tenants" (case brief) and the share of the user's own rent. "No grazie" has the same weight as the quote button and hides the card for 30 days. Quote link uses the case UTM tags: `utm_source=mama_tools&utm_medium=casa_in_ordine&utm_campaign=albert_bdd`.
- **Why free.** "Mama vende assicurazioni casa: guadagna solo se un giorno scegli una sua polizza. Non vendiamo i tuoi dati."
- **Consent.** Optional, unticked email consent, separate from the task, with an equally easy revoke. The wording, time and channel are stored.
- **Funnel events.** open → setup_done (activation) → expense_added (voice / manual) → card_seen → quote_click → consent_given, shown on the Dati screen.
- **Privacy.** No account. All data stays in the browser (localStorage). "Cancella tutti i dati" with a confirm step.
- **Demo mode.** "Prova con dati di esempio" loads a two-person household for the live demo.

## Key decisions
1. **Web app plus Siri Shortcut, no native app.** A Shortcut can open a link, so voice entry works without the App Store.
2. **No server in v0.** Data stays on the phone. This avoids sign-up before value and keeps the GDPR footprint minimal.
3. **Google Assistant and Alexa left out of v0.** Google's third-party voice actions appear to be gone (to verify). Alexa needs a skill and a server. Both are v2.
4. **Klarna left out of v0.** Future partner. Instalment suggestions count as credit, so the rules need checking first.
5. **No coverage claims.** The case files do not list what each Mama plan covers, so the card only states the price from the case brief.

## Known limits
- **Siri not tested on a real iPhone yet.** The link format was tested in a browser by simulating the Shortcut.
- **The app must be opened in Safari.** A Home Screen web app on iOS keeps separate storage from Safari, so voice entries would not show up there.
- **Every voice entry opens Safari briefly.** v1 could post to a small server so Siri confirms without opening the app.
- **Funnel numbers are per phone only.** A shared dashboard (for example PostHog's free tier) is still to decide.
- **Deployed on GitHub Pages (4 Dec 2026).** The simulated Siri link was tested on the live site. Not yet tested with a real Shortcut on an iPhone.

## Tools used
Claude Code (Opus) wrote and tested the code. Plain HTML, CSS and JavaScript, no framework. Tested in the Claude desktop browser pane at phone width.

## Next steps
1. Build the Shortcut on an iPhone and test it end to end.
2. Run 5 outside tests. Ask "Did anything feel like an ad or a trick?" and "Did you understand why it's free?"
3. Choose the analytics tool and the tool name.
4. v1: Siri confirmation without opening Safari, Alexa skill, Klarna instalments (after the rules check).
