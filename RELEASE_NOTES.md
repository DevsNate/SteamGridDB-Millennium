## SteamGridDB 1.3.1

- Desktop artwork windows prepare Fluent styles before rendering. Tag placement uses the width of the artwork window.
- Game search starts immediately for a prefilled title and ignores outdated results when you type or close the picker.
- Fixed a Big Picture Library startup error caused by looking up controller button prompts before Steam finished signing in.
- Failed artwork searches now stop loading and offer Retry. A missing game opens the game picker. Rate limits show the wait time when SteamGridDB provides it in seconds.
- Opening a second artwork window no longer cancels the first window's search. A temporary outage leaves saved shortcut matches in place.
- Collections checks the contents of existing artwork before replacing it. Older records with only the file size stay protected by default.
- Artwork updates check the active Steam account and keep a recovery copy while Steam replaces an existing image. Icon updates write the replacement before removing older files.

## Install

1. Download `steamgriddb.star` below.
2. Put it in `Steam\millennium\plugins\`.
3. Restart Steam and enable SteamGridDB in Millennium's plugin settings.

Updating from an older version: replace the old `steamgriddb.star` and restart Steam. Your API Key and settings are kept.

## Requirements

- A Starlight-capable Millennium.
- Your own free [SteamGridDB API Key](https://www.steamgriddb.com/profile/preferences/api).
- On the desktop, the settings are in Millennium's plugin settings. In Big Picture, the optional [Plugins Hub](https://github.com/DevsNate/PluginsHub-Millennium) plugin shows them in Quick Access.

Tested on Windows with Steam build 1797451042 and a local build of Millennium 3.8.0.
