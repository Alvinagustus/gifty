import { selectActiveGift } from "../shared/giftRules.mjs";
import { makeInitials } from "./identity.mjs";
import { upsertFriend, upsertPitch } from "./roomModel.mjs";

const MINUTE_MS = 60_000;

export function buildSeedPitches(hostId, hostName) {
  const now = Date.now();
  const minutesAgo = (minutes) => new Date(now - minutes * MINUTE_MS).toISOString();
  return [
    {
      id: "p-1",
      title: "Local Ceramic Pour-Over Workshop (2 Seats)",
      price: 95,
      url: "https://tanahclay.example.com/weekend-wheel",
      image: null,
      tag: "#Experience",
      pitchedBy: "Nadia",
      pitchedById: "nadia",
      createdAt: minutesAgo(14),
      note: "Zero physical clutter. Alex mentioned wanting to make their own morning coffee dripper.",
      upvotes: [hostId, "nadia"],
      stamp: null,
      locked: false,
      tilt: "-0.6deg",
    },
    {
      id: "p-2",
      title: "Kinfolk Table Hardcover + Maldon Sea Salt Trio",
      price: 78,
      url: "https://kinfolk.example.com/table-bundle",
      image: null,
      tag: "#Consumable",
      pitchedBy: hostName,
      pitchedById: hostId,
      createdAt: minutesAgo(22),
      note: "Looks great on the kitchen counter and the flaky salt actually gets used up.",
      upvotes: [hostId],
      stamp: null,
      locked: false,
      tilt: "0.7deg",
    },
    {
      id: "p-3",
      title: "Fellow Stagg EKG Matte Black Kettle",
      price: 165,
      url: "https://fellowproducts.example.com/stagg-ekg",
      image: null,
      tag: "#Upgrade",
      pitchedBy: "Nadia",
      pitchedById: "nadia",
      createdAt: minutesAgo(31),
      note: "Sleek upgrade, though slightly above our $90 target unless everyone chips in.",
      upvotes: ["nadia"],
      stamp: "OVER BUDGET",
      locked: false,
      tilt: "-0.4deg",
    },
    {
      id: "p-4",
      title: "Apple AirTag 4-Pack + Leather Loop",
      price: 99,
      url: "https://apple.example.com/airtag-4pack",
      image: null,
      tag: "#ZeroClutter",
      pitchedBy: "Nadia",
      pitchedById: "nadia",
      createdAt: minutesAgo(45),
      note: "Useful for keys, camera bag, and luggage.",
      upvotes: [],
      stamp: "ALREADY OWNS",
      locked: false,
      tilt: "0.8deg",
    },
  ];
}

export function buildHostFriend(hostId, hostName) {
  return {
    id: hostId,
    name: hostName,
    code: makeInitials(hostName),
    badgeBg: "#E84A27",
    badgeText: "#FFFFFF",
    isIn: true,
    pledge: null,
    online: false,
    isBot: false,
  };
}

export function buildSeedFriends(hostId, hostName) {
  return [
    buildHostFriend(hostId, hostName),
    {
      id: "nadia",
      name: "Nadia",
      code: "ND",
      badgeBg: "#18181B",
      badgeText: "#F6F3EB",
      isIn: true,
      pledge: null,
      online: false,
      isBot: false,
    },
  ];
}

const BOTS = {
  maya: { name: "Maya", badgeBg: "#4338CA", badgeText: "#FFFFFF" },
  sam: { name: "Sam", badgeBg: "#2F6F4E", badgeText: "#FFFFFF" },
  jordan: { name: "Jordan", badgeBg: "#D97706", badgeText: "#FFFFFF" },
};

const pinnedTicker = ({ name, pitch }) =>
  `LIVE • ${name} pinned "${pitch.title}" ($${pitch.price})`;

/**
 * Each "Simulate Live Friend" click plays the next round.
 * A step always seats its bot, then optionally pledges, pins a card or upvotes the leader.
 */
