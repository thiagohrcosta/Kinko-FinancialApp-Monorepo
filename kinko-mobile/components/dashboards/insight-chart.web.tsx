import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { ActivityIndicator } from 'react-native';

// On the web (`expo start --web`) Skia runs on CanvasKit (WebAssembly), which
// must be loaded before any module that touches `Skia` is evaluated. So the
// chart is imported only after CanvasKit is ready.
const CANVASKIT_VERSION = '0.40.0'; // keep in step with node_modules/canvaskit-wasm

export default function InsightChart() {
  return (
    <WithSkiaWeb
      opts={{ locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/canvaskit-wasm@${CANVASKIT_VERSION}/bin/full/${file}` }}
      getComponent={() => import('./home-graphic-chart')}
      fallback={<ActivityIndicator style={{ marginVertical: 24 }} />}
    />
  );
}
