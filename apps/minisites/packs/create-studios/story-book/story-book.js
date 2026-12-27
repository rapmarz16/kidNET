import { button, canvasOf, h, loadImage, openDialog } from '../shared/dom.js';
import { canDownload, canPrint, creations, download, fileNameOf, startStudio } from '../shared/kidnet-studio.js';
import { BOOK_CSS, MAX_PAGES, blankBook, blankPage, bookHtml, bookMarkup, restoreBook } from './book-html.js';

/** With 25 pictures of this many characters, a full book still fits in one save. */
const MAX_PICTURE = 32_000;

/** `-1` is the cover. */
let index = -1;

// --- Page ------------------------------------------------------------------------------

const pictureBox = h('div', {});
const pickButton = button('🖼', 'Choose a drawing', () => pickDrawing());
const dropButton = button('✕', 'No picture', () => {
  setPicture(null);
});
const author = h('input', {
  maxlength: 60, placeholder: 'Your name',
  oninput: () => app.change({ ...app.state, author: author.value }, 'author'),
});
const authorLabel = h('label', {}, 'Written by', author);
const words = h('textarea', {
  maxlength: 1200, placeholder: 'Once upon a time…',
  oninput: () => app.change(withPage({ text: words.value }), `text-${index}`),
});
const wordsLabel = h('label', {}, 'Your story', words);
const coverHint = h('p', {}, 'This is the cover. Give your book a name at the top of the screen.');
const heading = h('h2', {});
const pageList = h('div', { class: 'book-pages', role: 'group', 'aria-label': 'Pages' });
const fontButton = button('Aa', 'Easy-read letters', () => commit({ ...app.state, easyFont: !app.state.easyFont }));
const addButton = button('➕', 'Add page', () => {
  index++;
  commit({ ...app.state, pages: app.state.pages.toSpliced(index, 0, blankPage()) });
  words.focus();
});
const earlierButton = button('⬅', 'Move earlier', () => movePage(-1));
const laterButton = button('➡', 'Move later', () => movePage(1));
const deleteButton = button('🗑', 'Delete page', () => {
  const pages = app.state.pages.filter((_, i) => i !== index);
  commit({ ...app.state, pages: pages.length > 0 ? pages : [blankPage()] });
});
const editor = h('div', { class: 'book-editor' },
  pageList,
  h('div', { class: 'leaf' },
    h('div', { class: 'picture' }, pictureBox, h('div', { class: 'row' }, pickButton, dropButton)),
    h('div', { class: 'words' }, heading, coverHint, authorLabel, wordsLabel),
  ),
  h('div', { class: 'row' }, addButton, earlierButton, laterButton, deleteButton, fontButton),
);
const printCopy = h('div', { class: 'print-copy' });
document.querySelector('main').append(editor);
document.body.append(printCopy);
document.head.append(h('style', {}, BOOK_CSS));

// --- Editing -----------------------------------------------------------------------------

const withPage = (fields) => ({
  ...app.state,
  pages: app.state.pages.map((page, i) => (i === index ? { ...page, ...fields } : page)),
});

function commit(state) {
  app.change(state);
  show(state);
}

function movePage(by) {
  const pages = [...app.state.pages];
  const [page] = pages.splice(index, 1);
  index += by;
  pages.splice(index, 0, page);
  commit({ ...app.state, pages });
}

function setPicture(picture) {
  commit(index === -1 ? { ...app.state, cover: picture } : withPage({ picture }));
}

function show(state) {
  index = Math.min(index, state.pages.length - 1);
  const isCover = index === -1;
  const picture = isCover ? state.cover : state.pages[index].picture;
  pictureBox.replaceChildren(
    picture ? h('img', { src: picture, alt: 'Your picture' }) : h('div', { class: 'no-picture', 'aria-hidden': 'true' }, '🖼'),
  );
  pictureBox.style.width = '100%';
  dropButton.disabled = !picture;
  heading.textContent = isCover ? 'Cover' : `Page ${index + 1}`;
  coverHint.hidden = authorLabel.hidden = !isCover;
  wordsLabel.hidden = isCover;
  author.value = state.author;
  words.value = isCover ? '' : state.pages[index].text;
  editor.classList.toggle('dyslexic', state.easyFont);
  fontButton.setAttribute('aria-pressed', String(state.easyFont));
  addButton.disabled = state.pages.length >= MAX_PAGES;
  earlierButton.disabled = index <= 0;
  laterButton.disabled = isCover || index === state.pages.length - 1;
  deleteButton.disabled = isCover;
  pageList.replaceChildren(...[-1, ...state.pages.keys()].map((page) =>
    h('button', {
      type: 'button', 'aria-pressed': String(page === index),
      onclick: () => {
        index = page;
        show(app.state);
      },
    }, page === -1 ? 'Cover' : String(page + 1))));
}

