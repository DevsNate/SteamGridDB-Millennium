import { Fragment, type ReactNode } from 'react';
import { fakeRenderComponent, findModuleByExport } from 'millennium';
import { popupCreated, popupParams } from './serve-hooks';

/**
 * Runtime stand-ins for the serve patches in backend/main.lua, for clients where
 * Millennium served Steam's code unpatched (on Linux the hook that applies serve
 * patches can fail to load, and a Steam update can move the patched code). Each
 * one first checks Steam's code for the served call and does nothing if it's there.
 */

type Apps = Array<{ appid: number }>;
type Unpatch = () => void;

const unpatches: Unpatch[] = [];

// Steam's library context menu class, rendered by an exported wrapper that only
// passes navigation props. Found the way upstream's Decky plugin finds it.
const findLibraryContextMenu = (): any => {
  const module = findModuleByExport((exported: any) => typeof exported === 'function'
    && exported.toString().includes('().LibraryContextMenu'));
  if (!module) return null;

  for (const exported of Object.values(module)) {
    if (typeof exported !== 'function' || !exported.toString().includes('navigator:')) continue;
    const type = fakeRenderComponent(exported)?.type;
    if (typeof type?.prototype?.BuildManageSubmenu === 'function') return type;
  }
  return null;
};

const hasServedCall = (target: object, name: string) => Object.getOwnPropertyNames(target).some((key) => {
  const value = Object.getOwnPropertyDescriptor(target, key)?.value;
  return typeof value === 'function' && value.toString().includes(name);
});

/** "Change Artwork..." after Manage, like the served menu. */
const patchLibraryMenu = (menuItem: (apps: Apps) => ReactNode) => {
  const Menu = findLibraryContextMenu();
  if (!Menu) {
    console.warn('[SteamGridDB] Library context menu not found; "Change Artwork..." is unavailable.');
    return;
  }
  const prototype = Menu.prototype;
  if (hasServedCall(prototype, 'libraryMenuItem')) return;

  const original = prototype.BuildManageSubmenu;
  prototype.BuildManageSubmenu = function (this: unknown, apps: Apps, ...rest: unknown[]) {
    const submenu = original.call(this, apps, ...rest);
    let item: ReactNode = null;
    try {
      item = menuItem(apps);
    } catch (error) {
      console.error('[SteamGridDB] Library menu item', error);
    }
    return item ? <Fragment>{submenu}{item}</Fragment> : submenu;
  };
  unpatches.push(() => {
    prototype.BuildManageSubmenu = original;
  });
};

/** Our popout's params and new windows' setup, like the served CreatePopup. */
const patchCreatePopup = () => {
  const PopupManager = (globalThis as any).g_PopupManager?.constructor;
  const original = PopupManager?.CreatePopup;
  if (typeof original !== 'function') {
    console.warn('[SteamGridDB] Steam\'s popup manager not found; the desktop window won\'t remember its size.');
    return;
  }
  if (original.toString().includes('popupParams')) return;

  PopupManager.CreatePopup = function (this: unknown, name: string, params: unknown, ...rest: unknown[]) {
    const created = original.call(this, name, popupParams(name, params), ...rest);
    if (created?.popup) popupCreated(name, created.popup);
    return created;
  };
  unpatches.push(() => {
    PopupManager.CreatePopup = original;
  });
};

export const installServeFallbacks = (menuItem: (apps: Apps) => ReactNode) => {
  for (const install of [() => patchLibraryMenu(menuItem), patchCreatePopup]) {
    try {
      install();
    } catch (error) {
      console.error('[SteamGridDB] Serve fallback', error);
    }
  }
};

export const removeServeFallbacks = () => {
  while (unpatches.length) unpatches.pop()!();
};
