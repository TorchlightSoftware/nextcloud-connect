// A title's slug: lower-case ASCII words joined by hyphens, accents folded.
// Names a board's export directory, and identifies a canvas by its card title.
export const slugOf = (title) =>
  title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // the accents NFKD splits off
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
