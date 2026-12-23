import React from 'react';
import { ImGithub, ImInstagram, ImTwitter } from 'react-icons/im';

const MenuItems = [
  { title: 'Home', path: 'home' },
  { title: 'Projects', path: 'projects' },
  { title: 'About', path: 'about-me' },
  { title: 'Articles', path: 'page' },
  { title: 'Contact', path: 'contact' }
];

const FooterMainMenuItems = [
  { title: 'Home', path: '/' },
  { title: 'About', path: '/about-me' },
  { title: 'Articles', path: '/page' },
  { title: 'Contact', path: '/contact' }
];

const SocialIconList = [
  {
    icon: <ImGithub />,
    path: 'https://github.com/techishdeep',
    title: 'GitHub'
  },
  {
    icon: <ImInstagram />,
    path: 'https://instagram.com/techishdeep',
    title: 'Instagram'
  },
  {
    icon: <ImTwitter />,
    path: 'https://x.com/techishdeep',
    title: 'X / Twitter'
  }
];

export { MenuItems, FooterMainMenuItems, SocialIconList };
