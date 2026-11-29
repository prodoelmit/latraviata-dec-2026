// All traffic to the local editor goes through here: requests then carry the
// extension's origin, which tools/edit.mjs accepts, instead of youtube.com's.
const EDITOR = 'http://127.0.0.1:8137';

async function call(path, options) {
  let res;
  try {
    res = await fetch(EDITOR + path, { cache: 'no-store', signal: AbortSignal.timeout(5000), ...options });
  } catch {
    return { offline: true };
  }
  try {
    const body = await res.json();
    return res.ok ? { body } : { error: body.error ?? `editor answered ${res.status}` };
  } catch {
    return { error: `Unexpected answer from ${EDITOR} (status ${res.status}). Is something else using that port?` };
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (message.type === 'data') call('/api/data').then(reply);
  else if (message.type === 'stamp') {
    const { production, number, ref, time } = message;
    call('/api/stamp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ production, number, ref, time }),
    }).then(reply);
  } else return false;
  return true; // reply comes later
});

chrome.action.onClicked.addListener((tab) => {
  // Fails harmlessly on tabs without the content script (not youtube.com).
  chrome.tabs.sendMessage(tab.id, { type: 'toggle' }).catch(() => {});
});
