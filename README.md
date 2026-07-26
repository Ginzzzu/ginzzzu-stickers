# Ginzzzu’s Stickers

[Русская версия](README.ru.md)

**Ginzzzu’s Stickers** is a system-independent module for **Foundry Virtual Tabletop 14** that turns Journal pages into interactive sticky notes displayed directly in the game interface.

Use stickers to prepare sessions, keep NPC notes, track clues and tasks, organize locations and encounters, attach notes to scenes or tokens, and reveal either the entire sticker or only selected parts to players.

## Highlights

### Create and organize stickers

- Create a blank sticker or start from a built-in template:
  - Important
  - Tasks
  - NPC
  - Clues
  - Scene Plan
  - Session Prep
  - Combat
  - Location
- Edit the title and content directly on the sticker.
- Save with `Ctrl+S`, the confirmation button, or by clicking outside the editor.
- Change sticker color, bold-text marker color, text size, width, and height.
- Add checklists and Foundry document links.
- Assign up to five semantic labels to a sticker.
- Collapse, lock, duplicate, hide, restore, or delete stickers.

### Screen and map placement

A sticker can be placed in one of two modes:

- **On Screen** — stays in the interface while the map is panned or zoomed.
- **On Map** — is anchored to scene coordinates and moves and scales with the canvas.

Use the placement icon before the sticker title to switch between the two modes.

### Scene assignment

- Show a sticker on every scene or only on selected scenes.
- Search scenes by name.
- Browse scenes grouped by Foundry folders.
- Map stickers store a separate position for each assigned scene.

### Sticker catalog and workspace tools

- Open a searchable catalog of all stickers.
- Filter by scene assignment, label, placement type, visibility, collapsed state, or token binding.
- Focus a sticker from the catalog without rebuilding the rest of the workspace.
- Automatically arrange visible unlocked stickers as:
  - grid;
  - cascade;
  - left or right columns;
  - collapsed row along the top or bottom edge.
- Select and move several stickers as a group.
- Bring off-screen stickers back into the visible workspace.

### Sharing with players

- Share a sticker with every player or only selected recipients.
- Send a separate read-only copy without granting access to the service Journal.
- Share:
  - the full sticker; or
  - only selected sections and checklist items.
- Reveal or hide sections directly from the GM sticker.
- Hidden content is filtered before it is sent to players.
- Players may collapse or locally dismiss a shared sticker.
- The GM can show it again or remove it from all recipients.

The eye button in the quick-action row opens sharing settings. Right-clicking an active eye removes the sticker from players after confirmation.

### Token and actor bindings

A sticker can be linked to specific tokens or to an actor, including future tokens created from that actor.

Available binding modes:

- **Link only** — keeps the relation without changing sticker visibility.
- **Token present** — shows the sticker while a linked token is present on the scene.
- **GM selected** — shows the sticker when the GM selects a linked token.
- **Player clicked** — shows an authorized shared sticker when a player clicks a linked token.

Additional tools include:

- drag a token or actor onto the chain button to open binding settings;
- add controlled tokens;
- jump to a linked token;
- show connector lines never, on hover, or always;
- display a ring at the linked token;
- follow an off-screen arrow to the token.

The chain button opens binding settings. Right-clicking an active chain removes all bindings after confirmation.

## Installation

### Manifest URL

In Foundry VTT, open **Add-on Modules → Install Module**, paste the following URL into **Manifest URL**, and install:

```text
https://github.com/Ginzzzu/ginzzzu-stickers/releases/latest/download/module.json
```

### Manual installation

1. Download `ginzzzu-stickers.zip` from the latest GitHub Release.
2. Extract it into:

```text
Data/modules/ginzzzu-stickers
```

3. Restart Foundry VTT.
4. Enable **Ginzzzu’s Stickers** in the world’s module settings.

## First-time setup

1. Enable the module in your world.
2. Open **Game Settings → Configure Settings → Module Settings**.
3. Open **Ginzzzu’s Stickers → Sticker Journal**.
4. Select an existing Journal or create a dedicated service Journal.
5. Choose how new and existing sticker pages should be organized.

Ordinary pages in the selected Journal are not modified. The module manages only pages marked as stickers and its own service section pages.

## Quick start

1. Select **Stickers** in the scene controls.
2. Click **Create Sticker** and choose a template.
3. Double-click the title or content to edit.
4. Use the quick-action row:
   - placement icon — switch between screen and map placement;
   - eye — configure player sharing;
   - chain — configure token or actor bindings;
   - scene icon — assign scenes;
   - label icons — add or remove labels.
5. Open the three-dot menu for appearance, checklist, Journal, duplication, visibility, and deletion commands.
6. Use **Sticker List** to search and manage the whole collection.
7. Use **Automatic Layout** to clean up the current workspace.

## GM and player access

### Game Master

The GM can create and edit stickers, manage scenes and bindings, share content, control partial visibility, and organize the sticker Journal.

### Players

Players receive read-only copies explicitly shared with them. They can collapse a sticker, interact with visible checklist items, or hide the copy locally. They do not receive access to hidden sections, unrelated GM notes, or the service Journal.

## Compatibility

- Foundry Virtual Tabletop: **14**
- Game systems: **system-independent**
- External dependencies: **none**
- Languages:
  - English
  - Russian

## Updating

Modules installed through the Manifest URL can be updated through Foundry’s normal module update interface.

The stable Manifest URL always points to the latest published release:

```text
https://github.com/Ginzzzu/ginzzzu-stickers/releases/latest/download/module.json
```

## Support and bug reports

Use [GitHub Issues](https://github.com/Ginzzzu/ginzzzu-stickers/issues) for bug reports and feature suggestions.

A useful bug report should include:

- Foundry VTT version;
- game system and version;
- steps to reproduce;
- expected and actual behavior;
- browser console errors, when available;
- screenshots or a short recording, when helpful.

Contact: [stepangrakov@gmail.com](mailto:stepangrakov@gmail.com)

## Development and AI disclosure

Project concept, feature direction, UX decisions, testing, and release management: **Ginzzzu**.

All program code was created with **ChatGPT** under the project author’s direction and was reviewed and tested in Foundry Virtual Tabletop.

## License

This project is distributed under the [MIT License](LICENSE).
