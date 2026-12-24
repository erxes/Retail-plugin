import { describe, expect, it } from 'vite-plus/test';
import { createNews } from '../news.ts';

const listening = (options: { once: boolean }) => {
  const told: string[] = [];

  return { told, news: createNews((value) => told.push(value), options) };
};

describe('news for the till', () => {
  it('waits until the page listens, and is told once', () => {
    const { told, news } = listening({ once: true });

    news.set('first');
    news.set('second');
    expect(told).toEqual([]);

    news.listen(true);
    news.listen(true);
    expect(told).toEqual(['second']);
  });

  it('that comes while no page listens reaches the next one', () => {
    const { told, news } = listening({ once: true });

    news.listen(true);
    news.listen(false);
    news.set('link');
    expect(told).toEqual([]);

    news.listen(true);
    expect(told).toEqual(['link']);
  });

  it('that still holds is told to each page anew', () => {
    const { told, news } = listening({ once: false });

    news.listen(true);
    news.set('0.2.0');
    news.listen(false);
    news.listen(true);

    expect(told).toEqual(['0.2.0', '0.2.0']);
  });
});
