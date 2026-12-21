import { findClassModule } from 'millennium';

type TabbedPageClass = 'TabHeaderRowWrapper' | 'TabContentsScroll';

let tabbedPageClasses: Partial<Record<TabbedPageClass, string>> | undefined;

/**
 * Selector for a class of Steam's gamepad tabbed page. Older builds used the
 * plain name; since December 2026 Steam ships hashed names, so resolve them
 * from Steam's own class map and match either.
 */
export const tabbedPageSelector = (name: TabbedPageClass): string => {
  if (!tabbedPageClasses) {
    try {
      tabbedPageClasses = (findClassModule((m: any) => m.TabHeaderRowWrapper && m.TabContentsScroll && m.TabRowTabs) ?? {}) as Partial<Record<TabbedPageClass, string>>;
    } catch (err) {
      console.error('[SteamGridDB] Tabbed page class lookup failed', err);
      tabbedPageClasses = {};
    }
  }
  const hashed = tabbedPageClasses?.[name];
  return hashed && hashed !== name ? `:is(.${name}, .${CSS.escape(hashed)})` : `.${name}`;
};
