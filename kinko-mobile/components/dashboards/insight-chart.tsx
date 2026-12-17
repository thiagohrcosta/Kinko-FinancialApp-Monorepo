// Native: Skia is built into the app, so the chart renders directly.
// (Kept outside app/: Expo Router eagerly loads every file there, which on the web
// would evaluate Skia before CanvasKit is loaded.)
export { default } from './home-graphic-chart';
