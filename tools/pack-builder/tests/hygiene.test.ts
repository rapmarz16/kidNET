import { describe, expect, it } from 'vitest';
import { buildPack, scanText } from '../src/index.js';
import { rejection, source, tempDir } from './helpers.js';

const severities = (path: string, text: string) => scanText(path, text).map((issue) => issue.severity);

describe('external URL scan', () => {
  it.each([
    ['a.html', '<script src="https://cdn.example.com/x.js"></script>'],
    ['a.html', "<script src='//cdn.example.com/x.js'></script>"],
    ['a.html', '<SCRIPT SRC = https://cdn.example.com/x.js></SCRIPT>'],
    ['a.html', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto">'],
    ['a.html', '<a href="http://example.com">out</a>'],
    ['a.html', '<a href=" https&#58;//example.com">out</a>'],
    ['a.html', '<a href="ht\ntps://example.com">out</a>'],
    ['a.html', '<a href="\\\\example.com">out</a>'],
    ['a.html', '<img srcset="small.png 1x, https://example.com/big.png 2x">'],
    ['a.html', '<img data-src="https://example.com/lazy.png">'],
    ['a.html', '<meta http-equiv="refresh" content="0; url=https://example.com">'],
    ['a.html', '<div style="background:url(https://example.com/a.png)">'],
    ['a.html', '<div style="background:url(&quot;https://example.com/a.png&quot;)">'],
    ['a.html', '<object data="https://example.com/movie.swf"></object>'],
    ['a.html', '<embed src="https://example.com/movie.swf">'],
    ['a.html', '<iframe src="https://example.com/frame.html"></iframe>'],
    ['a.html', '<iframe srcdoc="<script src=\'https://example.com/x.js\'></script>"></iframe>'],
    ['a.html', '<iframe srcdoc="&lt;script src=&quot;https://example.com/x.js&quot;&gt;&lt;/script&gt;"></iframe>'],
    ['a.html', '<iframe srcdoc="&lt;script&gt;fetch(&quot;https://example.com/api&quot;)&lt;/script&gt;"></iframe>'],
    ['a.html', '<script src="http://www.w3.org/evil.js"></script>'],
    ['a.svg', '<svg><image xlink:href="https://example.com/a.png"/></svg>'],
    ['a.css', '@import "https://example.com/a.css";'],
    ['a.css', '@import url(//example.com/a.css);'],
    ['a.css', 'b { background: url( "https://example.com/a.png" ) }'],
    ['a.js', 'fetch("https://example.com/api")'],
    ['a.js', 'fetch(`https://example.com/${id}`)'],
    ['a.js', "xhr.open('POST', 'https://example.com')"],
    ['a.js', 'new WebSocket("wss://example.com")'],
    ['a.js', 'import x from "https://esm.sh/x";'],
    ['a.js', 'const x = await import("https://esm.sh/x")'],
    ['a.js', 'importScripts("//example.com/w.js")'],
    ['a.js', 's.src = "https:\\/\\/example.com/a.js"'],
    ['a.js', 'el.innerHTML = "<img src=\\"https://example.com/a.png\\">"'],
    ['a.js', 'window.location = "https://example.com"'],
  ])('rejects in %s: %s', (path, text) => {
    expect(severities(path, text)).toEqual(['error']);
  });

  it.each([
    ['a.svg', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"/>'],
    ['a.html', '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1.dtd">'],
    ['a.js', 'document.createElementNS("http://www.w3.org/2000/svg", "g")'],
    ['a.css', `a { background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E") }`],
    ['a.html', '<a href="/home">x</a><img src="a//b.png"><script src="./x.js"></script>'],
    ['a.js', 'x.src = // the picture\n  "a.png"; const half = 4 / 2; // done'],
  ])('allows in %s: %s', (path, text) => {
    expect(scanText(path, text)).toEqual([]);
  });

  it('only warns about URLs that nothing loads, and does not let arbitrary w3.org URLs spoof W3C_NAME', () => {
    expect(scanText('a.js', '\n/* see https://example.com/docs */')).toMatchObject([
      { severity: 'warning', code: 'external-url', line: 2 },
    ]);
    for (const spoof of [
      '/* http://www.w3.org/evil.js */',
      '/* https://www.w3.org/2000/svg */',
      '/* http://www.w3.org/2000/svg?track=1 */',
    ]) {
      expect(severities('a.js', spoof), spoof).toEqual(['warning']);
    }
  });

  it('blocks a build', async () => {
    const html = '<script src="https://cdn.example.com/x.js"></script>';
    const dir = source({}, { 'assets/index.html': html });
    expect(await rejection(buildPack(dir, tempDir()))).toEqual(['external-url']);
  });

  it('stays fast on large minified files', () => {
    const text = 'a.src=b;fetch(c);"https://x.test/";url(d);'.repeat(50_000);
    const start = performance.now();
    scanText('a.js', text);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
