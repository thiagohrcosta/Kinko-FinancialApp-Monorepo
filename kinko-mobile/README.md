# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   This app uses **Yarn 1** (`yarn.lock`). Don't use `npm install`: it would create a
   `package-lock.json` that resolves different versions, and CI rejects it.

   ```bash
   yarn install
   ```

2. Start the app

   ```bash
   yarn start
   ```

3. Lint, typecheck and test (the same checks as CI)

   ```bash
   yarn lint && yarn typecheck && yarn test
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Kinko backend

The app talks to the same API as the web app (`EXPO_PUBLIC_API_URL`, default `http://localhost:3000`), so the same
account shows the same balance, statement and payments on both. Start the backend with `docker compose up` from the
monorepo root.

While the app is open, a purchase with the Kinko credit card shows its single-use code and then asks to authorize it
(`components/card-authorization-prompt.tsx`). Requesting the card and paying invoices are only on the web for now.

* Android emulator: `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000`. Physical device: your machine's LAN IP, or
  `adb reverse tcp:3000 tcp:3000` and `localhost`.
* In a browser (`npx expo start --web`, http://localhost:8081): the backend allows this origin in development
  (`KINKO_CORS_ORIGINS`). The insight chart loads Skia's CanvasKit (WebAssembly) from jsDelivr on the web.

## Get a fresh project

When you're ready, run:

```bash
yarn reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
