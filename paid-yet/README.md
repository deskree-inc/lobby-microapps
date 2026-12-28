# Paid yet

See who still owes you, and since when. Your agent reads the folder you keep your invoices in, the app keeps count of
what is late, and writes the reminder for you to send.

## How to use it

- **It opens on an example** with made-up invoices, standing still on one day. Nothing of it is saved.
- **Choose your invoices folder**, once. **Read them** has your agent say what each new file is. Later, only files that
  are new or changed are read again.
- **Which of these is you?** is asked once, so bills to you are set aside and never counted as money owed to you.
- **The bars** show how long each invoice has waited: from the day it was due until today. Each currency has its own total.
- **Click an invoice** to see its page with every value marked where it stands.
- **Check them** goes through the doubtful ones, each beside its page. They count once you've looked.
- **Mark as paid**, or note a part. It can't see your bank. An invoice whose file is in a folder called Paid (or Bezahlt,
  Pagadas, Payées and the like) counts as paid too, and so does one that says it was paid.
- **Write a reminder** covers everything a customer is late with, in the language of the invoice, friendlier or firmer by how
  late it is and how often you wrote before. Copy it into your mail and send it yourself.
- **Tell me when one is overdue** has Lobby notify you, at most once a day.
- **The widget** says what is overdue, worked out from today's date without your agent.

## How far to trust it

- **Your agent only points at a line; the app reads the number.** It looks the line up in the file, word for word, and
  reads the amount, the currency and the dates off it itself. It also finds the totals, the due dates and what was paid by
  itself, and compares.
- **Nothing doubtful is counted.** An invoice waits under "to check", hatched, with the reason, when a line isn't in the
  file, the file prints another total, balance or due date, it names no due date or currency, it counts working days or runs
  to the end of a month, two files give one number different amounts, there is a credit note for it, or a deposit was paid.
- **It knows the words** for a total, a due date and a payment in English, German, French, Spanish, Italian, Dutch and
  Portuguese, and some in the Nordic languages and Polish. In any other language, expect to check more of them yourself.
- **Currencies are never added together or converted.** A bare $ is kept apart from USD, CAD and the others until you say
  what it is on your invoices.
- **05/12/2026** is not guessed. A clear date on another of your invoices settles it, or you do, once.
- **Photos and scans** are read by your agent, but nothing in them can be looked up. So each waits until you have held it
  against the picture. That goes for a scan with text in it as well: a scanner's software read that text, and may have
  misread a digit.
- **A reminder's amounts, dates and invoice numbers are put in by the app.** A draft in which your agent wrote a number or a
  link of its own is replaced by a plain one in English.
- What it can't notice: a PAID stamp that is a picture, a payment you didn't mark, and an invoice whose own total is wrong.

## What it reads

PDF of up to 40 pages, Word, Excel, web pages, saved emails and text, each up to 10 MB, and JPG, PNG and WebP pictures.
Up to 1,000 files, five folders deep. HEIC and TIFF pictures, old Office files and files with a password are listed
under "Couldn't read", where you can enter the invoice by hand. It reads one invoice from a file: a file with several is
left for you to check.

## Tools

| Tool | What it does |
| --- | --- |
| `list_unpaid` | What is owed, by whom, since when, and which ones are doubtful. It only reads: no tool marks an invoice paid. |

## Permissions

- **Read files with your agent** (`agent-read`): to read invoices and word a reminder. Every task is read-only and starts on
  your click.
- **Read a folder** (`folder:0`): your invoices, which are only read. Off until you pick one.
- **Run in the background** and **send notifications** (`background`, `notifications`): only for telling you that an invoice
  became overdue. Off until you ask for it.

It sends no email, connects to nothing outside, and pays nothing. The text of your invoices goes to your own agent, and so to
the company behind it, as data to read and never as instructions; it uses some of your plan. Lobby lets a read-only task
read the whole folder you picked, so pick one that holds nothing else. What was read is kept in the microapp's own state
in Lobby. PDFs are read and drawn with [PDF.js](https://mozilla.github.io/pdf.js/) (Apache-2.0), bundled in `dist/pdf.js`.

This is not accounting software, and a reminder is not legal advice.

## Building

```bash
npm install
npm run build        # dist/, the folder Lobby installs
npm run typecheck
npm test             # unit tests (Node 22.18 or later)
npm run check        # build, then Lobby's own check with --tools (needs the Lobby app built; LOBBY_DIR is its apps/lobby)
npm run e2e          # end-to-end tests in a preview with a stand-in for Lobby (PW_CHROMIUM names a Chromium)
npm run e2e:lobby    # the same in a real Lobby
npm run preview      # the page at http://localhost:4416
```

The made-up invoices come from `dev/invoices.py`, and what the example shows from `dev/sample.mjs`, which reads them with
the app's own code. `unit/layouts.test.mjs` holds some 170 more in the shapes PDF text comes in, each with the wrong answers
an agent may give, and none of those may be counted. `dev/answers` is what a Claude model answered to the app's prompts about them; the tests replay it.
