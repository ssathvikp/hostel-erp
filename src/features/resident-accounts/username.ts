/**
 * The name part of a resident's username, from a name in any Indian script:
 * "Arjun Nair" and "अर्जुन नायर" both start "arjun-". The database adds the
 * room, the bed and a number if it is taken.
 */
const NAME_MAX = 24;
/** When nothing in the name can be written in Latin letters. */
const NO_NAME = "resident";

/*
 * Nine Indian scripts sit in Unicode blocks of 128 laid out alike, from
 * Devanagari at U+0900 to Malayalam at U+0D00, so one table of offsets reads
 * them all.
 */
const FIRST_BLOCK = 0x0900;
const END_OF_BLOCKS = 0x0d80;
const BLOCK_SIZE = 0x80;
const TAMIL = 5;
/** Scripts that leave out the last "a" when spoken: Devanagari to Gujarati. */
const LAST_SILENT = 3;
const VIRAMA = 0x4d;

const CONSONANTS: Record<number, string> = Object.fromEntries(
  "k kh g gh n ch chh j jh ny t th d dh n t th d dh n n p ph b bh m y r r l l zh v sh sh s h"
    .split(" ")
    .map((letters, index) => [0x15 + index, letters]),
);
/** Letters with a dot below, and the Malayalam ones that carry no vowel. */
const MORE_CONSONANTS: Record<number, string> = {
  0x58: "q",
  0x59: "kh",
  0x5a: "g",
  0x5b: "z",
  0x5c: "r",
  0x5d: "rh",
  0x5e: "f",
  0x5f: "y",
};
const BARE: Record<number, string> = {
  0x7a: "n",
  0x7b: "n",
  0x7c: "r",
  0x7d: "l",
  0x7e: "l",
  0x7f: "k",
};
const MALAYALAM = 8;
const VOWELS = "a a i i u u ri l e e e ai o o o au".split(" ");
/** Independent vowels start at 0x05, their signs (without "a") at 0x3e. */
const FIRST_VOWEL = 0x05;
const FIRST_SIGN = 0x3e;
const SIGNS = "a i i u u ri ri e e e ai o o o au".split(" ");

function readWord(word: string): string {
  let text = "";
  /** A consonant carries "a" until a sign or a virama says otherwise. */
  let carries = false;
  let joined = false;
  let script = -1;
  for (const character of word.normalize("NFC")) {
    const code = character.codePointAt(0)!;
    if (code < FIRST_BLOCK || code >= END_OF_BLOCKS) {
      if (carries) text += "a";
      carries = false;
      text += character
        .normalize("NFKD")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      continue;
    }
    script = Math.floor((code - FIRST_BLOCK) / BLOCK_SIZE);
    const offset = (code - FIRST_BLOCK) % BLOCK_SIZE;
    const consonant =
      script === TAMIL && offset === 0x1a
        ? "s"
        : script === TAMIL && offset === 0x24
          ? "th"
          : (CONSONANTS[offset] ?? (script === MALAYALAM ? undefined : MORE_CONSONANTS[offset]));
    if (consonant) {
      if (carries) {
        text += "a";
        joined = false;
      }
      text += consonant;
      carries = true;
    } else if (offset === VIRAMA) {
      carries = false;
      joined = true;
    } else if (offset >= FIRST_SIGN && offset < FIRST_SIGN + SIGNS.length) {
      text += SIGNS[offset - FIRST_SIGN];
      carries = false;
      joined = false;
    } else {
      const other =
        offset >= FIRST_VOWEL && offset < FIRST_VOWEL + VOWELS.length
          ? VOWELS[offset - FIRST_VOWEL]
          : offset === 0x01 || offset === 0x02
            ? "n"
            : script === MALAYALAM
              ? BARE[offset]
              : undefined;
      if (other) {
        if (carries) text += "a";
        carries = false;
        joined = false;
        text += other;
      }
    }
  }
  // "अर्जुन" is Arjun, but "कृष्ण" is Krishna.
  if (carries && (script > LAST_SILENT || script < 0 || joined || text.length < 3)) text += "a";
  return text.replace(/(.h)\1/g, "$1").replace(/n(?=[pbm])/g, "m");
}

/** First and last name, or the first alone when both would be long. */
export function usernameName(fullName: string): string {
  const words = fullName
    .split(/[\s.,]+/)
    .map(readWord)
    .filter(Boolean);
  const names = words.filter((word) => word.length > 1);
  const [first, ...rest] = names.length > 0 ? names : words;
  if (!first) return NO_NAME;
  const both = rest.length > 0 ? `${first}-${rest.at(-1)}` : first;
  return both.length <= NAME_MAX ? both : first.slice(0, NAME_MAX);
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Whether the username still says their name, room and bed. Built as the database does. */
export function usernameIsCurrent(
  username: string,
  fullName: string,
  roomNumber: string,
  bedLabel: string,
): boolean {
  const room = `${roomNumber}-`;
  const bed = bedLabel.startsWith(room) ? bedLabel.slice(room.length) : bedLabel;
  const wanted = [usernameName(fullName), plain(roomNumber), plain(bed)].filter(Boolean).join("-");
  return username === wanted || username.replace(/-\d+$/, "") === wanted;
}
