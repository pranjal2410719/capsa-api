import { createHash } from 'node:crypto';

export function createMemorySduiStore() {
  let current = {
    schemaVersion: 1,
    screen: 'home',
    updatedAt: new Date().toISOString(),
    widgets: [
      {
        id: 'hero-main',
        type: 'hero_banner',
        title: 'Exam-ready packs,\nstrictly offline.',
        subtitle: 'PDFs, slides, notes & PYQs inside your private vault.',
        ctaLabel: 'Open Pack',
        gradientHex: ['#735BF2', '#9E8BF9'],
        action: { type: 'open_course', id: 'dsa-101' },
      },
      {
        id: 'notice-1',
        type: 'announcement_strip',
        title: 'New PYQ sheets added for OS & Data Structures',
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
