## What's changed

- Fixed a startup error that could prevent the Big Picture Library from opening.
- The game picker now searches immediately when a title is already filled in. Older results no longer replace newer ones as you type.
- Failed artwork searches now offer **Retry**. If a game can't be found, the game picker opens. When SteamGridDB provides a retry time for a rate limit, the error shows how long to wait.
- Opening a second artwork window no longer interrupts the first search. Saved shortcut matches survive temporary outages.
- **Collections** checks file contents before replacing artwork. Images tracked only by file size in older versions stay protected by default.
- Artwork updates check the active Steam account and keep a recovery copy during replacement. Old icons are removed only after the new icon has been saved.
- Desktop artwork windows apply Fluent styling before they appear and position tags based on the window width.

## Install or update

1. Install [Millennium](https://steambrew.app/) with Starlight support if you haven't already.
2. Download `steamgriddb.star` from **Assets** and copy it to `Steam/millennium/plugins/`, replacing the previous file if prompted.
3. Restart Steam and make sure **SteamGridDB** is enabled in Millennium's plugin settings.

You'll need a free [SteamGridDB API key](https://www.steamgriddb.com/profile/preferences/api). Enter it in the plugin settings.

In Big Picture, use [Plugins Hub](https://github.com/DevsNate/PluginsHub-Millennium) to open the panel from Quick Access.
