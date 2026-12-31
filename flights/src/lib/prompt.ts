/** What a visitor pastes into their own assistant. The columns match import/table.ts. */
export const assistantPrompt = (year: number) => `List every flight I took in ${year}.

Search everything you can access: my email, my calendar, files I've shared, and our past conversations. Look for airline confirmations, e-tickets, boarding passes, check-in reminders and trip receipts. If you can't access my email or calendar, tell me how to connect them or ask me to paste my flights.

Rules:
- One row per flight. Split connections into separate rows.
- Only include flights I actually took. Leave out canceled, changed and unused bookings, and flights booked for other people.
- Use the local departure date.
- Don't guess. If you don't know a value, leave it empty.

Reply with a CSV in a code block, using exactly these columns:

date,flight,from,to,airline,tail

- date: YYYY-MM-DD
- flight: airline code and number, like DL1234
- from and to: 3-letter airport codes, like ATL
- airline: the airline's name
- tail: the aircraft registration, like N123DL, only if it appears in my records`;
