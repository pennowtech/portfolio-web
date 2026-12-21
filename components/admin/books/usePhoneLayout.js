import { useSyncExternalStore } from 'react';

const query = '(max-width: 767px)';
const subscribe = (notify) => {
  const media = window.matchMedia(query);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const matches = () => window.matchMedia(query).matches;
const pending = () => null;

// Wait for the browser to choose a layout before mounting either set of controls.
export default function usePhoneLayout() {
  return useSyncExternalStore(subscribe, matches, pending);
}
