const assert = require('node:assert/strict');
const http = require('node:http');
const { join } = require('node:path');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const { AIReviewSession, createOllamaProvider, createOpenAIProvider, createServerProvider, readParagraphs, streamingFetch } = require(join(__dirname, '../dist/cjs/core.js'));

/** A model that gives these answers, one for each request, a few letters at a time. */
function model(...answers) {
  const asked = [];
  return {
    asked,
    id: 'test',
    async *stream(request) {
      asked.push(request);
      const answer = answers[asked.length - 1];
      if (answer instanceof Error) throw answer;
      for (let at = 0; at < answer.length; at += 7) yield answer.slice(at, at + 7);
    },
  };
}
async function review(html, answer, options = {}) {
  const session = new AIReviewSession({ html, provider: typeof answer === 'string' ? model(answer) : answer, instruction: 'x', ...options });
  await session.start();
  return session;
}
async function accepted(html, answer) {
  const session = await review(html, answer);
  session.acceptAll();
  return session.toHTML();
}
const texts = (html) => readParagraphs(html).map(({ text }) => text);

test('paragraphs are read in order, without code, removed text or empty lines', () => {
  assert.deepEqual(texts('<h1>A  <b>title</b>\n</h1><p><br></p><ul><li>one<ul><li><p>two</p></li></ul></li></ul><pre>let x</pre><table><tr><td>cell</td><td>42</td></tr></table>loose &amp; end'), ['A title', 'one', 'two', 'cell', 'loose & end']);
  assert.deepEqual(texts('<p>a <span data-track-change="delete">old</span><span data-track-change="insert">new</span></p>'), ['a new']);
  assert.deepEqual(readParagraphs('<div dir="rtl"><h2>שלום</h2></div>'), [{ index: 0, text: 'שלום', tag: 'h2', rtl: true }]);
  for (const nothing of ['', null, undefined, '<p', '<p></p>']) assert.deepEqual(texts(nothing), []);
});

test('only the changed words of the source change', async () => {
  const html = '<!-- kept --><P Class=intro data-x="1 > 0">The <b>quikc</b>  brown&nbsp;fox &amp; dog.</P>\n<img src=a.png><p>Fine.</p>';
  assert.equal(await accepted(html, 'The quick brown fox & dog.\n\nFine.'), html.replace('quikc', 'quick'));
  assert.equal(await accepted(html, 'The quikc brown fox & dog.\n\nFine.'), html);
});

test('new text is written as text', async () => {
  assert.equal(await accepted('<p>Say hello.</p>', 'Say <img src=x onerror=alert(1)> & hello.'), '<p>Say &lt;img src=x onerror=alert(1)&gt; &amp; hello.</p>');
  assert.equal(await accepted('<p>One two</p>', 'One\n\ntwo'), '<p>One<br><br>two</p>');
});

test('formatting, links and lists left empty go, and new text does not join a link', async () => {
  assert.equal(await accepted('<p>a <b><i>very</i></b> good day</p>', 'a good day'), '<p>a good day</p>');
  assert.equal(await accepted('<p>See <a href="/d">the docs</a></p>', 'See the docs today'), '<p>See <a href="/d">the docs</a> today</p>');
  assert.equal(await accepted('<p>Dogs bark and run.</p><ul><li>Cats sleep all day.</li></ul><p>Birds sing at dawn.</p>', 'Dogs bark and run.\n\nBirds sing at dawn.'), '<p>Dogs bark and run.</p><p>Birds sing at dawn.</p>');
  assert.equal(await accepted('<p>x <b>one<img src="a.png"></b> y</p>', 'x y'), '<p>x <b><img src="a.png"></b>y</p>');
});

test('mentions and formulas are kept whole', async () => {
  const html = '<p>Hi <span contenteditable="false" data-mention-id="7">@Ana Lee</span>, how is you?</p>';
  const session = await review(html, 'Hi @Anna Lee, how are you?');
  assert.equal(session.getSnapshot().skipped, 1);
  session.acceptAll();
  assert.equal(session.toHTML(), html.replace('is', 'are'));
});

