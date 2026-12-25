// Optional: Claude through the visitor's own Puter account (https://docs.puter.com).
// The third-party script is fetched only after the user has agreed to it.
let loading = null;

export function loadPuter() {
  loading ??= new Promise((resolve, reject) => {
    if (window.puter) return resolve(window.puter);
    const script = Object.assign(document.createElement('script'), { src: 'https://js.puter.com/v2/' });
    script.onload = () => resolve(window.puter);
    script.onerror = () => {
      script.remove();
      loading = null; // allow another try
      reject(new Error('Puter could not be loaded. Check your connection or ad blocker.'));
    };
    document.head.append(script);
  });
  return loading;
}

/** Streams a reply. Throws an AbortError when `signal` fires. */
export async function askPuter(messages, onText, signal, model) {
  const puter = await loadPuter();
  const stopped = () => new DOMException('Stopped', 'AbortError');
  const response = await puter.ai.chat(messages, false, { model, stream: true });
  let received = false;
  for await (const part of response) {
    if (signal.aborted) throw stopped();
    if (part.type === 'error') throw new Error(part.message);
    if (part.text && (!part.type || part.type === 'text')) {
      received = true;
      onText(part.text);
    }
  }
  if (!received) throw new Error('empty reply');
}

/** Signs out of Puter too, so the next person at this browser starts clean. */
export function forgetPuter() {
  if (window.puter?.auth.isSignedIn()) window.puter.auth.signOut();
}
