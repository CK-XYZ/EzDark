# EzDark

A small Chrome extension for turning down bright websites. Choose **Off** for the original appearance, **Dim** for soft charcoal or **Midnight** for a deeper shade. Chrome remembers the choice for that hostname across tabs and visits.

## Install

1. Download [EzDark v1.0.0 for Chrome](releases/EzDark-v1.0.0.zip) and extract it into a folder you can keep, such as `Documents/EzDark`.
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`. If you cloned the repository, select its `extension` folder instead.
4. Reload any website you already had open. Open **EzDark** from Chrome’s extensions menu and select **Dim** or **Midnight**.

Switch it off to restore the page immediately. You can pin EzDark to the toolbar for one-click access to its controls.

## How it treats pages

EzDark adjusts light surfaces, text and borders in the top-level document. It checks the page’s base theme first, respects system high-contrast mode and confines its colour rules to the screen. Images, videos, embedded frames, charts and components with their own styling can retain light areas. Pages rendered inside a canvas or an embedded frame may see little change.

Chrome grants the content script access to HTTP and HTTPS pages so it can apply saved choices on navigation. Settings stay in Chrome’s local extension storage. The extension makes no network requests and has no background service, third-party libraries or build step.

## Browser checks

Open `tests/engine.html` in Chromium to run the rendering regression checks. The fixture exercises colour conversion, protected content, dynamic updates, switching shades, native dark themes and restoring an in-progress form.