test('each change is decided on its own, and a decision can be taken back', async () => {
  const session = await review('<p>i has two cat here</p>', 'I have two cats here');
  const [first, second] = session.getSnapshot().changes;
  assert.deepEqual([first.deleted, first.inserted, second.deleted, second.inserted], ['i has', 'I have', 'cat', 'cats']);
  const before = session.getSnapshot();
  assert.equal(session.getSnapshot(), before);
  session.accept(second.id);
  session.reject(first.id);
  assert.notEqual(session.getSnapshot(), before);
  assert.equal(session.toHTML(), '<p>i has two cats here</p>');
  session.reset(second.id);
  assert.equal(session.toHTML(), '<p>i has two cat here</p>');
});

test('a paragraph that is written anew is one change', async () => {
  const session = await review('<p>The meeting went badly because nobody had read the notes before it.</p>', 'Since attendees arrived unprepared, our discussion was unproductive today.');
  assert.equal(session.getSnapshot().changes.length, 1);
});

test('an answer with another number of paragraphs still lands on the right ones', async () => {
  const html = '<p>Apples grow on trees.</p><p>Boats sail on the sea.</p><p>Cars drive on roads.</p>';
  assert.equal(await accepted(html, 'Apples grow on tall trees.\n\nBoats sail on the sea.\n\nThe sea is blue.\n\nCars drive on roads.'), '<p>Apples grow on tall trees.</p><p>Boats sail on the sea.<br><br>The sea is blue.</p><p>Cars drive on roads.</p>');
  assert.equal(await accepted(html, 'Apples grow on trees.\n\nCars drive on roads.'), '<p>Apples grow on trees.</p><p>Cars drive on roads.</p>');
});

test('an answer that broke off is an error, and nothing is taken for deleted', async () => {
  const html = '<p>Apples grow on trees.</p><p>Boats sail on the wide blue sea.</p><p>Cars drive on roads.</p>';
  for (const [text, answer, result] of [[html, 'Apples grow on tall trees.\n\nBoats sail', html.replace('on trees', 'on tall trees')], ['<p>We all went home by train at night.</p>', 'We went ho', '<p>We all went home by train at night.</p>']]) {
    const session = await review(text, answer);
    session.acceptAll();
    assert.deepEqual([session.getSnapshot().error?.message, session.toHTML()], ['The answer broke off.', result]);
  }
  // Without its full stop an answer is whole all the same.
  assert.equal(await accepted('<p>We was home.</p>', 'We were home'), '<p>We were home</p>');
});

test('a connection that breaks keeps the paragraphs that were finished', async () => {
  const html = '<p>First one is hear.</p><p>Second one is hear.</p><p>Third one is hear.</p>';
  const breaking = { id: 'test', async *stream() { yield 'First one is here.\n\nSecond one is here.\n\nThird one.'; throw new Error('The connection was lost before the answer was complete.'); } };
  for (const formatting of [false, true]) {
    const session = await review(html, breaking, { formatting });
    const { error, paragraphs } = session.getSnapshot();
    assert.deepEqual([error.code, paragraphs.map(({ state }) => state)], ['offline', ['ready', 'ready', 'kept']]);
    session.acceptAll();
    assert.equal(session.toHTML(), html.replace('hear', 'here').replace('hear', 'here'));
  }
  // When the service says that it is done, a short answer is meant that way.
  const short = { id: 'test', async *stream(request) { yield 'We went home'; request.onComplete(); } };
  assert.equal(await accepted('<p>We all went home by train at night.</p>', short), '<p>We went home</p>');
  const limit = await review('<p>Hi you.</p>', model(new Error('The answer reached the length limit before it was complete.')));
  assert.equal(limit.getSnapshot().error.code, 'too-long');
});

