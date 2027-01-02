import { describe, expect, it } from "vitest";

import {
  canGoToEveryone,
  formatDue,
  renderMessage,
  titleFrom,
  unknownFields,
  usesPersonalFields,
} from "@/features/resident-messages/render";
import { messageSchema } from "@/features/resident-messages/schemas";
import { FEE_MESSAGES, MESSAGE_TEMPLATES } from "@/features/resident-messages/templates";
import { whatsappLink } from "@/lib/whatsapp";

const request = {
  request_id: "11111111-1111-4111-8111-111111111111",
  kind: "general",
  residents: "22222222-2222-4222-8222-222222222222",
};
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
    const result = messageSchema.safeParse({
      ...request,
      body: "Hi {nmae}",
      audience: "everyone",
    });
    expect(result.error?.issues[0].message).toContain("{nmae}");
  });

  it("has only templates it can fill in", () => {
    for (const template of MESSAGE_TEMPLATES) expect(unknownFields(template.body)).toEqual([]);
    for (const kind of ["fee_reminder", "fee_pending"] as const) {
      expect(unknownFields(FEE_MESSAGES[kind].body, kind)).toEqual([]);
    }
  });

  it("has a due date only in a fee message", () => {
    expect(unknownFields("{date}")).toEqual(["date"]);
    expect(unknownFields("{date}", "fee_pending")).toEqual([]);
    expect(formatDue("2027-09-05")).toBe("5 Sep 2027");
    expect(renderMessage("by {date}", "PG", { ...meera, due: "2027-01-05" })).toBe("by 5 Jan 2027");
  });

  it("names a message after its first line", () => {
    expect(titleFrom("{hostel}: no water tomorrow.\nSorry")).toBe("no water tomorrow.");
    expect(titleFrom("{name}\n{link}")).toBe("Message");
    expect([...titleFrom("నీ".repeat(80))]).toHaveLength(60);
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
    expect(canGoToEveryone({ body: "Come down", audience: "chosen" })).toBe(false);
  });
});

describe("the form", () => {
  it("needs a floor or a room when that is the choice", () => {
    const base = { ...request, title: "T", body: "Hello\r\nall", audience: "floor" };
    expect(messageSchema.safeParse(base).error?.issues[0].path).toEqual(["floor"]);
    expect(messageSchema.parse({ ...base, floor: "0" })).toMatchObject({
      title: "T",
      body: "Hello\nall",
      audience: "floor",
      value: "0",
    });
  });

  it("needs someone to send to, and reads the ids it was given", () => {
    const base = { ...request, body: "Hello", audience: "chosen" };
    expect(messageSchema.safeParse({ ...base, residents: "" }).success).toBe(false);
    expect(messageSchema.safeParse({ ...base, residents: "x,y" }).success).toBe(false);
    expect(messageSchema.parse({ ...base, again: request.residents })).toMatchObject({
      title: "Hello",
      residents: [request.residents],
      again: [request.residents],
      sms: false,
      repeat: false,
    });
  });

  it("allows 1000 characters and no more", () => {
    const body = (length: number) =>
      messageSchema.safeParse({ ...request, body: "x".repeat(length), audience: "everyone" });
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
