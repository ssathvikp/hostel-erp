import { describe, expect, it } from "vitest";

import {
  canGoToEveryone,
  renderMessage,
  unknownFields,
  usesPersonalFields,
} from "@/features/resident-messages/render";
import { messageSchema } from "@/features/resident-messages/schemas";
import { MESSAGE_TEMPLATES } from "@/features/resident-messages/templates";
import { whatsappLink } from "@/lib/whatsapp";

const meera = {
  fullName: "Meera Iyer",
  roomNumber: "101",
  owed: 850050,
  link: "https://example.test/home/abc",
};

describe("filling in a message", () => {
  it("uses the first name, room, amount, link and hostel", () => {
    expect(
      renderMessage("Hi {name}, {amount} for {room} at {hostel}: {link} {name}", "Lake PG", meera),
    ).toBe("Hi Meera, ₹8,500.50 for 101 at Lake PG: https://example.test/home/abc Meera");
  });

  it("does not fill in what a name contains", () => {
    expect(renderMessage("Hi {name} $&", "PG", { ...meera, fullName: "{amount} X" })).toBe(
      "Hi {amount} $&",
    );
  });

  it("fills in only the hostel when there is no person", () => {
    expect(renderMessage("{hostel}: {name}", "PG")).toBe("PG: {name}");
  });

  it("names a field it does not know", () => {
    expect(unknownFields("Hi {nmae}, {room} {nmae} {Name}")).toEqual(["nmae", "Name"]);
    const result = messageSchema.safeParse({ title: "T", body: "Hi {nmae}", audience: "everyone" });
    expect(result.error?.issues[0].message).toContain("{nmae}");
  });

  it("has only templates it can fill in", () => {
    for (const template of MESSAGE_TEMPLATES) expect(unknownFields(template.body)).toEqual([]);
  });
});

describe("a message for a group", () => {
  it("is refused for personal text and for people who owe", () => {
    expect(usesPersonalFields("{hostel} is closed")).toBe(false);
    for (const field of ["{name}", "{room}", "{amount}", "{link}"]) {
      expect(canGoToEveryone({ body: field, audience: "everyone" }), field).toBe(false);
    }
    expect(canGoToEveryone({ body: "No water", audience: "floor" })).toBe(true);
    expect(canGoToEveryone({ body: "Please pay", audience: "owing" })).toBe(false);
    expect(canGoToEveryone({ body: "Please pay", audience: "overdue" })).toBe(false);
  });
});

describe("the form", () => {
  it("needs a floor or a room when that is the choice", () => {
    const base = { title: "T", body: "Hello\r\nall", audience: "floor" };
    expect(messageSchema.safeParse(base).error?.issues[0].path).toEqual(["floor"]);
    expect(messageSchema.parse({ ...base, floor: "0" })).toEqual({
      title: "T",
      body: "Hello\nall",
      audience: "floor",
      value: "0",
    });
  });

  it("allows 1000 characters and no more", () => {
    const body = (length: number) =>
      messageSchema.safeParse({ title: "T", body: "x".repeat(length), audience: "everyone" });
    expect(body(1000).success).toBe(true);
    expect(body(1001).success).toBe(false);
  });
});

it("carries line breaks, symbols, emoji and Indian scripts in the link", () => {
  for (const text of [
    "a\nb & c # d + e ? 50%",
    "💧 నీళ్లు రావు",
    "किराया बाकी है",
    "x".repeat(1000),
  ]) {
    const url = new URL(whatsappLink(text, "9876543210"));
    expect(url.pathname).toBe("/919876543210");
    expect(url.searchParams.get("text")).toBe(text);
  }
  expect(new URL(whatsappLink("hi")).pathname).toBe("/");
});
