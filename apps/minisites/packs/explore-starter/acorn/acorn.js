import { api, byId, drawing, el, lookUp, openDialog, startExplore } from '../shared/kidnet-explore.js';

const ACORN =
  '<path d="M18 40q2 34 32 50 30-16 32-50z" fill="#c9833f" stroke="#5a3410" stroke-width="3" stroke-linejoin="round"/><path d="M10 42q0-27 40-27t40 27q-40 13-80 0z" fill="#7a4a22" stroke="#5a3410" stroke-width="3"/><path d="M24 34l10 8M40 24l14 18M58 20l14 19M34 24l-8 14M52 20L40 42M72 26L60 43" stroke="#a8703c" stroke-width="2.5"/><path d="M50 15q0-9 9-12" fill="none" stroke="#5a3410" stroke-width="6" stroke-linecap="round"/><circle cx="40" cy="54" r="3" fill="#3c2a1a"/><circle cx="60" cy="54" r="3" fill="#3c2a1a"/><path d="M42 63q8 7 16 0" fill="none" stroke="#3c2a1a" stroke-width="3" stroke-linecap="round"/>';

/** A woodland scene for the front page. The day decides the season and the sky. */
function frontPagePicture(issueNumber) {
  const [sky, far, near, leaf] = [
    ['#cfe8f3', '#9ccfa4', '#5c9c6b', '#3f8553'],
    ['#fbe3b5', '#e3b778', '#b97f4a', '#c4500f'],
    ['#d9d4ee', '#a9b8d8', '#6f86b5', '#4a5f94'],
    ['#fbd3c4', '#d99a86', '#8c6a7a', '#6d4960'],
  ][issueNumber % 4];
  const sunX = 60 + (issueNumber % 7) * 76;
  const tree = (x, height) =>
    `<path d="M${x} 170v-${height}" stroke="#5a3410" stroke-width="9" stroke-linecap="round"/><ellipse cx="${x}" cy="${158 - height}" rx="34" ry="42" fill="${leaf}"/>`;
  return drawing(
    `<rect width="600" height="200" fill="${sky}"/><circle cx="${sunX}" cy="46" r="24" fill="#ffd56b"/>` +
      `<path d="M0 150q110-70 230-22t370-26v98H0z" fill="${far}"/>${tree(70, 62)}${tree(520, 74)}${tree(452, 46)}` +
      `<path d="M0 172q150-32 300-10t300-6v44H0z" fill="${near}"/>` +
      '<g transform="translate(258 104)"><path d="M58 62q34 2 30-30-2-24-24-24-14 2-10 14 12-2 12 10 0 14-14 14z" fill="#a85a24"/><path d="M16 66q-6-30 16-36 26 2 28 36z" fill="#c9783a"/><circle cx="24" cy="24" r="15" fill="#c9783a"/><path d="M26 12l4-12 7 13z" fill="#a85a24"/><circle cx="19" cy="22" r="2.5" fill="#2a1a0e"/><path d="M22 44l-14 4" stroke="#a85a24" stroke-width="6" stroke-linecap="round"/><path d="M-4 44h20l-3 13H-1z" fill="#fffaf0" stroke="#5a3410" stroke-width="1.5"/></g>',
    '0 0 600 200',
  );
}

// --- Words ---------------------------------------------------------------------------

/** Links in the paper only ever lead to other pages on this KidNet. */
const LOCAL_LINK = /^\/(?:apps\/[a-z0-9-]+\/|kiwix\/search\?pattern=[\w%.~-]+)$/;

/** `**bold**`, `*italic*` and local `[links](/apps/…)`. Everything else is plain text. */
function inline(text) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)\s]+\))/).map((part) => {
    if (part.startsWith('**') && part.length > 4) return el('strong', {}, part.slice(2, -2));
    if (part.startsWith('*') && part.length > 2) return el('em', {}, part.slice(1, -1));
    const [, label, path] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part) ?? [];
    if (!label) return part;
    if (!LOCAL_LINK.test(path)) return label;
    const [, term] = /\?pattern=(.+)$/.exec(path) ?? [];
    return term ? lookUp(decodeURIComponent(term), label) : el('a', { href: path }, label);
  });
}

const paragraphs = (text) => text.split(/\n{2,}/).map((paragraph) => el('p', {}, ...inline(paragraph)));

// --- Sections ------------------------------------------------------------------------

function trivia({ title, bodyMd, answerMd }) {
  const lines = bodyMd.split('\n');
  const question = lines.filter((line) => !line.startsWith('- ')).join('\n');
  const [right, ...because] = (answerMd ?? '').split('\n');
  const feedback = el('div', { role: 'status', class: 'prose' });
  const choices = lines
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2))
    .map((choice) =>
      el(
        'button',
        {
          type: 'button',
          class: 'quiz-choice',
          onclick: ({ currentTarget }) => {
            currentTarget.disabled = true;
            if (choice !== right) {
              currentTarget.classList.add('is-wrong');
              feedback.replaceChildren(el('p', {}, 'Good guess, but no. Try another!'));
              return;
            }
            currentTarget.classList.add('is-right');
            for (const other of choices) other.disabled = true;
            feedback.replaceChildren(el('p', {}, el('strong', {}, 'That’s it! '), ...inline(because.join('\n'))));
          },
        },
        choice,
      ),
    );
  return el(
    'section',
    { class: 'side' },
    el('p', {}, 'Today’s quiz'),
    el('h2', {}, title),
    ...paragraphs(question),
    el('div', { class: 'choices' }, ...choices),
    feedback,
  );
}

