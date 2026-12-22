import React from 'react';
import RecentArticles from './RecentArticles';
import SidebarTags from './SidebarTags';
import Search from './Search';

const Sidebar = ({ recentPosts, tags, className }) => (
  <aside
    aria-label='Article discovery'
    className={`min-w-0 border-t border-slate-200 pt-8 text-base dark:border-graphite-700 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0 ${className || ''}`}
  >
    <Search />
    <RecentArticles recentPosts={recentPosts} />
    <SidebarTags tags={tags} />
  </aside>
);

export default Sidebar;
