import { createHash } from 'node:crypto';

export function createMemorySduiStore() {
  let current = {
    schemaVersion: 1,
    screen: 'home',
    updatedAt: new Date().toISOString(),
    widgets: [
      {
        id: 'hero-sdui-live',
        type: 'hero_banner',
        title: 'OS & Finals Sprint\nUpdated Live!',
        subtitle: 'Scheduling, Deadlocks & Paging — pushed via SDUI.',
        ctaLabel: 'Open OS Pack',
        gradientHex: ['#735BF2', '#9E8BF9'],
        action: { type: 'open_course', id: 'os-201' },
      },
      {
        id: 'notice-sdui-live',
        type: 'announcement_strip',
        title: 'Live SDUI update active — tap to browse all courses',
        action: { type: 'open_tab', id: 'courses' },
      },
    ],
  };

  function computeEtag(payload) {
    const hash = createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex')
      .slice(0, 16);
    return `"${hash}"`;
  }

  return {
    getHome() {
      return { payload: current, etag: computeEtag(current) };
    },
    setHome(next) {
      current = {
        ...next,
        updatedAt: new Date().toISOString(),
      };
      return { payload: current, etag: computeEtag(current) };
    },
  };
}
