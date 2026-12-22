// Notion covers come from Unsplash at full size (often 5000-6000px, several MB),
// and the site serves images unoptimised. Ask Unsplash for a sized WebP/AVIF
// instead. Other URLs are returned unchanged.
export const sizedImageUrl = (url, width = 1600) => {
  if (typeof url !== 'string' || !/^https:\/\/images\.unsplash\.com\//.test(url)) return url;
  try {
    const sized = new URL(url);
    sized.searchParams.delete('fm');
    sized.searchParams.set('auto', 'format');
    sized.searchParams.set('fit', 'crop');
    sized.searchParams.set('w', String(width));
    sized.searchParams.set('q', '70');
    return sized.toString();
  } catch {
    return url;
  }
};
