## New: Desktop window appearance

The desktop window can now match your Steam theme. Pick it in the plugin's settings under **Desktop Window → Appearance**:

- **Default:** Big Picture's own colors, as before.
- **Fluent:** neutral grays and the Segoe font, to match Fluenty-style themes.
- **Follow Theme:** uses the colors and font your theme provides for this window. Themes that provide none look like Default.

## Upstream fixes

- Clicking or pressing A on the preview in the Official artwork popup no longer applies it right away. Only **Apply** does.
- Custom icons for Steam games now show in the library right after you apply or reset them.
- The icon preview in the Official artwork popup is smaller.

## Port fixes

- "Change Artwork..." no longer goes missing from the library's right-click menu when the Epic Games plugin is installed.
- If Millennium loads Steam without the plugin's changes, which has happened on Linux, the plugin now adds "Change Artwork..." and its window setup itself.

## Install

1. Download `steamgriddb.star` below.
2. Put it in `Steam\millennium\plugins\`.
3. Restart Steam and enable SteamGridDB in Millennium's plugin settings.

Updating from 1.0 or 1.1: replace the old `steamgriddb.star` and restart Steam. Your API Key and settings are kept.

## Requirements

- A Starlight-capable Millennium (verified with v3.6.2).
- Your own free [SteamGridDB API Key](https://www.steamgriddb.com/profile/preferences/api).
- On the desktop, the settings are in Millennium's plugin settings. In Big Picture, the optional [Plugins Hub](https://github.com/DevsNate/PluginsHub-Millennium) plugin shows them in Quick Access.
