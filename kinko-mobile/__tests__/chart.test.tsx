import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import InsightChart from '@/components/dashboards/insight-chart';
import WebChart from '@/components/dashboards/insight-chart.web';
import { offline, rails } from './support/rails';

jest.mock('@shopify/react-native-skia', () => {
  const path = { moveTo: jest.fn(), lineTo: jest.fn() };
  const { View } = jest.requireActual('react-native');
  return { Canvas: View, Path: () => null, Circle: () => null, Line: () => null, Skia: { Path: { Make: () => path, MakeFromSVGString: () => path } } };
});
jest.mock('@shopify/react-native-skia/lib/module/web', () => ({
  WithSkiaWeb: ({ opts, getComponent }: { opts: { locateFile: (file: string) => string }; getComponent: () => Promise<unknown> }) => {
    getComponent();
    const { Text } = jest.requireActual('react-native');
    return <Text>{opts.locateFile('canvaskit.wasm')}</Text>;
  },
}));

const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10));
const data = (n: number, value: number) => ({ dates: days(n), income: Array(n).fill(value), expenses: Array(n).fill(0) });
const INSIGHTS = 'GET /accounts/insights?range=';

it('draws the period and tells the values of a day, in UTC', async () => {
  rails({ [`${INSIGHTS}7`]: data(7, 1500), [`${INSIGHTS}30`]: data(30, 2_000_000), [`${INSIGHTS}14`]: offline() });
  render(<InsightChart />);
  expect(await screen.findByText('7')).toBeTruthy();
  act(() => fireGestureHandler(getByGestureTestId('chart-tap'), [{ x: 35 }]));
  expect(screen.getByText('Nov 1')).toBeTruthy();
  expect(screen.getByText('Income: $1.5k')).toBeTruthy();
  act(() => fireGestureHandler(getByGestureTestId('chart-pan'), [{ x: 80 }, { x: 80 }, { x: 5000 }]));
  expect(screen.getByText('Nov 2')).toBeTruthy();
  fireEvent.press(screen.getByText('Insight Dashboard'));
  expect(screen.queryByText('Nov 2')).toBeNull();

  fireEvent.press(screen.getByText('30D'));
  expect(await screen.findByText('$2.0M')).toBeTruthy();
  expect(screen.queryByText('2')).toBeNull(); // one label in three
  fireEvent.press(screen.getByText('14D'));
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
});

it('says when there is nothing to draw', async () => {
  rails({ [`${INSIGHTS}7`]: data(7, 0) });
  render(<InsightChart />);
  expect(await screen.findByText('No transactions in this period')).toBeTruthy();
  expect(screen.queryByText('$1')).toBeNull();
});

it('loads Skia first in a browser', () => {
  render(<WebChart />);
  expect(screen.getByText(/canvaskit-wasm@.*canvaskit\.wasm$/)).toBeTruthy();
});
