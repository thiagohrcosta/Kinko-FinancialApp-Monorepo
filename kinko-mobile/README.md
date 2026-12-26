# Kinko mobile

The customer's app: balance, statement, payment by code, loans, and the authorization of card purchases. Built with
[Expo](https://docs.expo.dev) and Expo Router. It talks to the same API as the web app, so the same account shows the
same balance, statement and payments on both.

## Run it

Start the backend with `docker compose up` from the monorepo root, then:

```bash
yarn install
yarn start        # Android emulator, iOS simulator or Expo Go
yarn web          # in a browser: http://localhost:8081
```

Put the address of the API in `.env.local` (`EXPO_PUBLIC_API_URL`, default `http://localhost:3000`):

- Android emulator: `http://10.0.2.2:3000`. Physical device: your machine's LAN IP, or `adb reverse tcp:3000 tcp:3000`
  and `localhost`.
- In a browser the backend must allow the origin (`KINKO_CORS_ORIGINS`; the default port is allowed in development). The
  insight chart loads Skia's CanvasKit (WebAssembly) from jsDelivr on the web.

## Where things are

| Path | What it is |
| --- | --- |
| `app/` | Screens only: every file here is a route |
| `services/api.ts` | The one HTTP client: token, timeouts, error messages, and the end of the session (401 or blocked login) |
| `hooks/use-focused-data.ts` | Loads a screen's data every time the person comes back to it |
| `hooks/use-action.ts` | One change at a time, however fast the taps |
| `hooks/use-live-updates.ts` | News from the backend over WebSocket: the screen asks the API again |
| `utils/dates.ts`, `utils/money.ts` | UTC dates and integer cents, the same as the web |

The app never calculates money: it shows what the API answers. A payment sends the amount the customer confirmed, and the
backend refuses it if it is no longer that.

Requesting the card and paying invoices are only on the web for now.

## Checks (same as CI)

`yarn lint`, `yarn typecheck`, `yarn test --ci`. The tests fail below 100% coverage. They answer for the API at the network
level (`__tests__/support/rails.ts`) and run in New York time, so a date that is not in UTC breaks them.
