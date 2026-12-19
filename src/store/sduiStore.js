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

  let currentProfile = {
    schemaVersion: 1,
    screen: 'profile',
    updatedAt: new Date().toISOString(),
    widgets: [
      {
        id: 'profile-hero',
        type: 'profile_header',
        badge: 'Protected Vault',
        subtitle: 'Encrypted offline study workspace',
      },
      {
        id: 'profile-stats',
        type: 'stat_row',
        items: [
          { label: 'Enrolled', key: 'enrolled' },
          { label: 'Saved', key: 'bookmarks' },
          { label: 'Offline', key: 'offline' },
        ],
      },
      {
        id: 'menu-prefs',
        type: 'menu_item',
        title: 'Reading Preferences',
        subtitle: 'Theme, font size, keep screen on',
        icon: 'tune',
        action: { type: 'open_preferences', id: 'reader_prefs' },
      },
      {
        id: 'menu-alerts',
        type: 'menu_item',
        title: 'Alerts & Updates',
        subtitle: 'One-way course notifications',
        icon: 'notifications',
        action: { type: 'open_alerts', id: 'alerts' },
      },
      {
        id: 'menu-security',
        type: 'menu_item',
        title: 'Content Protection',
        subtitle: 'FLAG_SECURE active in all readers',
        icon: 'shield',
        action: { type: 'open_preferences', id: 'reader_prefs' },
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
    getProfile() {
      return { payload: currentProfile, etag: computeEtag(currentProfile) };
    },
    setProfile(next) {
      currentProfile = {
        ...next,
        updatedAt: new Date().toISOString(),
      };
      return { payload: currentProfile, etag: computeEtag(currentProfile) };
    },
  };
}
