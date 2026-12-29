# Section B timetable

Live Term III timetable for PGDM-HRM Section B, MDI Gurgaon. It is a plain web page: no build step, no server and no keys.

- The page reads the "All sessions" tab of the class Google Sheet every 30 seconds and shows it. It never writes to the sheet.
- The sheet must be shared as "Anyone with the link: Viewer". If it is not, the page shows a message and a link to the sheet.
- The clock is always India time. The arc is the teaching day, the sun marks the current time, and the background follows the sky.
- On a phone, use "Add to Home Screen" to open it like an app.
- The sky follows the real weather in Gurgaon, from [Open-Meteo](https://open-meteo.com/) (free for non-commercial sites, no key, needs the credit in the footer). If it does not answer, the sky is the ordinary one. To try one out, add `?sky=rain&feels=8`. `sky` can be clear, cloud, fog, rain or storm. To turn it off, remove the `weather.js` line from `index.html`.
- To see how the page looks at another time, add `?at=2027-01-05T10:52` to the address.
- To use another sheet, change `SHEET_ID` and the two tab numbers at the top of `app.js`.

## Stickers

The date picks the day's stickers.

- Drawn stickers are in `stickers/`. To add one, put the picture there and add a line to `stickers/list.json`. `lines` are what it says when tapped.
- `stage.js` is what happens on the clock now and then. Cut-outs of classmates take part in it. They are not in this repository. They belong in a separate one, `sectionb-stickers`, with its own `list.json`. Without it the drawings do everything.
- Add a picture of a person only after they have agreed to that exact picture being on a public page.
- If someone objects, delete the `sectionb-stickers` repository and make it again without their picture. Reverting a commit would hide the picture but leave it in the public history.
- `DRAWINGS` and `PEOPLE` at the top of `app.js` turn either kind off when set to `''`.

Fonts: Bodoni Moda and Jost, both under the SIL Open Font License (see `fonts/`).