function riddle({ title, bodyMd, answerMd }) {
  const [answer, ...more] = (answerMd ?? '').split('\n\n');
  const extra = el('div', { class: 'prose', hidden: true }, ...paragraphs(more.join('\n\n')).filter((p) => p.textContent));
  const back = el('span', { class: 'flip-face flip-back', 'aria-hidden': 'true' }, answer);
  const card = el(
    'button',
    {
      type: 'button',
      class: 'flip',
      'aria-expanded': 'false',
      onclick: () => {
        const isOpen = card.getAttribute('aria-expanded') !== 'true';
        card.setAttribute('aria-expanded', String(isOpen));
        front.setAttribute('aria-hidden', String(isOpen));
        back.setAttribute('aria-hidden', String(!isOpen));
        extra.hidden = !isOpen;
      },
    },
  );
  const front = el('span', { class: 'flip-face flip-front' }, el('span', {}, bodyMd), el('strong', {}, 'Flip for the answer'));
  card.append(el('span', { class: 'flip-inner' }, front, back));
  return el('section', { class: 'side' }, el('p', {}, 'Riddle of the day'), el('h2', {}, title), card, extra);
}

const niceDate = (date) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function showPending(count) {
  const note = byId('pending');
  note.hidden = count === 0;
  note.textContent =
    count === 1
      ? 'Your story is with the editor. Ask a grown-up to read it!'
      : `${count} of your stories are with the editor. Ask a grown-up to read them!`;
}

function kidStories(articles) {
  return el(
    'section',
    { class: 'kids' },
    el('h2', {}, 'Written by our family'),
    articles.length === 0
      ? el('p', {}, 'No stories yet. Yours could be the first!')
      : el(
          'div',
          { class: 'kids-list' },
          // Plain text on purpose: children's words are never read as links or formatting.
          ...articles.map(({ title, bodyMd, authorLabel, issueDate }) =>
            el(
              'article',
              {},
              el('h3', {}, title),
              el('p', { class: 'byline' }, `By ${authorLabel}, ${niceDate(issueDate)}`),
              el('p', { class: 'words' }, bodyMd),
            ),
          ),
        ),
  );
}

async function printPaper() {
  const root = byId('edition');
  let edition;
  try {
    edition = await api('/api/gazette');
  } catch (error) {
    byId('dateline').textContent = 'The printing press is having a rest.';
    root.replaceChildren(
      el('p', { class: 'pending' }, error.message),
      el('p', {}, el('button', { type: 'button', class: 'kn-button', onclick: printPaper }, 'Try again')),
    );
    return;
  }
  const { featured, funFact } = edition;
  byId('dateline').textContent = `${niceDate(edition.date)}. Issue ${edition.issueNumber.toLocaleString('en')}. Free, and made at home.`;
  showPending(edition.pendingCount);
  root.replaceChildren(
    el(
      'div',
      { class: 'front' },
      el(
        'article',
        { class: 'story' },
        el('h2', {}, featured?.title ?? 'A quiet day in the woods'),
        el('div', { class: 'story-art' }, frontPagePicture(edition.issueNumber)),
        el('div', { class: 'prose' }, ...paragraphs(featured?.bodyMd ?? 'Nothing happened today, and it was lovely.')),
      ),
      el(
        'div',
        {},
        funFact &&
          el(
            'section',
            { class: 'side' },
            el('p', {}, 'Did you know?'),
            el('h2', {}, funFact.title),
            el('div', { class: 'prose' }, ...paragraphs(funFact.bodyMd)),
          ),
        edition.trivia && trivia(edition.trivia),
        edition.riddle && riddle(edition.riddle),
      ),
    ),
    kidStories(edition.kidArticles),
  );
}

// --- Writing -------------------------------------------------------------------------

/** Kept while the page is open, so closing the dialog by accident loses nothing. */
const draft = { title: '', body: '' };

function write() {
  const title = el('input', { type: 'text', maxlength: '80', autocomplete: 'off', oninput: () => { draft.title = title.value; } });
  const body = el('textarea', { maxlength: '2000', oninput: () => { draft.body = body.value; } });
  title.value = draft.title;
  body.value = draft.body;
  const error = el('p', { class: 'form-error', role: 'alert' });
  const submit = el(
    'button',
    {
      type: 'button',
      class: 'kn-button',
      onclick: async () => {
        error.textContent = '';
        if (title.value.trim().length < 3) {
          error.textContent = 'Give your story a title of at least 3 letters.';
          title.focus();
          return;
        }
        if (body.value.trim().length < 10) {
          error.textContent = 'Write a little more. One whole sentence is enough.';
          body.focus();
          return;
        }
        submit.disabled = true;
        try {
          await api('/api/gazette/submissions', { method: 'POST', body: { title: title.value, body: body.value } });
          draft.title = draft.body = '';
          close();
          openDialog(
            'Sent to the editor!',
            el('p', {}, 'A grown-up will read your story. When they say yes, it is printed here for the whole family.'),
          );
          void printPaper();
        } catch (failure) {
          error.textContent = failure.message;
        } finally {
          submit.disabled = false;
        }
      },
    },
    'Send to the editor',
  );
  const close = openDialog(
    'Write for The Daily Acorn',
    el('p', {}, 'News, a joke, a story, a review of lunch: anything goes. Your name will be printed with it.'),
    el('label', { class: 'field' }, 'Title', title),
    el('label', { class: 'field' }, 'Your story', body),
    error,
    el('div', { class: 'form-actions' }, submit),
  );
  title.focus();
}

byId('mast-art').append(drawing(ACORN, '0 0 100 100'));
byId('write').addEventListener('click', write);
void startExplore({ slug: 'daily-acorn', title: 'The Daily Acorn' });
void printPaper();
