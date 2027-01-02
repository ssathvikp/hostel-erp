import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

/**
 * A signed-in resident's address works only with their cookie. The database
 * cannot see the cookie, so each action must check it first.
 */
it("checks the phone in every action that takes a resident's token", () => {
  const actions = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts"))
    .map((file) => ({ file, code: readFileSync(join("src", file), "utf8") }))
    .filter(({ code }) => code.startsWith('"use server"'))
    .flatMap(({ file, code }) =>
      code
        .split(/^export async function /m)
        .slice(1)
        .map((body) => ({ name: `${file}: ${/^\w+/.exec(body)![0]}`, body })),
    )
    .filter(({ body }) => body.includes('"resident_home'));
  expect(actions.length).toBeGreaterThanOrEqual(15);
  const unchecked = actions.filter(({ body }) => {
    const check = body.indexOf("await requireOwnPhone(");
    return check < 0 || check > body.indexOf('"resident_home');
  });
  expect(unchecked.map(({ name }) => name)).toEqual([]);
});