// --- Drawings from Paint & Pixel Studio ------------------------------------------------------

async function pickDrawing() {
  const list = h('ul', { class: 'gallery' });
  const target = index;
  const dialog = openDialog('Choose a drawing', list);
  try {
    const drawings = (await creations.list()).filter(
      ({ studioKind, thumbnailUrl }) => (studioKind === 'paint' || studioKind === 'pixel') && thumbnailUrl,
    );
    list.append(...drawings.map((drawing) => {
      const url = `${drawing.thumbnailUrl}?v=${Date.parse(drawing.updatedAt)}`;
      return h('li', {}, h('button', {
        type: 'button', class: 'card',
        onclick: async () => {
          try {
            const picture = shrink(await loadImage(url));
            if (index === target) setPicture(picture);
          } catch {
            app.toast('That drawing could not be opened');
          }
          dialog.close();
        },
      }, h('img', { src: url, alt: '' }), h('strong', {}, drawing.title)));
    }));
    if (drawings.length === 0) list.append(h('li', {}, 'Make a picture in Paint & Pixel Studio first, and it will show up here.'));
  } catch {
    list.append(h('li', {}, 'Your drawings could not be loaded'));
  }
}

/** A small copy, so the book keeps its pictures even if a drawing is deleted later. */
function shrink(image) {
  let smallest = null;
  for (const [scale, quality] of [[1, 0.85], [1, 0.7], [0.75, 0.7], [0.6, 0.6], [0.4, 0.5]]) {
    const canvas = canvasOf(Math.round(image.naturalWidth * scale), Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Flat colors, such as pixel art, are smaller and sharper as PNG.
    for (const url of [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg', quality)]) {
      if (url.length <= MAX_PICTURE) return url;
      if (smallest === null || url.length < smallest.length) smallest = url;
    }
  }
  return smallest;
}

// --- Studio ------------------------------------------------------------------------------------

async function coverPicture({ author: name, cover, pages }, title) {
  const canvas = canvasOf(480, 360);
  const context = canvas.getContext('2d');
  context.fillStyle = '#7a2453';
  context.fillRect(0, 0, 480, 360);
  context.fillStyle = '#fffdf6';
  context.fillRect(24, 12, 444, 336);
  const picture = cover ?? pages.find((page) => page.picture)?.picture;
  if (picture) {
    const image = await loadImage(picture);
    const scale = Math.min(400 / image.naturalWidth, 210 / image.naturalHeight);
    const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale];
    context.drawImage(image, 246 - width / 2, 125 - height / 2, width, height);
  }
  context.fillStyle = '#1d2b36';
  context.textAlign = 'center';
  context.font = '700 34px Georgia, serif';
  context.fillText(title, 246, picture ? 278 : 170, 410);
  context.font = '22px Georgia, serif';
  if (name.trim()) context.fillText(`by ${name.trim()}`, 246, picture ? 318 : 215, 410);
  return canvas.toDataURL('image/png');
}

async function exportBook(state, _kind, title) {
  const [mayPrint, mayDownload] = await Promise.all([canPrint(), canDownload()]);
  const preview = h('div', { class: 'book-preview' });
  preview.innerHTML = bookMarkup(title, state);
  printCopy.innerHTML = preview.innerHTML;
  const save = () => {
    const url = URL.createObjectURL(new Blob([bookHtml(title, state)], { type: 'text/html' }));
    download(url, fileNameOf(title, 'html'));
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  openDialog(
    'Your book is ready',
    preview,
    h('div', { class: 'row' },
      mayPrint && button('🖨', 'Print', () => print(), { class: 'primary' }),
      mayDownload && button('⬇', 'Download book', save),
    ),
    !mayPrint && h('p', {}, 'To print it or save it as a file, use Print in your browser’s menu, or Ctrl + P. Only the book will be printed.'),
  );
}

const app = startStudio({
  slug: 'studio-story-book',
  name: 'Story Book Studio',
  kinds: { story: 'My story' },
  blank: blankBook,
  restore(_kind, data) {
    index = -1;
    return restoreBook(data);
  },
  show,
  isEmpty: ({ author: name, cover, pages }) => !name && !cover && pages.every(({ text, picture }) => !text && !picture),
  picture: (state, _kind, title) => coverPicture(state, title),
  exportWork: exportBook,
});
