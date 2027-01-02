# How the app looks, and why

Black, white and grey, with one red that always means a problem. The mark is a
tag from the key rack behind a hostel's desk.

## Colour

| Colour    | Name (Tailwind)                   | Used for                       |
| --------- | --------------------------------- | ------------------------------ |
| `#111111` | `brand-600`, `slate-900`          | Main buttons, text             |
| `#242424` | `brand-800`                       | Sidebar and dark headers       |
| `#F5F5F5` | `slate-50`                        | The page behind everything     |
| `#FFFFFF` | `white`                           | Cards                          |
| `#D4D4D4` | `slate-200`, `slate-300`          | Borders                        |
| `#DC2626` | `red-600`; `red-700` for text     | Problems that need someone now |
| `#16A34A` | `green-600`; `green-700` for text | Rent that is paid              |

The green and the red of rent are also the two `tone`s of `Tile` and `Figures`:
`paid`, and `late` for money still to come or work past its target.

Black is for the main action and emphasis. Grey is for structure. Red is for
rent overdue, work past its target, something broken or failed, an urgent
complaint, and buttons that cannot be undone.

Ordinary waiting work is never red: a payment to confirm, a message to answer,
a worker to choose, a person to call. If red is used for those, it stops
meaning "act now".

Links are black, so they are underlined. Values are in `src/app/globals.css`.

## Type

One family, **Anek** by Ek Type, made for Indian scripts and Latin together.
A name in Telugu or Hindi therefore looks at home beside English. The Indian
scripts are downloaded only when a page contains them.

| Text                          | Size on a phone / desktop | Class                 |
| ----------------------------- | ------------------------- | --------------------- |
| Page title (`PageHeader`)     | 24 / 30 px                | `text-2xl`/`text-3xl` |
| A section on the page         | 18 px                     | `text-lg`             |
| A section inside a card       | 16 px                     | `text-base`           |
| Everything else               | 14 px                     | `text-sm`             |
| Notes, and labels in a figure | 12 px                     | `text-xs`             |

All titles are `font-semibold` in `slate-900`. What someone types is 16 px on
phones, because iOS zooms into anything smaller.

## Shared pieces

Use these before writing your own (`src/components/ui`, `src/components/shell`).

- `PageHeader`: title, one line about the page, buttons. `back` adds the link to
  the list above, for a page that is not in the menu. `BackLink` is that link by
  itself. No arrows typed into the text.
- `SectionHeader`: a section's title, line and buttons. `inside` when it heads a
  card.
- `FilterTabs`: two to four views of one list ("Inside now", "Everyone").
- `Table`: rows become cards on phones. Give every `Td` a `label`, and one of
  them `phone="title"`. `dense` puts up to four short values on one line, for
  long lists. Colours and wrapping given to a `Td` or `Tr` win over the table's.
- `EmptyState`, `Alert`, `Badge`, `Pager`, `PhoneLink`, `DayPicker`.
- A field is as tall as a button, 44 px on phones and 40 px on desktop, so the
  two line up in a row. Drop-downs share one arrow (`select-arrow`).

Cards are padded `p-5 sm:p-6`; a short card or a list item `p-4`. Sections are
`space-y-8` apart, cards `space-y-6`.

On phones everything to tap is 44 px tall. A link inside a card may look
smaller, if the area around it is part of it: give a text link the class `tap`,
or let it cover its row (`relative` on the row, `after:absolute after:inset-0`
on the link).

Names, emails and pasted links can be one very long word. Text breaks by itself;
what stops it is a column or row that grows with its content. Write
`minmax(0,1fr)`, not `1fr`, and put `min-w-0` on the part of a row that holds
words. `tests/e2e/long-text.spec.ts` checks two such pages.

## Getting around

The side menu (desktop) marks the open page with a white bar on dark. The tab
bar (phones) marks it with a line on top and heavier text, so never by colour
alone. Its six tabs were chosen by the owner: Home, Residents, Fees, Complaints,
Messages, More.

## Shapes

- `panel`: a white card with a grey border and no shadow.
- `figures`: a row of numbers on one sheet, divided by hairlines. Use it with
  `Tile`, or `Figures` when the numbers are links. Do not make one card each.
- **Bed board** (`BedBoard`): every bed as a slot, by floor and room. It is the
  one thing on the dashboard that should be remembered; keep the rest quiet.
  Red is rent pending (due or not), green is paid, black has no bill yet, white
  is empty and hatched is out of service.

## Words

Sentence case. No capitals for labels. Say what a button does ("Send reply"),
and use the same words for the result.

Phone first: check every page at 375 px, then at 1280 px. Colour is never the
only sign: free beds are outlined and closed beds are hatched.
