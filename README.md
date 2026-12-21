# ALMS Frontend

Nuxt 4 SPA, Nuxt UI, Pinia and TypeScript. Node 24 recommended. Install with `npm ci`; run `npm exec nuxt prepare`, `npm run lint`, `npm run format:check`, `npm run typecheck` and `npm run build`. The system readiness screen uses a real same-origin API call. For the complete local stack, see [ALMS-Backend setup](https://github.com/kamildstech-star/ALMS-Backend).

## Dashboard shell

Responsive layout, section navigation, theme controls, and a selectable date range. Financial sections show an explicit unavailable state until the respective API modules are implemented. The app does not display sample balances. Browser tests exercise the generated SPA with a controlled unavailable health response.

```sh
npm run build
npm exec playwright install chromium
npm run test:browser
```
