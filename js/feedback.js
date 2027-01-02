// Send feedback (Settings → Help & about → #fbBtn): the message goes to the key server (worker.js, POST /feedback),
// which keeps it for the developer. Sent with it: the app version, device mode, screen size and browser. If it can't
// be sent, the text stays in the window and can be copied.
import { isAndroid, $, device, show, toast } from './core.js';
import { SHARED } from './apibible.js';

// The version is the newest app cache (sw.js names it); a first visit may not have one yet.
async function version() {
  const keys = window.caches ? await caches.keys().catch(() => []) : [];
  const n = Math.max(0, ...keys.map(k => +((window.SCRIBBLE_TEST ? /^test-scribble-v(\d+)$/ : /^scribble-v(\d+)$/).exec(k) || [])[1] || 0));
  return n ? 'v' + n : 'version unknown';
}
// "Chrome 141 on Android", not the whole browser string.
function browser() {
  const u = navigator.userAgent, m = /(Edg|SamsungBrowser|Firefox|CriOS|FxiOS|Chrome|Version)\/(\d+)/;
  const hit = /(Edg|SamsungBrowser)\/(\d+)/.exec(u) || m.exec(u) || [];
  const name = { Edg: 'Edge', SamsungBrowser: 'Samsung Internet', CriOS: 'Chrome', FxiOS: 'Firefox', Version: 'Safari' }[hit[1]] || hit[1] || 'Unknown browser';
  // iPads say they are Macs; only iPads have a touch screen.
  const os = isAndroid(u, navigator.maxTouchPoints) ? 'Android' : /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : /CrOS/.test(u) ? 'ChromeOS' : 'other system';
  return `${name} ${hit[2] || ''}`.trim() + ' on ' + os;
}

const text = $('#fbText'), msg = $('#fbMsg'), send = $('#fbSend'), copy = $('#fbCopy');
let info = '';
$('#fbBtn').onclick = async () => {
  msg.textContent = ''; copy.hidden = true;
  info = `Scribble ${window.SCRIBBLE_TEST ? 'TEST SITE ' : ''}${await version()}, ${device()} mode, ${innerWidth}×${innerHeight} screen, ${browser()}`;
  $('#fbInfo').textContent = info;
  show('feedback');
  text.focus();
};
send.onclick = async () => {
  if (!text.value.trim()) { msg.textContent = 'Write something first.'; text.focus(); return; }
  send.disabled = true; msg.textContent = 'Sending…';
  try {
    const r = await fetch(SHARED + '/feedback', { method: 'POST', body: JSON.stringify({ text: text.value, contact: $('#fbContact').value, info }) });
    if (!r.ok || !(await r.json()).ok) throw new Error(r.status);
    text.value = '';
    show('feedback', false);
    toast('Sent. Thank you!');
  } catch (e) {
    msg.textContent = navigator.onLine ? 'It couldn’t be sent right now. Your message is still here: try again later, or copy it.' : 'You’re offline. Your message is still here: send it when you’re back online, or copy it.';
    copy.hidden = false;
  } finally { send.disabled = false; }
};
copy.onclick = async () => {
  try { await navigator.clipboard.writeText(`${text.value.trim()}\n\n${info}`); toast('Copied'); }
  catch (e) { text.focus(); text.select(); }
};
