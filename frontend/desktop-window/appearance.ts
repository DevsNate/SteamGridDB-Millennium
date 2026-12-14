// The desktop window's Appearance setting.
//
//   Default       Big Picture's own colours. Nothing here runs.
//   Fluent        Neutral greys in place of Steam's blue-greys, at stock Fluenty's brightness,
//                 and Windows' Segoe font. Matches Fluenty without needing a theme file.
//   Follow theme  The same neutral greys, with the numbers supplied by the active theme: theme
//                 isolation lets through the one stylesheet a theme ships for this window
//                 (`steamgriddb.css`), which sets --sgdb-factor and --sgdb-lift and may add its
//                 own font. A theme that ships no such file leaves the window on Default.
//
// The colours are changed in place, in this window's copies of Steam's and the plugin's
// stylesheets (see appearance-remap.ts), so Steam's own cascade between rules is untouched and
// Default restores every value exactly. Other windows have their own stylesheet objects and are
// not affected.
import { onSettingChanged, readSetting } from '../settings/store';
import { changesFor } from './appearance-remap';
import { hasThemeFile, setThemeFileAllowed } from './theme-isolation';

export const appearanceSetting = 'desktop_appearance';
export const appearanceModes = ['default', 'fluent', 'theme'] as const;
export type AppearanceMode = typeof appearanceModes[number];

export const readAppearance = (): AppearanceMode => {
  const value = readSetting(appearanceSetting, 'default');
  return (appearanceModes as readonly unknown[]).includes(value) ? value as AppearanceMode : 'default';
};

// Fluent has no darkness control of its own: 1 is stock Fluenty. A theme that darkens its
// palette passes its own factor through Follow theme.
const fluentFactor = 1;
// Big Picture's darkest surface is grey 19 and Fluenty's canvas is grey 27; lifting every surface
// by 8 lands the window on Fluenty's canvas and panel greys.
const fluentLift = 8;
const fluentFont = '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", sans-serif';
const variablesId = 'sgdb-appearance';


const startAppearanceFor = (doc: Document): (() => void) => {
  const view = doc.defaultView ?? window;
  // Each rewritten declaration block, with its whole original text.
  const saved = new Map<CSSStyleDeclaration, string>();
  let active = false;
  let pending = 0;

  const restore = () => {
    for (const [style, text] of saved) {
      try { style.cssText = text; } catch { /* the rule is gone */ }
    }
    saved.clear();
  };

  const visit = (style: CSSStyleDeclaration | undefined) => {
    if (!style || saved.has(style)) return;
    const changes = changesFor(style);
    if (!changes.length) return;
    saved.set(style, style.cssText);
    for (const { prop, to, priority } of changes) style.setProperty(prop, to, priority);
  };

  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      // Font faces have a style block but no colours.
      if (!(rule instanceof view.CSSFontFaceRule)) visit((rule as CSSStyleRule).style);
      const nested = (rule as CSSGroupingRule).cssRules;
      if (nested) walk(nested);
    }
  };

  const remapAll = () => {
    for (const sheet of Array.from(doc.styleSheets)) {
      const owner = sheet.ownerNode as Element | null;
      // Not our own variables, and not a theme sheet that isolation switched off.
      if (owner?.id === variablesId || sheet.media.mediaText === 'not all') continue;
      try {
        walk(sheet.cssRules);
      } catch {
        // A stylesheet from another origin (a theme's file); its colours are the theme's business.
      }
    }
  };

  const setVariables = (mode: AppearanceMode) => {
    let style = doc.getElementById(variablesId);
    if (mode !== 'fluent') {
      style?.remove();
      return;
    }
    if (!style) {
      style = doc.createElement('style');
      style.id = variablesId;
      doc.head.append(style);
    }
    const text = `:root{--sgdb-factor:${fluentFactor};--sgdb-lift:${fluentLift};}
:is(.sgdbDesktopPage,.sgdbDesktopDialog),:is(.sgdbDesktopPage,.sgdbDesktopDialog) :not(svg,svg *){font-family:${fluentFont} !important;}`;
    if (style.textContent !== text) style.textContent = text;
  };

  const apply = () => {
    const mode = readAppearance();
    setThemeFileAllowed(doc, mode === 'theme');
    const remap = mode === 'fluent' || (mode === 'theme' && hasThemeFile(doc));
    setVariables(remap ? mode : 'default');
    if (!remap) {
      if (active) restore();
      active = false;
      return;
    }
    active = true;
    remapAll();
  };

  // Steam loads more stylesheets as parts are first shown, and React replaces the text of the
  // plugin's own <style> elements; both bring fresh, unmapped rules.
  const schedule = () => {
    if (pending) return;
    pending = view.setTimeout(() => { pending = 0; apply(); }, 50);
  };
  // Our own variables element changes whenever we apply; it must not schedule another apply.
  const isSheetNode = (node: Node | null) => !!node && (node.nodeName === 'STYLE' || node.nodeName === 'LINK') && (node as Element).id !== variablesId;
  const onLoad = (event: Event) => { if (isSheetNode(event.target as Node)) schedule(); };
  const observer = new view.MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') {
        if (isSheetNode(record.target.parentNode)) schedule();
      } else if (isSheetNode(record.target) || Array.from(record.addedNodes).some(isSheetNode) || Array.from(record.removedNodes).some(isSheetNode)) {
        schedule();
      }
    }
  });
  observer.observe(doc.documentElement, { childList: true, subtree: true, characterData: true });
  doc.addEventListener('load', onLoad, true);
  const stopListening = onSettingChanged((key) => {
    if (key === appearanceSetting) apply();
  });
  apply();

  return () => {
    stopListening();
    observer.disconnect();
    doc.removeEventListener('load', onLoad, true);
    if (pending) view.clearTimeout(pending);
    restore();
    doc.getElementById(variablesId)?.remove();
    setThemeFileAllowed(doc, false);
  };
};

type Running = { users: number; stop: () => void };
// One per document, shared by every page mounted in it (as theme isolation is).
const running = new WeakMap<Document, Running>();

export const startAppearance = (doc: Document): (() => void) => {
  let entry = running.get(doc);
  if (!entry) {
    entry = { users: 0, stop: startAppearanceFor(doc) };
    running.set(doc, entry);
  }
  entry.users += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = running.get(doc);
    if (!current || (current.users -= 1) > 0) return;
    running.delete(doc);
    current.stop();
  };
};
