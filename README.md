# Section B timetable

Live Term III timetable for PGDM-HRM Section B, MDI Gurgaon. It is a plain web page: no build step, no server and no keys.

- The page reads the "All sessions" tab of the class Google Sheet every 30 seconds and shows it. It never writes to the sheet.
- The sheet must be shared as "Anyone with the link: Viewer". If it is not, the page shows a message and a link to the sheet.
- The clock is always India time. The arc is the teaching day, the sun marks the current time, and the background follows the sky.
- On a phone, use "Add to Home Screen" to open it like an app.
- To see how the page looks at another time, add `?at=2027-01-05T10:52` to the address.
- To use another sheet, change `SHEET_ID` and the two tab numbers at the top of `app.js`.

Fonts: Bodoni Moda and Jost, both under the SIL Open Font License (see `fonts/`).
