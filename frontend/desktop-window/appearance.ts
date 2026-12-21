// The desktop window's Appearance setting.
//
//   Default   Big Picture's own colours. Nothing here runs.
//   Fluent    Neutral greys in place of Steam's blue-greys, at Fluenty+'s default darkness, and
//             Windows' Segoe font. Everything it needs is in the plugin, so it is in place from
//             the moment Steam creates the window (see serve-hooks.ts popupCreated).
//
// The colours are changed in place, in this window's copies of Steam's and the plugin's
// stylesheets (see appearance-remap.ts), so Steam's own cascade between rules is untouched and
// Default restores every value exactly. Other windows have their own stylesheet objects and are
// not affected.
import { onSettingChanged, readSetting } from '../settings/store';
import { planSheet, storedPlan, warmPlans, type SheetPlan } from './appearance-plans';

export const appearanceSetting = 'desktop_appearance';
export const appearanceModes = ['default', 'fluent'] as const;
export type AppearanceMode = typeof appearanceModes[number];

export const readAppearance = (): AppearanceMode => {
  const value = readSetting(appearanceSetting, 'default');
  // 'theme' was Follow theme (1.3), which waited for a theme file and is now Fluent.
  if (value === 'theme') return 'fluent';
  return (appearanceModes as readonly unknown[]).includes(value) ? value as AppearanceMode : 'default';
};

// Every surface becomes (grey of the same brightness + lift) * factor. Big Picture's darkest
// surface is grey 19 and Fluenty's canvas is grey 27, so a lift of 8 lands on Fluenty's greys;
// 0.475 is Fluenty+'s default darkness (0.25 + 0.75 * 0.3).
const fluentFactor = 0.475;
const fluentLift = 8;
const fluentFont = '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", sans-serif';
const variablesId = 'sgdb-appearance';


const startAppearanceFor = (doc: Document): (() => void) => {
  const view = doc.defaultView ?? window;
  // Each rewritten declaration block, with its whole original text.
  const saved = new Map<CSSStyleDeclaration, string>();
  // Stylesheets already mapped. A window has about 27,000 rules, so each pass maps only the
  // sheets that are new since the last one (React's <style> text changes make new sheets).
  let mapped = new WeakSet<CSSStyleSheet>();
  let active = false;

  const restore = () => {
    for (const [style, text] of saved) {
      try { style.cssText = text; } catch { /* the rule is gone */ }
    }
    saved.clear();
    mapped = new WeakSet();
  };

  // Applies a sheet's plan (see appearance-plans.ts), saving each block's text for restore.
  const apply = (sheet: CSSStyleSheet, plan: SheetPlan) => {
    for (const { path, changes } of plan) {
      let rule: CSSRule | undefined;
      let rules: CSSRuleList | undefined = sheet.cssRules;
      for (const index of path) {
        rule = rules?.[index];
        rules = (rule as CSSGroupingRule | undefined)?.cssRules;
      }
      const style = (rule as CSSStyleRule | undefined)?.style;
      if (!style || saved.has(style)) continue;
      saved.set(style, style.cssText);
      for (const { prop, to, priority } of changes) style.setProperty(prop, to, priority);
    }
  };

  const remapAll = () => {
    for (const sheet of Array.from(doc.styleSheets)) {
      const owner = sheet.ownerNode as Element | null;
      // Not our own variables, and not a theme sheet that isolation switched off.
      if (owner?.id === variablesId || sheet.media.mediaText === 'not all' || mapped.has(sheet)) continue;
      try {
        apply(sheet, storedPlan(sheet) ?? planSheet(sheet));
        mapped.add(sheet);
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

  const update = () => {
    const remap = readAppearance() === 'fluent';
    setVariables(remap ? 'fluent' : 'default');
    if (!remap) {
      if (active) restore();
      active = false;
      return;
    }
    active = true;
    remapAll();
  };

  // Steam loads more stylesheets as parts are first shown, and React replaces the text of the
  // plugin's own <style> elements; both bring fresh, unmapped rules. They are mapped in a
  // microtask, before the browser paints them, and several changes share one pass.
  let queued = false;
  let stopped = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; if (!stopped) update(); });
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
    if (key === appearanceSetting) update();
  });
  update();

  return () => {
    stopListening();
    observer.disconnect();
    doc.removeEventListener('load', onLoad, true);
    stopped = true;
    restore();
    doc.getElementById(variablesId)?.remove();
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

/** Works out Fluent's changes to Steam's files in idle time, so windows open without that work. */
export const prepareAppearance = () => {
  if (readAppearance() === 'fluent') warmPlans(document);
  onSettingChanged((key) => {
    if (key === appearanceSetting && readAppearance() === 'fluent') warmPlans(document);
  });
};
