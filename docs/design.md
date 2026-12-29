# How the app looks, and why

The look comes from an Indian hostel: a corridor wall painted bottle green to
the shoulder and white above, and the key rack behind the desk.

## Colour

| Name (Tailwind)      | Used for                                                    |
| -------------------- | ----------------------------------------------------------- |
| Bottle green `brand` | The painted sidebar and headers, buttons, links, taken beds |
| Whitewash `slate-50` | The page behind everything                                  |
| Marigold `amber-400` | Only what is waiting for someone, and the line on the wall  |
| Red                  | Only what is late, wrong or cannot be undone                |

If marigold is used for decoration, it stops meaning "look here". Do not.
The values are in `src/app/globals.css`.

## Type

One family, **Anek** by Ek Type, made for Indian scripts and Latin together.
A name in Telugu or Hindi therefore looks at home beside English. The Indian
scripts are downloaded only when a page contains them.

## Shapes

- `panel`: a flat white sheet. No border or shadow.
- `figures`: a row of numbers on one sheet, divided by hairlines. Use it with
  `Tile`, or `Figures` when the numbers are links. Do not make one card each.
- `dado`: the painted line under a green header.
- **Bed board** (`BedBoard`): every bed as a slot, by floor and room. It is the
  one thing on the dashboard that should be remembered; keep the rest quiet.

## Words

Sentence case. No capitals for labels. Say what a button does ("Send reply"),
and use the same words for the result.

Phone first: check every page at 375 px, then at 1280 px. Colour is never the
only sign: free beds are outlined and closed beds are hatched.
