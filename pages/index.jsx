import React from 'react';

import { Element } from 'react-scroll';
import { getPublishedBlogPosts } from '@utils/notion';

import FeaturedProjects from '@components/FeaturedProjects';
import AboutStrip from '../components/Intro/AboutStrip';
import HomeArticles from '../components/HomeArticles';
import ContactForm from '../components/ContactForm';
import FullLayout from '../components/FullLayout';
import AboutSection from '../components/Intro/AboutSection';
import HeaderMain from '../components/HeaderMain';

const Index = ({ posts }) => {
  const metaInfo = {
    title: 'SinghBuildsTech | Sukhdeep Singh, Technical Architect',
    metaKeywords: 'Technical Architect, Software Architecture, Embedded Systems, Rust, C++, Python, Microservices',
    metaDesc:
      'Portfolio of Sukhdeep Singh, a Technical Architect with 10+ years of experience across embedded systems, networking, distributed platforms, and software engineering.'
  };
  return (
    <FullLayout metaInfo={metaInfo}>
      <HeaderMain homepage />
      <Element id='home' className='element bg-white dark:bg-slate-950'>
        <AboutSection classProps='text-base leading-8' />
      </Element>
      <Element id='projects' className='element bg-slate-50 dark:bg-slate-900'>
        <FeaturedProjects />
      </Element>
      <Element id='page' className='element bg-white dark:bg-slate-950'>
        <HomeArticles posts={posts} showAsHorizontal={false} />
      </Element>
      <Element id='about-me' className='element bg-slate-50 dark:bg-slate-900'>
        <AboutStrip />
      </Element>
      <Element id='contact' className='element bg-white dark:bg-slate-950'>
        <ContactForm />
      </Element>
    </FullLayout>
  );
};

export const getStaticProps = async () => {
  const response = await getPublishedBlogPosts(5);
  return {
    props: {
      posts: response
    },
    revalidate: 60
  };
};

export default Index;
