// Blushroom: "interior magazine × shop receipt". #FFBAFF is the required primary color.
import { Platform } from 'react-native';

export const C = {
  pink: '#FFBAFF', // primary (hackathon rule): the page itself
  ink: '#1B0B18', // near-black plum ink
  inkSoft: '#5C3755',
  paper: '#FFF6FC', // swing tags and receipts
  rule: 'rgba(27,11,24,0.85)',
  stamp: '#E5341D', // the one warm accent: price-drop stamp
};

export const F = {
  serif: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
  mono: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }),
};
