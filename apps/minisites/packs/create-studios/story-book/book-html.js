/** Pictures are only ever data URLs that the studio made, so nothing else may become a link. */
const PICTURE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;
export const isPicture = (value) => typeof value === 'string' && PICTURE.test(value);

export const MAX_PAGES = 24;
export const blankPage = () => ({ text: '', picture: null });
export const blankBook = () => ({ author: '', easyFont: false, cover: null, pages: [blankPage()] });

const text = (value, length) => (typeof value === 'string' ? value.slice(0, length) : '');
const picture = (value) => (isPicture(value) ? value : null);

export function restoreBook(data) {
  if (!Array.isArray(data?.pages) || data.pages.length === 0) throw new Error('Not a story book');
  return {
    author: text(data.author, 60),
    easyFont: data.easyFont === true,
    cover: picture(data.cover),
    pages: data.pages.slice(0, MAX_PAGES).map((page) => ({ text: text(page?.text, 1200), picture: picture(page?.picture) })),
  };
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

export const BOOK_CSS = `
.book { max-width: 44rem; margin: 0 auto; padding: 1rem; color: #1d2b36; background: #fff; font: 1.35rem/1.6 Georgia, 'Times New Roman', serif; }
.book.easy { font-family: OpenDyslexic, 'Atkinson Hyperlegible', 'Comic Sans MS', 'Comic Neue', Verdana, sans-serif; letter-spacing: 0.05em; word-spacing: 0.16em; line-height: 1.85; }
.book section { padding: 1.5rem 0; text-align: center; break-after: page; break-inside: avoid; }
.book section:last-child { break-after: auto; }
.book h1 { margin: 0 0 0.5rem; font-size: 2.4rem; line-height: 1.2; }
.book img { display: block; max-width: 100%; max-height: 55vh; margin: 0 auto 1rem; }
.book .text { text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
.book footer { margin-top: 1rem; font-size: 0.9rem; color: #4d606e; }`;

const pictureHtml = (value, alt) => (isPicture(value) ? `<img src="${value}" alt="${escapeHtml(alt)}">` : '');

/** The book as markup. Everything a child typed is escaped here, and nowhere else. */
export function bookMarkup(title, { author, easyFont, cover, pages }) {
  const by = author.trim() ? `<p>by ${escapeHtml(author.trim())}</p>` : '';
  const leaves = pages.map(
    (page, i) => `<section>${pictureHtml(page.picture, `Picture for page ${i + 1}`)}<p class="text">${escapeHtml(page.text)}</p><footer>${i + 1}</footer></section>`,
  );
  return `<article class="book${easyFont ? ' easy' : ''}"><section><h1>${escapeHtml(title)}</h1>${by}${pictureHtml(cover, 'Cover picture')}</section>${leaves.join('')}</article>`;
}

/** One file that opens anywhere, with no scripts and nothing to download. */
export function bookHtml(title, book) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${escapeHtml(title)}</title>
<style>${BOOK_CSS}</style>
</head>
<body>${bookMarkup(title, book)}</body>
</html>
`;
}
