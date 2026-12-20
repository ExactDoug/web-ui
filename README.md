# NetXMS Web Console

A Vue 3 single-page management console for the [NetXMS](https://netxms.org) network
monitoring system, communicating with the NetXMS server over its WebAPI (REST/JSON).

It is a ground-up redesign of the legacy Java/RWT desktop client, covering the object tree,
alarms, data collection, dashboards, network maps, logs, and server configuration.

**Status: early development.** Interfaces and layout still change frequently, and some views
are stubs behind an "under construction" overlay.

## Quick start

You need netxmsd 7.0 or later with the WebAPI enabled. The latest NetXMS release covers most
views; a few need netxmsd from `master`. The WebAPI listens on `127.0.0.1:8000` by default. To reach it
from a container or another host, set this in `netxmsd.conf`, restart netxmsd and firewall port
8000 (the WebAPI has no TLS):

```ini
[WEBAPI]
Address = 0.0.0.0
Port = 8000
```

### Docker

```sh
docker run -d --name web-ui -p 8080:80 -e NETXMS_WEBAPI=10.0.0.5:8000 ghcr.io/netxms/web-ui:latest
```

Open `http://localhost:8080` and sign in with a NetXMS user. `NETXMS_WEBAPI` is the netxmsd
WebAPI as `host:port`. The container serves plain HTTP; put TLS in front of it for anything beyond
a test. Tags and the image's own build: [`docker/README.md`](docker/README.md).

### Release package on nginx

Download `web-ui-<version>.tar.gz` and its `.sha256` from
[GitHub Releases](https://github.com/netxms/web-ui/releases), then, on the nginx host (nginx 1.18
or later) and with `0.9.0` replaced by the downloaded version:

```sh
sha256sum -c web-ui-0.9.0.tar.gz.sha256
tar -xzf web-ui-0.9.0.tar.gz
sudo mkdir -p /var/www/web-ui
sudo cp -r web-ui-0.9.0/. /var/www/web-ui/
```

The site config and snippets are in [`deploy/nginx/`](deploy/nginx/) of this repository: copy
`snippets/*.conf` to `/etc/nginx/snippets/` and `web-ui.conf` to `/etc/nginx/conf.d/`, change it
at every `EDIT` mark (host name, TLS certificate, WebAPI address, web root), and reload nginx. Details,
updates and troubleshooting: [`deploy/README.md`](deploy/README.md).

## Development requirements

- Node.js `^22.22.2 || ^24.15.0 || >=26.0.0` (the `engines` range in `package.json`)
- Yarn 4 via Corepack: `corepack enable`; on Node 25+ install Corepack first with
  `npm install -g corepack@0.36.0`
- A reachable NetXMS server with the WebAPI component enabled

## Setup

```sh
yarn
```

Point the dev server at your NetXMS server by creating a `.env.local`:

```sh
VITE_API_TARGET=https://your-netxms-server/api
```

The dev server proxies `/api` to that target (defaulting to `http://localhost:8000`), so the
browser sees a same-origin API and no CORS configuration is needed on the server.

## Scripts

| Command | Description |
| --- | --- |
| `yarn dev` | Start the Vite dev server |
| `yarn build` | Production build (set `VITE_SOURCEMAP=true` for sourcemaps) |
| `yarn preview` | Serve the production build locally |
| `yarn test:unit` | Run unit tests (Vitest, jsdom) |
| `yarn lint` | Lint and autofix (oxlint, then ESLint) |
| `yarn format` | Format `src/` with oxfmt |

`yarn test:parity` runs the optional round-trip tests for dashboards and network maps against
a live server. They are skipped unless connection details are supplied:

```sh
NETXMS_URL=http://your-server:8000 NETXMS_USER=admin NETXMS_PASSWORD=... yarn test:parity
```

`yarn test:e2e` runs the browser tests in `e2e/` (Playwright, headless Chromium) against a
production build, and `yarn test:e2e:gallery` screenshots every main screen in light, dark and a
narrow window into `e2e/.gallery/index.html`. Install the browser once with
`yarn playwright install chromium`. They use the fixtures with `VITE_USE_MOCKS=true`:

```sh
VITE_USE_MOCKS=true yarn test:e2e
```

Without it they sign in to the server in `VITE_API_TARGET` as `NETXMS_USER` / `NETXMS_PASSWORD`,
both read from `.env.local`. Such a run leaves the server as it found it: it can only create items
named `e2e-`, removes them again, and fails if any remain. Preferences stay in the browser.

### Running without a server

Set `VITE_USE_MOCKS=true` to serve `/api` from the static fixtures in `mocks/` instead of a
real server. A module listed in `VITE_MODULES` can ship its own fixtures in
`src/modules/<id>/mocks/`, which are checked before `mocks/`. The fixtures are served by the dev
server and the demo Docker image, and are never part of a bundle.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | Base path the app calls |
| `VITE_API_TARGET` | `http://localhost:8000` | Dev/preview proxy target |
| `VITE_ALLOWED_HOSTS` | empty | Extra host names, comma-separated and bare (no scheme or port), that `yarn dev` and `vite preview` answer to; a leading `.` allows subdomains. `localhost` and IP addresses always work |
| `VITE_USE_MOCKS` | `false` | Serve the API from `mocks/` |
| `VITE_MODULES` | empty | Enterprise modules compiled into the build, e.g. `example`. Each module is a separate checkout of its own repository at `src/modules/<id>/`, which git ignores; an unknown id fails the build |
| `VITE_FORCE_MODULES` | empty | Show these compiled-in modules even when the server does not report their component |
| `VITE_DEMO_CONTENT` | on in `yarn dev` and `--mode demo`, off in release builds | Demo maps, dashboards and data center, and the map demo toolbar |
| `VITE_THEME_PICKER` | `true` | `false` removes the color theme picker; the default theme applies |
| `VITE_MAX_CONCURRENT_REQUESTS` | `6` | Requests the console keeps in flight at once |
| `VITE_SOURCEMAP` | `false` | Emit sourcemaps from `yarn build` |
| `VITE_VUE_DEVTOOLS` | `false` | Vue DevTools in `yarn dev`: the widget at the bottom of the page, its Alt+Shift+D shortcut and the component inspector |

## Building and deploying

[`deploy/README.md`](deploy/README.md) covers release and demo bundles and the nginx host setup;
[`docker/README.md`](docker/README.md) the Docker images (console, and a demo on mock data). In
short: `yarn build` for a release bundle, `yarn build --mode demo` for a demo bundle, served by
nginx with `deploy/nginx/`.

## Architecture

```
Router (src/router/)      Route definitions and auth guards
  Views (src/views/)      Page-level components, lazy-loaded
  Components              Reusable UI, built on PrimeVue
  Composables             Shared reactive logic

Queries (src/queries/)    TanStack Query - all server state, cached and refetched
  API (src/api/)          HTTP layer, one module per WebAPI domain
Stores (src/stores/)      Pinia - client-only state (selections, UI preferences)

Modules (src/modules/)    Enterprise modules, one folder each; compiled in per build
                          (VITE_MODULES), shown only when the server has the component
```

Server state lives in TanStack Query, never in Pinia. All HTTP goes through `src/api/` —
components and stores never call `fetch` directly.

Built with Vue 3 (Composition API, `<script setup>`), Vue Router, Pinia, TanStack Query,
PrimeVue, ECharts, and Cytoscape. JavaScript, not TypeScript. Linting with oxlint and ESLint;
formatting with oxfmt.

PrimeVue stays on 4.x (with `@primeuix/themes` 2.x and `primeicons` 7.x): those are MIT, while
PrimeVue 5, `@primeuix/themes` 3 and `primeicons` 8 moved to the commercial PrimeUI License. Don't
`yarn up` them to `latest`; `yarn up primevue@^4` stays on the 4.x line.

`CLAUDE.md` documents the conventions in more detail.

## Recommended editor setup

### VS Code

[VS Code](https://code.visualstudio.com/) with [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar)
(disable Vetur) and the oxc extension. See `.vscode/extensions.json`.

### Zed

Install the **Vue** and **Oxc** extensions (`zed: extensions`). ESLint, EditorConfig and Vitest
(gutter run buttons) work out of the box. Project settings are in `.zed/settings.json`.

## License

Copyright (c) 2003-2026 Raden Solutions.

Licensed under the GNU General Public License, version 2 or (at your option) any later version.
See [`LICENSE`](LICENSE).
