// What Fluent changes in each of Steam's stylesheets, worked out once and reused by every window.
//
// The desktop window has about 26,000 rules, nearly all in Steam's own CSS files. Reading and
// rewriting them took about 270 ms, and doing that while the window opens delayed its first
// paint. Steam's files are named by content hash and the same files are loaded in Steam's main
// context, so their changes are worked out there in idle time, a few milliseconds at a time, and
// a new window only applies them. Other stylesheets (the plugin's own) are small and are worked
// out when the window sees them.
import { type Change, changesFor } from './appearance-remap';

/** A rule (by its index at each nesting level) and what to change in its declarations. */
export type SheetPlan = Array<{ path: number[]; changes: Change[] }>;

const plans = new Map<string, SheetPlan>();
// CSSRule.FONT_FACE_RULE: font faces have a declaration block but no colours. Compared by type,
// because the rules may come from another window's realm.
const FONT_FACE_RULE = 5;

const isSteamFile = (sheet: CSSStyleSheet) => !!sheet.href && sheet.href.startsWith('https://steamloopback.host/');

const planRule = (rule: CSSRule, path: number[], plan: SheetPlan) => {
  const style = (rule as CSSStyleRule).style as CSSStyleDeclaration | undefined;
  if (style && rule.type !== FONT_FACE_RULE) {
    const changes = changesFor(style);
    if (changes.length) plan.push({ path, changes });
  }
  const nested = (rule as CSSGroupingRule).cssRules;
  if (nested) for (let i = 0; i < nested.length; i += 1) planRule(nested[i], [...path, i], plan);
};

/** The stored plan for one of Steam's files, if it has been worked out. */
export const storedPlan = (sheet: CSSStyleSheet): SheetPlan | undefined => (sheet.href ? plans.get(sheet.href) : undefined);

/** Works out a stylesheet's plan now (and stores it when it is one of Steam's files). */
export const planSheet = (sheet: CSSStyleSheet): SheetPlan => {
  const plan: SheetPlan = [];
  const rules = sheet.cssRules;
  for (let i = 0; i < rules.length; i += 1) planRule(rules[i], [i], plan);
  if (isSteamFile(sheet)) plans.set(sheet.href!, plan);
  return plan;
};

let warming = false;

/**
 * Works out the plans for Steam's files loaded in `doc`, in slices of a few milliseconds so
 * Steam never stalls. Safe to call again; files already planned are skipped.
 */
export const warmPlans = (doc: Document) => {
  if (warming) return;
  const queue = Array.from(doc.styleSheets).filter((sheet) => isSteamFile(sheet) && !plans.has(sheet.href!));
  if (!queue.length) return;
  warming = true;
  let sheet: CSSStyleSheet | undefined;
  let plan: SheetPlan = [];
  let index = 0;

  const slice = () => {
    const end = performance.now() + 6;
    try {
      while (performance.now() < end) {
        if (!sheet) {
          sheet = queue.shift();
          if (!sheet) { warming = false; return; }
          plan = [];
          index = 0;
        }
        const rules = sheet.cssRules;
        if (index < rules.length) {
          planRule(rules[index], [index], plan);
          index += 1;
        } else {
          plans.set(sheet.href!, plan);
          sheet = undefined;
        }
      }
    } catch {
      // A sheet that went away or can't be read: skip it.
      sheet = undefined;
    }
    setTimeout(slice, 10);
  };
  setTimeout(slice, 10);
};
