import crypto from "node:crypto";

const BASE32_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const BADGE_PALETTE = [
  { bg: "#E84A27", text: "#FFFFFF" },
  { bg: "#18181B", text: "#F6F3EB" },
  { bg: "#2F6F4E", text: "#FFFFFF" },
  { bg: "#D97706", text: "#FFFFFF" },
  { bg: "#4338CA", text: "#FFFFFF" },
  { bg: "#9F1239", text: "#FFFFFF" },
];

const KNOWN_INITIALS = {
  you: "YO",
  nadia: "ND",
  rafi: "RF",
  tara: "TR",
  maya: "MY",
  sam: "SM",
  jordan: "JD",
};

export function makeInitials(name) {
  const clean = String(name || "").trim();
  if (!clean) return "FR";
  const lower = clean.toLowerCase();
  if (KNOWN_INITIALS[lower]) return KNOWN_INITIALS[lower];
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  const letters = clean.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (letters.length >= 2) return letters.slice(0, 2);
  return (letters + "X").slice(0, 2);
}

export function pickBadgeColors(index) {
  return BADGE_PALETTE[Math.abs(index) % BADGE_PALETTE.length];
}

export function generateBase32Token(length = 8) {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += BASE32_ALPHABET[bytes[i] & 31];
  }
  return out;
}

export function hashClientToken(rawToken) {
  return crypto
    .createHash("sha256")
    .update(String(rawToken || ""))
    .digest("hex");
}

export function makeMemberId() {
  return `m-${crypto.randomBytes(6).toString("hex")}`;
}

/** Maps a secret client token to its opaque public memberId, minting one if needed. */
export function resolveMemberId(room, rawClientToken) {
  if (!room._tokenToMember || typeof room._tokenToMember !== "object") {
    room._tokenToMember = {};
  }
  const tokenHash = hashClientToken(rawClientToken);
  room._tokenToMember[tokenHash] ??= makeMemberId();
  return room._tokenToMember[tokenHash];
}
