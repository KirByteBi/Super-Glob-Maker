# Super Glob Maker (Angular)

`angular-app` is the Angular migration workspace. Its root component provides the existing game canvas and starts the runtime after Angular renders it. Runtime modules are compiled from TypeScript files in `src/app/legacy/`, loaded in the same order as the original page. The original JavaScript files and root entry point remain untouched until the Angular build and gameplay parity are verified.

The legacy modules are an incremental compatibility bridge: they preserve existing JavaScript behavior and temporarily opt out of TypeScript diagnostics while the engine is ported. The Angular bootstrap and application shell remain strictly type-checked with `npm run typecheck`.

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:4200/`.

## Build

```bash
npm run build
```

The production build uses the GitHub Pages base path and disables source maps. It copies only the game’s runtime image directories; Markdown and SQL files are not included in the deployed output. The original image files are copied as static assets without conversion.
