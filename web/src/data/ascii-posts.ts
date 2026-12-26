export interface AsciiPost {
  slug: string;
  file: string;
  title: string;
  eyebrow: string;
  subtitle: string;
  date: string;
  tags: string[];
}

export const ASCII_POSTS: AsciiPost[] = [
  {
    slug: 'the-kiss',
    file: 'the-kiss.html',
    title: 'El beso',
    eyebrow: 'arte ascii // publicación pública',
    subtitle: 'gustav klimt, 1908',
    date: '2026-12-25',
    tags: ['arte', 'ascii', 'pintura'],
  },
  {
    slug: 'resistance',
    file: 'resistance.html',
    title: 'i',
    eyebrow: '',
    subtitle: '',
    date: '2026-12-25',
    tags: [],
  },
];
