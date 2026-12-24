const CLIENT_ID_KEY = 'gifty:clientId';
const USER_NAME_KEY = 'gifty:userName';
const LAST_ROOM_CODE_KEY = 'gifty:lastRoomCode';
const LAST_ROOM_TITLE_KEY = 'gifty:lastRoomTitle';

// Storage access throws when the browser blocks it, so every call is guarded
function read(storageName, key) {
  try {
    return window[storageName].getItem(key);
  } catch {
    return null;
  }
}

function write(storageName, key, value) {
  try {
    window[storageName].setItem(key, value);
  } catch {
    // Ignore blocked storage or exceeded quota
  }
}

function generateClientId() {
  // crypto.randomUUID() is missing on plain-http origins; getRandomValues() is not
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `u-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/** The id is the secret that proves who you are to the server; never display or share it. */
export function getOrCreateClientId() {
  const existing = read('sessionStorage', CLIENT_ID_KEY);
  if (existing) return existing;
  const generated = generateClientId();
  write('sessionStorage', CLIENT_ID_KEY, generated);
  return generated;
}

export function loadUserName() {
  return read('sessionStorage', USER_NAME_KEY)?.trim() || '';
}

export function saveUserName(name) {
  write('sessionStorage', USER_NAME_KEY, name);
}

export function loadLastRoom() {
  const code = read('localStorage', LAST_ROOM_CODE_KEY);
  if (!code) return null;
  return { code, title: read('localStorage', LAST_ROOM_TITLE_KEY) };
}

export function saveLastRoom({ code, title }) {
  write('localStorage', LAST_ROOM_CODE_KEY, code);
  write('localStorage', LAST_ROOM_TITLE_KEY, title || '');
}