test('a long document goes in several requests, and an error keeps what is finished', async () => {
  const html = '<p>First one is hear.</p><p>Second one is hear.</p><p>Third one is hear.</p>';
  const provider = model('First one is here.', Object.assign(new Error('slow down'), { status: 429 }), 'Second one is here.', 'Third one is here.');
  const session = await review(html, provider, { requestLength: 20 });
  const { status, error, changes, paragraphs } = session.getSnapshot();
  assert.deepEqual([status, error.code, changes.length, paragraphs.map(({ state }) => state)], ['ready', 'busy', 1, ['ready', 'kept', 'kept']]);
  session.accept(changes[0].id);
  await session.retry();
  assert.equal(session.getSnapshot().error, undefined);
  session.acceptAll();
  assert.equal(session.toHTML(), html.replace(/hear/g, 'here'));
  assert.equal(provider.asked.length, 4);
});

test('only the chosen paragraphs are sent', async () => {
  const provider = model('Two!');
  const session = await review('<p>One.</p><p>Two.</p>', provider, { paragraphs: [1] });
  assert.ok(!provider.asked[0].prompt.includes('One.'));
  session.acceptAll();
  assert.equal(session.toHTML(), '<p>One.</p><p>Two!</p>');
});

test('stopping ends the request at once and keeps the text', async () => {
  let signal;
  const provider = { id: 'slow', async *stream(request) { signal = request.signal; yield 'Go'; await new Promise(() => undefined); } };
  const session = new AIReviewSession({ html: '<p>Good day.</p>', provider, instruction: 'x' });
  const running = session.start();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(session.getSnapshot().status, 'writing');
  session.stop();
  await running;
  assert.deepEqual([signal.aborted, session.getSnapshot().status, session.getSnapshot().error, session.toHTML()], [true, 'ready', undefined, '<p>Good day.</p>']);
});

test('a model that goes quiet, or says nothing, is an error', async () => {
  const quiet = { id: 'quiet', async *stream() { await new Promise(() => undefined); } };
  assert.equal((await review('<p>Hi you.</p>', quiet, { timeout: 0.03 })).getSnapshot().error.code, 'timeout');
  assert.equal((await review('<p>Hi you.</p>', '```\n```')).getSnapshot().error.code, 'empty');
  assert.equal((await review('<p>Hi you.</p>', model(Object.assign(new Error('no'), { status: 401 })))).getSnapshot().error.code, 'denied');
});

