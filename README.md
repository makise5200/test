# Elise Quest

A small 3D story game: play Elise through her day — her bedroom, the living room, the washroom and the store.

## Everything is in this repository

Nothing has to be uploaded, connected or configured after you download it. The source code and every file the game loads are here:

| Folder | What it holds |
| --- | --- |
| `src/game/` | The game: scenes, cutscenes and the title screen |
| `src/game/sim/` | The rules (movement, doors, closet, story) and each room's walkable grid |
| `src/game/assets.ts` | The one list of every model and picture the game loads |
| `public/models/` | All 3D models (`.glb`): the three Elise outfits, the cashier, the four rooms, the title scene and the two cutscenes (`fridge_scene.glb`, `closet_scene.glb`) |
| `public/outfits/` | The three outfit pictures shown in the closet |
| `public/title/` | The "Elise Quest" title image the game shows |
| `source-assets/` | Original artwork that the game does not load directly (`title.png`) |
| `scripts/` | The tool that bakes a room's walkable grid from its model |
| `src/test/` | Tests for the rules |

About the models: `elise_v2_b.glb`, `elise_v2_c.glb` and `cashier.glb` are the supplied models with their textures stored as WebP, which makes them much smaller to download. `fridge_scene.glb` and `closet_scene.glb` are the supplied cutscene files `cut_01.glb` and `cut_02.glb` without the room parts the game already draws.

## Run it

Download the repository (Code → Download ZIP, or `git clone`), then in its folder:

```sh
bun install      # or: npm install
bun run dev      # or: npm run dev   — then open the address it prints
bun run test     # the rule tests
bun run build    # a production build
```

## Import it into Lovable

Give the repository's address to Lovable (or use Import project → Upload code with the ZIP). The models and pictures are plain files under `public/`, so they are served as they are: there is nothing to upload to storage and no asset to re-create. Copy the repository as it is and install the packages.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS
