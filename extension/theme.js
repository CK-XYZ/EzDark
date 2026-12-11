(() => {
  'use strict';

  const key = 'site:' + location.hostname;
  const marker = 'data-ezdark-tone';
  const contrastMode = matchMedia('(forced-colors: active)');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const skip = 'head,script,style,template,noscript,img,picture,video,audio,canvas,svg,iframe,object,embed,math,[contenteditable]:not([contenteditable="false"]),[role="img"]';
  const palettes = {
    dim: { paper: '#282c30', panel: '#353a3f', ink: '#e3e5e6', line: '#60666b' },
    midnight: { paper: '#111619', panel: '#20272b', ink: '#dbe0e1', line: '#485359' }
  };
  let settings = { enabled: false, shade: 'dim' };
  let state = 'off';
  let sheet;
  let rules = new Map();
  let preserved = new WeakSet();
  let roots = new Set();
  let walker;
  let current;
  let frame = 0;
  let full = false;
  let revision = 0;
  let swatch;
  const colours = new Map();

  function rgb(value) {
    const parts = /^rgba?\(([^)]+)\)$/.exec(value);
    if (parts) return parts[1].split(',').map(Number);
    if (!colours.has(value)) {
      // Chromium retains modern colour functions in computed styles. Resolve only
      // unfamiliar colours, once per value, using the browser's sRGB conversion.
      if (!swatch) {
        const pixel = document.createElement('canvas');
        pixel.width = pixel.height = 1;
        swatch = pixel.getContext('2d', { willReadFrequently: true });
      }
      if (!swatch || !CSS.supports('color', value)) return null;
      swatch.clearRect(0, 0, 1, 1);
      swatch.fillStyle = value;
      swatch.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = swatch.getImageData(0, 0, 1, 1).data;
      if (colours.size >= 256) colours.clear();
      colours.set(value, [r, g, b, a / 255]);
    }
    return colours.get(value);
  }

  function lightness(c) {
    return (c[0] * .2126 + c[1] * .7152 + c[2] * .0722) / 255;
  }

  function neutral(c) {
    return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 36;
  }

  function token(property, value, fallback = false) {
    const declaration = property + ':' + value + (fallback ? '' : ' !important');
    if (!rules.has(declaration)) {
      const id = 'e' + rules.size;
      // An adopted sheet leaves the site's own declarations and inline styles intact.
      sheet.insertRule('@media screen and (forced-colors: none) { :where([' + marker + '~="' + id + '"]) { ' + declaration + ' } }', sheet.cssRules.length);
      rules.set(declaration, id);
    }
    return rules.get(declaration);
  }

  function nativeDark() {
    for (const node of [document.body, document.documentElement]) {
      if (!node) continue;
      const style = getComputedStyle(node);
      const bg = rgb(style.backgroundColor);
      if (bg && (bg[3] ?? 1) > .8) return lightness(bg) < .39;
    }
    // Canvas resolves to Chrome's actual canvas colour for this element's scheme.
    const scheme = getComputedStyle(document.documentElement).colorScheme.split(' ');
    return scheme.includes('dark') && (!scheme.includes('light') || systemTheme.matches);
  }

  function inspect(node, writes) {
    const parent = node.parentElement;
    const behindBarrier = parent && preserved.has(parent);
    const skipNode = !(node instanceof HTMLElement) || node.matches(skip) || node.localName.includes('-');
    const tags = [];
    let barrier = behindBarrier || skipNode;
    if (!behindBarrier && node instanceof HTMLElement && node.localName !== 'head') {
      const s = getComputedStyle(node);
      const bg = rgb(s.backgroundColor);
      const opaque = bg && (bg[3] ?? 1) >= .94;
      const transparent = bg && bg[3] === 0;
      barrier ||= s.backgroundImage !== 'none' || (!transparent && !(opaque && neutral(bg) && lightness(bg) >= .59));
      const p = palettes[settings.shade];
      if (barrier) {
        // Keep the original inherited text on artwork, editors and coloured panels.
        if (!['IMG','SCRIPT','STYLE','IFRAME','TEMPLATE','LINK','META'].includes(node.tagName)) {
          tags.push(token('color', s.color, true));
        }
        if (transparent && (node.isContentEditable || node.shadowRoot || node.localName.includes('-'))) {
          // A transparent editor or shadow component depends on its host backdrop.
          let backdrop = 'Canvas';
          for (let a = parent; a; a = a.parentElement) {
            const surface = getComputedStyle(a);
            if (surface.backgroundImage !== 'none') break;
            if ((rgb(surface.backgroundColor)?.[3] ?? 1) > .9) {
              backdrop = surface.backgroundColor;
              break;
            }
          }
          tags.push(token('background-color', backdrop));
        }
      } else {
        if (opaque || node === document.documentElement) {
          tags.push(token('background-color', !opaque || lightness(bg) > .94 ? p.paper : p.panel));
        }
        const ink = rgb(s.color);
        if (ink && (ink[3] ?? 1) > 0 && lightness(ink) < .64) {
          const base = neutral(ink) ? p.ink : 'rgb(' + ink.slice(0, 3).map(v => Math.round(v * .49 + 130)).join(',') + ')';
          const colour = (ink[3] ?? 1) < 1 ? 'color-mix(in srgb, ' + base + ' ' + (ink[3] * 100) + '%, transparent)' : base;
          tags.push(token('color', colour));
        }
        for (const side of ['Top','Right','Bottom','Left']) {
          if (s['border' + side + 'Width'] === '0px') continue;
          const border = rgb(s['border' + side + 'Color']);
          if (border && (border[3] ?? 1) > .7 && neutral(border)) {
            tags.push(token('border-' + side.toLowerCase() + '-color', p.line));
          }
        }
      }
    }
    if (barrier) preserved.add(node);
    else preserved.delete(node);
    const value = tags.join(' ');
    if ((node.getAttribute(marker) || '') !== value) writes.push([node, value]);
    // Previously styled descendants still need a pass if an ancestor became protected.
    return barrier && !node.querySelector('[' + marker + ']');
  }

  function advance(prune) {
    if (!prune && walker.firstChild()) return walker.currentNode;
    while (walker.currentNode !== walker.root) {
      if (walker.nextSibling()) return walker.currentNode;
      walker.parentNode();
    }
    return null;
  }

  function clearMarks() {
    document.querySelectorAll('[' + marker + ']').forEach(n => n.removeAttribute(marker));
    preserved = new WeakSet();
  }

  function process() {
    frame = 0;
    if (!settings.enabled) return;
    sheet.disabled = true;
    if (full) {
      full = false;
      current = walker = null;
      roots.clear();
      state = contrastMode.matches ? 'forced' : nativeDark() ? 'native' : 'active';
      if (state !== 'active') { clearMarks(); return; }
      roots.add(document.documentElement);
    }
    if (state !== 'active') return;
    const writes = [];
    const start = performance.now();
    do {
      if (!current) {
        const root = roots.values().next().value;
        if (!root) break;
        roots.delete(root);
        if (!root.isConnected) continue;
        // Mutations can occur inside a subtree skipped by an earlier traversal.
        let ancestor = root.parentElement;
        while (ancestor && !preserved.has(ancestor)) ancestor = ancestor.parentElement;
        if (ancestor && !root.hasAttribute(marker) && !root.querySelector('[' + marker + ']')) continue;
        walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        current = root;
      }
      current = advance(inspect(current, writes));
    } while (performance.now() - start < 7);
    for (const [node, value] of writes) {
      if (value) node.setAttribute(marker, value);
      else node.removeAttribute(marker);
    }
    sheet.disabled = false;
    if (current || roots.size) schedule();
  }

  function schedule() {
    if (!frame && settings.enabled) frame = requestAnimationFrame(process);
  }

  function rescan() { full = true; schedule(); }
  function stylesheetLoaded(event) {
    if (event.target instanceof HTMLLinkElement && event.target.relList.contains('stylesheet')) rescan();
  }
  const controlEvents = ['pointerover', 'pointerout', 'focusin', 'focusout', 'change'];
  function controlChanged(event) {
    if (state !== 'active' || !(event.target instanceof Element)) return;
    const control = event.target.closest('a[href],button,input,textarea,select,summary,[role="button"],[tabindex]');
    if (control && !(event.relatedTarget instanceof Node && control.contains(event.relatedTarget))) {
      roots.add(control);
      schedule();
    }
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target === document.documentElement || record.target === document.body) { rescan(); return; }
        if (state === 'active') roots.add(record.target);
      } else {
        for (const node of record.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.matches('style,link[rel="stylesheet"],body')) { rescan(); return; }
          if (state === 'active') roots.add(node);
        }
      }
    }
    if (roots.size) schedule();
  });

  function set(value) {
    const next = { enabled: value?.enabled === true, shade: value?.shade === 'midnight' ? 'midnight' : 'dim' };
    if (settings.enabled === next.enabled && settings.shade === next.shade) return;
    settings = next;
    if (!next.enabled) {
      observer.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      current = walker = null;
      roots.clear();
      contrastMode.removeEventListener('change', rescan);
      systemTheme.removeEventListener('change', rescan);
      document.removeEventListener('load', stylesheetLoaded, true);
      for (const event of controlEvents) document.removeEventListener(event, controlChanged, true);
      if (sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet);
      sheet = null;
      rules.clear();
      colours.clear();
      swatch = null;
      clearMarks();
      state = 'off';
      return;
    }
    if (!sheet) {
      sheet = new CSSStyleSheet();
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      observer.observe(document, { subtree: true, childList: true, attributes: true,
        attributeFilter: ['class','style','data-theme','data-mode','data-color-mode','contenteditable'] });
      contrastMode.addEventListener('change', rescan);
      systemTheme.addEventListener('change', rescan);
      document.addEventListener('load', stylesheetLoaded, true);
      for (const event of controlEvents) document.addEventListener(event, controlChanged, true);
    }
    rescan();
  }

  async function load() {
    const version = revision;
    const result = await chrome.storage.local.get(key);
    if (version === revision) set(result[key]);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.hasOwn(changes, key)) {
      revision++;
      set(changes[key].newValue);
    }
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.type !== 'ezdark-status') return;
    load().then(() => {
      if (full && settings.enabled) { cancelAnimationFrame(frame); process(); }
      reply({ key, hostname: location.hostname, settings, state });
    });
    return true;
  });
  load();
})();
