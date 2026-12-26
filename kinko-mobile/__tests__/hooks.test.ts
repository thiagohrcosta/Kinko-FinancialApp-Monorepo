import { act, renderHook } from '@testing-library/react-native';

import { useAction } from '@/hooks/use-action';
import { getLoans } from '@/services/loans';
import { failure, rails } from './support/rails';

it('two taps before the screen updates make one payment', async () => {
  const pay = jest.fn(async () => 'Paid.');
  const { result } = renderHook(() => useAction());
  await act(async () => {
    expect(await Promise.all([result.current.run(pay), result.current.run(pay)])).toEqual([true, false]);
  });
  expect(pay).toHaveBeenCalledTimes(1);
  expect(result.current.result).toEqual({ kind: 'done', message: 'Paid.' });
});

it('has words for an answer it does not understand', async () => {
  rails({ 'GET /loans': { status: 502, body: '<html>' } });
  await expect(getLoans()).rejects.toThrow("We couldn't load your loans.");
  rails({ 'GET /loans': () => Promise.reject(new Error('bug')) });
  await expect(getLoans()).rejects.toThrow("We couldn't load your loans.");
});

it('a refused session is an error even before anyone listens', async () => {
  rails({ 'GET /loans': failure(401, 'unauthorized') });
  await expect(getLoans()).rejects.toThrow('Your session has expired');
});
