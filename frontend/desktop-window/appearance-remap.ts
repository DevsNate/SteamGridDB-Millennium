// Colour remapping for the desktop window's Appearance setting.
//
// The window is built from Big Picture parts, and Steam's CSS for them hard-codes a blue-grey
// palette (#0e141b, #23262e, #3d4450 ...) in thousands of declarations. Rather than list those
// parts, this rewrites every blue-grey in a declaration to the neutral grey of the same
// brightness:
//
//   surfaces (backgrounds, gradients, borders, outlines, shadows, custom properties)
//     become  (grey + --sgdb-lift) * --sgdb-factor, so a preset or a theme can darken them and
//     move them up to its own canvas. Light surfaces (dots, fills) keep their brightness.
//   text (color, fill, stroke, caret) becomes the grey alone.
//
// Blue-grey means low chroma (max - min <= 32) with blue on top. Steam's accent blues, greens and
// status colours have more chroma and are left alone.

const COLOR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(\s*[\d.]+\s*,?\s*[\d.]+\s*,?\s*[\d.]+\s*(?:[,/]\s*[\d.]+%?\s*)?\)/gi;
const TEXT = /^(color|fill|stroke|caret-color|text-decoration-color|-webkit-text-fill-color|-webkit-text-stroke-color)$/;
const SURFACE = /^(background-color|background-image|border-(top|right|bottom|left)-color|outline-color|box-shadow|column-rule-color|border-image-source)$/;
// A shorthand written with var() has no readable longhands, but its raw text still holds any
// fallback colour (`background: var(--gpSystemDarkestGrey, #0E141B)`).
const SHORTHANDS: Record<string, string> = {
  background: 'background-color', border: 'border-top-color', 'border-top': 'border-top-color',
  'border-right': 'border-top-color', 'border-bottom': 'border-top-color', 'border-left': 'border-top-color',
  'border-color': 'border-top-color', outline: 'outline-color',
  color: 'color', fill: 'fill', stroke: 'stroke', 'background-color': 'background-color', 'box-shadow': 'box-shadow',
};

type Rgba = { r: number; g: number; b: number; a: number };

const parse = (text: string): Rgba => {
  if (text[0] === '#') {
    let hex = text.slice(1);
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join('');
    return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1 };
  }
  const parts = text.replace(/rgba?\(|\)/g, '').split(/[\s,/]+/).filter(Boolean);
  const alpha = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : Number(parts[3]);
  return { r: Number(parts[0]), g: Number(parts[1]), b: Number(parts[2]), a: alpha };
};

const isBlueGrey = (c: Rgba) => {
  const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b);
  return max - min >= 6 && max - min <= 32 && c.b >= c.r + 6 && c.b >= c.g;
};

const linear = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const encode = (y: number) => 255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055);
const grey = (c: Rgba) => Math.round(encode(0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b)));
const alphaText = (a: number) => (a >= 0.999 ? '' : ` / ${Number(a.toFixed(3))}`);

const FACTOR = 'var(--sgdb-factor, 1)';
const LIFT = 'var(--sgdb-lift, 0)';

// Custom properties carry text colours too; those follow the text rule.
const isTextVariable = (prop: string) => prop.startsWith('--')
  && !/(^|-)bg($|-)|background|border|shadow|outline/i.test(prop)
  && /text|fg|foreground|font|title|label|link/i.test(prop);

const kindOf = (prop: string): 'text' | 'surface' | null => {
  if (TEXT.test(prop) || isTextVariable(prop)) return 'text';
  if (SURFACE.test(prop) || prop.startsWith('--')) return 'surface';
  return null;
};

/** The value with its blue-greys rewritten, or the same string when nothing in it qualifies. */
export const remapValue = (prop: string, value: string): string => {
  const kind = kindOf(prop);
  if (!kind) return value;
  COLOR.lastIndex = 0;
  return value.replace(COLOR, (match) => {
    const c = parse(match);
    if (Number.isNaN(c.r) || !isBlueGrey(c)) return match;
    const v = grey(c);
    const light = (Math.max(c.r, c.g, c.b) + Math.min(c.r, c.g, c.b)) / 510 >= 0.45;
    if (kind === 'text' || light) return `rgb(${v} ${v} ${v}${alphaText(c.a)})`;
    return `rgb(from rgb(${v} ${v} ${v}${alphaText(c.a)}) calc((r + ${LIFT}) * ${FACTOR}) calc((g + ${LIFT}) * ${FACTOR}) calc((b + ${LIFT}) * ${FACTOR}) / alpha)`;
  });
};

const mayHoldColour = (value: string) => value.includes('#') || value.includes('rgb');

// `background: <gradient>, <colour>` has a second layer with no image, and Chromium reports that
// layer of background-image as "initial". That is not valid in a list, so a rewritten value that
// kept it would be thrown away when its var()s are resolved, and the gradient with it.
const imageLayers = (value: string) => value.replace(/(^|,\s*)initial(?=\s*(?:,|$))/g, '$1none');

export type Change = { prop: string; from: string; to: string; priority: string };

/** What to rewrite in one declaration block. Reads only; the caller applies the changes, and
 *  restores by putting the block's whole original text back (single values don't always
 *  round-trip: see imageLayers). */
export const changesFor = (style: CSSStyleDeclaration): Change[] => {
  const changes: Change[] = [];
  for (let i = 0; i < style.length; i += 1) {
    const prop = style[i];
    if (!kindOf(prop)) continue;
    const from = style.getPropertyValue(prop);
    if (!from || !mayHoldColour(from)) continue;
    const mapped = remapValue(prop, from);
    if (mapped === from) continue;
    const to = prop === 'background-image' ? imageLayers(mapped) : mapped;
    changes.push({ prop, from, to, priority: style.getPropertyPriority(prop) });
  }
  for (const [prop, as] of Object.entries(SHORTHANDS)) {
    const from = style.getPropertyValue(prop);
    if (!from || !from.includes('var(') || !mayHoldColour(from)) continue;
    const to = remapValue(as, from);
    if (to !== from) changes.push({ prop, from, to, priority: style.getPropertyPriority(prop) });
  }
  return changes;
};
