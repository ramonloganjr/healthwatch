import type { Key } from '../i18n';

export interface NavItem {
  key: Key;
  href: string;
}
export interface NavGroup {
  key: Key;
  items: NavItem[];
}

/** Site navigation, shared by the header, the mobile menu and the footer. */
export const NAV: NavGroup[] = [
  {
    key: 'nav.group.health',
    items: [
      { key: 'nav.overview', href: '/overview/' },
      { key: 'nav.surveillance', href: '/surveillance/' },
      { key: 'nav.infectious', href: '/infectious-diseases/' },
      { key: 'nav.ncd', href: '/non-communicable-diseases/' },
      { key: 'nav.mortality', href: '/mortality/' },
      { key: 'nav.capacity', href: '/healthcare-capacity/' },
      { key: 'nav.funding', href: '/healthcare-capacity/facility-funding/' },
      { key: 'nav.conditions', href: '/conditions/' },
    ],
  },
  {
    key: 'nav.group.explore',
    items: [
      { key: 'nav.regions', href: '/regions/' },
      { key: 'nav.explorer', href: '/explorer/' },
      { key: 'nav.trends', href: '/trends/' },
      { key: 'nav.indicators', href: '/indicators/' },
      { key: 'nav.compare', href: '/compare/' },
    ],
  },
  {
    key: 'nav.group.data',
    items: [
      { key: 'nav.data', href: '/data/' },
      { key: 'nav.datasets', href: '/datasets/' },
      { key: 'nav.developers', href: '/developers/' },
      { key: 'nav.sources', href: '/sources/' },
      { key: 'nav.methodology', href: '/methodology/' },
      { key: 'nav.research', href: '/research/' },
    ],
  },
  {
    key: 'footer.about',
    items: [
      { key: 'nav.about', href: '/about/' },
      { key: 'nav.faq', href: '/faq/' },
      { key: 'nav.contribute', href: '/contribute/' },
      { key: 'nav.report', href: '/report-issue/' },
      { key: 'nav.disclaimer', href: '/disclaimer/' },
      { key: 'nav.privacy', href: '/privacy/' },
      { key: 'nav.terms', href: '/terms/' },
      { key: 'nav.accessibility', href: '/accessibility/' },
    ],
  },
];

/** Utility row above the logo. */
export const UTILITY: NavItem[] = [
  { key: 'nav.about', href: '/about/' },
  { key: 'nav.methodology', href: '/methodology/' },
  { key: 'nav.disclaimer', href: '/disclaimer/' },
  { key: 'nav.privacy', href: '/privacy/' },
  { key: 'nav.accessibility', href: '/accessibility/' },
  { key: 'nav.report', href: '/report-issue/' },
];
