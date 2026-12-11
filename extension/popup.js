'use strict';

const modes = document.querySelector('fieldset');
const site = document.querySelector('#site');
const status = document.querySelector('#status');
let tabId;
let page;
let revision = 0;

function showPage(info) {
  page = info;
  site.textContent = info.hostname;
  const mode = info.settings.enabled ? info.settings.shade : 'off';
  for (const input of modes.elements) input.checked = input.value === mode;
  modes.hidden = false;
  status.textContent = mode !== 'off' && info.state === 'native' ? 'Site theme is already dark.'
    : mode !== 'off' && info.state === 'forced' ? 'System contrast is active.' : '';
}

function unavailable() {
  modes.hidden = true;
  site.textContent = '';
  status.textContent = 'Open a website or reload this tab.';
}

function readPage() {
  return chrome.tabs.sendMessage(tabId, { type: 'ezdark-status' });
}

modes.addEventListener('change', async event => {
  const mode = event.target.value;
  const version = ++revision;
  const enabled = mode !== 'off';
  const shade = enabled ? mode : page.settings.shade;
  try {
    await chrome.storage.local.set({ [page.key]: { enabled, shade } });
  } catch {
    if (version === revision) {
      showPage(page);
      status.textContent = 'Couldn’t save. Try again.';
    }
    return;
  }
  try {
    const info = await readPage();
    if (version === revision) showPage(info);
  } catch {
    if (version === revision) unavailable();
  }
});

async function openPopup() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab.id;
    showPage(await readPage());
  } catch {
    unavailable();
  }
}

openPopup();
