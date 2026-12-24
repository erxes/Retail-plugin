import { onTestFinished } from 'vite-plus/test';
import { device, useDevice } from '#/device.ts';

/** Makes each statement take a tablet's time, a few ms there and back, until the test is over. */
export const slowDown = () => {
  const real = device();

  useDevice({
    ...real,
    query: async (sql, params) => {
      await new Promise((done) => setTimeout(done, 3));

      return real.query(sql, params);
    },
  });
  onTestFinished(() => useDevice(real));
};
