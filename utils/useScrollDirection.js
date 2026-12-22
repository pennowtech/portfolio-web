import { useEffect, useState } from 'react';

// Which way the reader is scrolling, for chrome that should get out of the
// way while reading (scrolling down) and come back the moment they look for
// it (scrolling up): the site header, the article contents bar and the
// back-to-top button. Small movements are ignored so it doesn't flicker.
const THRESHOLD = 8;

export default function useScrollDirection() {
  const [state, setState] = useState({ direction: 'up', y: 0 });

  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;
    const read = () => {
      frame = 0;
      const y = window.scrollY;
      if (Math.abs(y - lastY) < THRESHOLD) return;
      const direction = y > lastY ? 'down' : 'up';
      lastY = y;
      setState((current) => (current.direction === direction && current.y === y ? current : { direction, y }));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(read);
    };
    setState({ direction: 'up', y: window.scrollY });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  return state;
}