test('random documents: the text is as decided and the rest of the source is untouched', async () => {
  let seed = Number(process.env.SEED ?? 7);
  const random = (count) => (seed = (seed * 48271) % 2147483647) % count;
  const WORDS = ['alpha', 'beta', 'gamma', 'é&amp;è', '&lt;tag&gt;', 'naïve', '😀', "it's", 'x', 'delta,', 'end.'];
  const word = () => WORDS[random(WORDS.length)];
  const inline = (depth) => Array.from({ length: 1 + random(4) }, () => {
    const kind = random(depth ? 7 : 3);
    const tag = ['b', 'i', 'a', 'span'][random(4)];
    return kind < 3 ? `${word()} ` : kind === 3 ? '<br>' : kind === 4 ? '<img src="p.png">' : `<${tag} title="a > b">${inline(depth - 1)}</${tag}>${random(2) ? ' ' : ''}`;
  }).join('');
  const block = (depth) => {
    const kind = random(depth ? 6 : 2);
    if (kind < 2) return `<p>${inline(2)}</p>`;
    if (kind === 2) return `<ul><li>${inline(1)}</li><li>${inline(1)}${block(depth - 1)}</li></ul>`;
    if (kind === 3) return `<blockquote>${block(depth - 1)}</blockquote>\n`;
    if (kind === 4) return `<table><tbody><tr><td>${inline(1)}</td><td>${block(depth - 1)}</td></tr></tbody></table>`;
    return `<h2 class=t>${inline(1)}</h2>`;
  };
  const parser = new (new JSDOM('').window.DOMParser)();
  const bodyOf = (html) => parser.parseFromString(html, 'text/html').body;
  const textOf = (html) => bodyOf(html).textContent.replace(/\s+/g, '');
  for (let round = 0; round < 400; round += 1) {
    const html = Array.from({ length: 1 + random(3) }, () => block(2)).join('');
    const before = texts(html);
    if (!before.length) continue;
    // The words of the DOM, in order, are the ones that were read.
    const letters = (text) => text.replace(/[^\p{L}]/gu, '');
    assert.equal(letters(before.join('')), letters(textOf(html)), html);
    const after = before.map((text) => text.split(' ').flatMap((part) => (random(5) === 0 ? [] : random(5) === 0 ? ['NEW <1>', part] : [part])).join(' ') || 'gone');
    const session = await review(html, after.join('\n\n'), {});
    for (const change of session.getSnapshot().changes) if (random(3)) session.accept(change.id);
    const { paragraphs, changes } = session.getSnapshot();
    const chosen = new Map(changes.map((change) => [change.id, change.decision === 'accepted']));
    const expected = paragraphs.map(({ parts }) => parts.map((part) => (part.type === 'same' || chosen.get(part.change) === (part.type === 'inserted') ? part.text : '')).join('')).join('');
    const result = session.toHTML();
    assert.equal(letters(textOf(result)), letters(expected), `${html}\n${result}`);
    // Pictures stay, and the tags still match.
    assert.equal(result.split('<img').length, html.split('<img').length, `${html}\n${result}`);
    const dom = bodyOf(result);
    assert.equal(dom.innerHTML.length, bodyOf(dom.innerHTML).innerHTML.length);
    for (const tag of ['b', 'i', 'a', 'span', 'p', 'li', 'td', 'ul']) assert.equal((result.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length, (result.match(new RegExp(`</${tag}>`, 'g')) ?? []).length, `${tag}\n${html}\n${result}`);
  }
});

test('answers arrive in pieces from every kind of service', async (t) => {
  const { window } = new JSDOM('', { url: 'http://localhost/' });
  globalThis.XMLHttpRequest = window.XMLHttpRequest;
  t.after(() => { delete globalThis.XMLHttpRequest; window.close(); });
  const seen = [];
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (part) => (body += part)).on('end', async () => {
      response.setHeader('access-control-allow-origin', '*');
      response.setHeader('access-control-allow-headers', '*, content-type, authorization');
      if (request.method === 'OPTIONS') return response.end();
      seen.push({ url: request.url, headers: request.headers, body: JSON.parse(body) });
      if (request.url === '/denied') return response.writeHead(403).end('{"error":{"message":"Sign in first."}}');
      const write = { '/server': (text) => text, '/api/chat': (text) => `${JSON.stringify({ message: { content: text } })}\n`, '/v1/chat/completions': (text) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n` }[request.url];
      for (const piece of ['Gut', 'en ', 'Täg', ' 😀.']) {
        const bytes = Buffer.from(write(piece));
        // Cut in the middle of a character.
        response.write(bytes.subarray(0, bytes.length - 3));
        await new Promise((resolve) => setTimeout(resolve, 5));
        response.write(bytes.subarray(bytes.length - 3));
      }
      response.end(request.url === '/api/chat' ? '{"done":true}\n' : request.url === '/server' ? '' : 'data: [DONE]\n\n');
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}`;
  const providers = [
    createServerProvider({ url: `${base}/server`, headers: { authorization: 'me' } }),
    createOllamaProvider({ baseUrl: base, model: 'm' }),
    createOpenAIProvider({ baseUrl: `${base}/v1`, model: 'm', apiKey: 'k' }),
    createServerProvider({ url: `${base}/server`, fetch }), // One that gives bytes.
  ];
  for (const provider of providers) assert.equal(await accepted('<p>Guten Tag 😀.</p>', provider), '<p>Guten Täg 😀.</p>');
  assert.equal(seen[0].headers.authorization, 'me');
  assert.equal(seen[2].headers.authorization, 'Bearer k');

  const denied = (await review('<p>Hi you.</p>', createServerProvider({ url: `${base}/denied` }))).getSnapshot().error;
  assert.deepEqual([denied.code, denied.message], ['denied', 'Sign in first.']);
  const offline = (await review('<p>Hi you.</p>', createServerProvider({ url: 'http://localhost:1/' }))).getSnapshot().error;
  assert.equal(offline.code, 'offline');
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(streamingFetch(`${base}/server`, { signal: controller.signal }), { name: 'AbortError' });
});
