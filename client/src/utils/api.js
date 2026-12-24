async function requestJson(url, options, fallbackMessage) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(data?.error || fallbackMessage);
  }
  return data;
}

export function createRoom(input) {
  return requestJson(
    '/api/rooms',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
    'Could not open a gift table. Please try again.'
  );
}

export function fetchLinkDetails(url) {
  return requestJson(
    `/api/scrape?url=${encodeURIComponent(url)}`,
    undefined,
    'Could not fetch metadata for that URL.'
  );
}