export const DEMO_ROUNDS = [
  [
    {
      delayMs: 150,
      bot: "maya",
      pitch: {
        id: "p-bot-maya-1",
        title: "Small-Batch Single Origin Espresso Subscription (3 Mo)",
        price: 84,
        url: "https://fuglen.example.com/roasters-choice",
        tag: "#Consumable",
        note: "Arrives fresh every 3 weeks, zero shelf clutter, right under $90.",
        upvotes: ["maya"],
        tilt: "-0.5deg",
      },
      ticker: pinnedTicker,
    },
    {
      delayMs: 600,
      bot: "sam",
      upvoteLeader: true,
      ticker: () => "LIVE • Sam joined the table & upvoted the leading pick",
    },
    {
      delayMs: 1100,
      bot: "jordan",
      upvoteLeader: true,
      ticker: () => 'LIVE • Jordan toggled "I\'m In" on the Split Receipt',
    },
  ],
  [
    {
      delayMs: 150,
      bot: "sam",
      pitch: {
        id: "p-bot-sam-1",
        title: "Artisan Olive Oil + Balsamic Tasting Set",
        price: 68,
        url: "https://brightland.example.com/tasting-set",
        tag: "#ZeroClutter",
        note: "Consumable pantry upgrade that always gets finished.",
        upvotes: ["sam"],
        tilt: "0.6deg",
      },
      ticker: pinnedTicker,
    },
    {
      delayMs: 600,
      bot: "jordan",
      pledge: 35,
      ticker: () => "LIVE • Jordan pledged a custom $35 toward the gift",
    },
    {
      delayMs: 1100,
      bot: "maya",
      pitch: {
        id: "p-bot-maya-2",
        title: "Neighborhood Ramen Omakase Gift Voucher",
        price: 92,
        url: "https://ramen.example.com/omakase-voucher",
        tag: "#Experience",
        note: "Zero clutter night out — memorable and easy to schedule.",
        upvotes: ["maya", "sam"],
        tilt: "-0.4deg",
      },
      ticker: pinnedTicker,
    },
  ],
  [
    {
      delayMs: 150,
      bot: "maya",
      upvoteLeader: true,
      ticker: ({ leader }) =>
        leader
          ? `LIVE • Maya upvoted "${leader.title}"`
          : "LIVE • Maya checked the table",
    },
    {
      delayMs: 600,
      bot: "jordan",
      pledge: null,
      ticker: () => "LIVE • Jordan switched back to equal split",
    },
    {
      delayMs: 1100,
      bot: "sam",
      pitch: {
        id: "p-bot-sam-2",
        title: "Botanical Tea Flight + Handthrown Cup",
        price: 74,
        url: "https://tea.example.com/botanical-flight",
        tag: "#Consumable",
        note: "Relaxing weekend ritual and fits right under the $90 target.",
        upvotes: ["sam", "jordan"],
        tilt: "0.5deg",
      },
      ticker: pinnedTicker,
    },
  ],
];

export function applyDemoStep(room, step) {
  const bot = BOTS[step.bot];
  upsertFriend(room, {
    id: step.bot,
    ...bot,
    isIn: true,
    pledge: step.pledge,
    online: true,
    isBot: true,
  });

  let pitch = null;
  if (step.pitch) {
    pitch = upsertPitch(room, {
      image: null,
      stamp: null,
      locked: false,
      ...step.pitch,
      pitchedBy: bot.name,
      pitchedById: step.bot,
      createdAt: new Date().toISOString(),
    });
  }

  let leader = null;
  if (step.upvoteLeader) {
    const leaderId = (selectActiveGift(room.pitches) || room.pitches[0])?.id;
    leader = room.pitches.find((p) => p.id === leaderId) || null;
    if (leader && !leader.upvotes.includes(step.bot)) {
      leader.upvotes.push(step.bot);
    }
  }

  room.tickerLog = step.ticker({ name: bot.name, pitch, leader });
}
