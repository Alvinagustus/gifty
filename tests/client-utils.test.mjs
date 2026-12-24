import test from "node:test";
import assert from "node:assert/strict";
import { buildReceiptSummary } from "../client/src/utils/receiptSummary.js";
import {
  computeSplit,
  getSplitHeadline,
  parseAmount,
} from "../client/src/utils/splitMath.js";
import { formatTimeAgo } from "../client/src/utils/timeAgo.js";

test("formatTimeAgo: scales from minutes to days and tolerates bad or future dates", () => {
  const now = Date.parse("2026-12-24T12:00:00.000Z");
  const cases = [
    ["2026-12-24T11:59:30.000Z", "Just now"],
    ["2026-12-24T11:46:00.000Z", "14m ago"],
    ["2026-12-24T09:00:00.000Z", "3h ago"],
    ["2026-12-22T11:00:00.000Z", "2d ago"],
    ["2026-12-24T12:05:00.000Z", "Just now"],
    ["not a date", "Just now"],
    [undefined, "Just now"],
  ];
  for (const [createdAt, expected] of cases) {
    assert.equal(formatTimeAgo(createdAt, now), expected, String(createdAt));
  }
});

test("parseAmount: rounds to cents and rejects blank, negative and non-numeric input", () => {
  assert.equal(parseAmount(" 12.345 "), 12.35);
  assert.equal(parseAmount("0"), 0);
  for (const bad of ["", "  ", "-1", "abc", null, undefined, "Infinity"]) {
    assert.equal(parseAmount(bad), null, String(bad));
  }
});

test("getSplitHeadline: equal split, short and funded states", () => {
  const pledged = (pledge) => [{ id: "a", isIn: true, pledge }];

  assert.deepEqual(getSplitHeadline(computeSplit(100, pledged(null))), {
    status: "equal",
    label: "EACH PERSON OWES",
    amount: 100,
  });
  assert.deepEqual(getSplitHeadline(computeSplit(100, pledged(40))), {
    status: "short",
    label: "STILL NEEDED",
    amount: 60,
  });
  assert.equal(getSplitHeadline(computeSplit(100, pledged(100))).status, "funded");
});

test("buildReceiptSummary: lists only people who are in, with their share and link", () => {
  const gift = {
    title: "Kettle",
    price: 100,
    isFinal: true,
    url: "https://shop.example.com/kettle",
  };
  const room = {
    title: "Alex's Birthday",
    friends: [
      { id: "a", name: "Ana", isIn: true, pledge: 40 },
      { id: "b", name: "Budi", isIn: true, pledge: null },
      { id: "c", name: "Cy", isIn: false, pledge: null },
    ],
  };

  const summary = buildReceiptSummary({
    room,
    gift,
    split: computeSplit(gift.price, room.friends),
  });

  assert.match(summary, /ALEX'S BIRTHDAY/);
  assert.match(summary, /Gift: Kettle \(LOCKED WINNER\)/);
  assert.match(summary, /- Ana: \$40\.00 \(custom pledge\)/);
  assert.match(summary, /- Budi: \$60\.00 \(equal split\)/);
  assert.match(summary, /Link: https:\/\/shop\.example\.com\/kettle/);
  assert.doesNotMatch(summary, /Cy|Uncovered|Overfunded/);
});
