import { describe, expect, it } from 'vitest';
import { checkAddress, findLinkIssues, webAddress } from '../analyze';

const root = document.createElement('div');
root.innerHTML = '<h2 id="über-uns">x</h2><a name="old"></a>';
const check = (href: string | null) => {
  const issue = checkAddress(href, root);
  return issue ? [issue.kind, issue.suggestion].filter(Boolean).join(' ') : 'fine';
};

describe('checkAddress', () => {
  it.each([
    'https://example.com', 'http://example.com/a?b=c#d', '//cdn.example.com/x', 'https://sub.example.co.uk:8080/', 'https://пример.рф', 'https://93.184.216.34/',
    '10.html', 'https://10.example.com', '/pricing', 'page.html', '../up', '?q=1', '#über-uns', '#%C3%BCber-uns', '#old', '#top',
    'mailto:a@example.com', 'mailto:a@example.com,b@example.org?subject=Hi', 'mailto:?subject=Hi', 'tel:+49 30 1234', 'tel:112', 'sms:+15551234', 'slack://channel', 'ftp://example.com/x',
    '{{unsubscribe_url}}', 'https://example.com/{{id}}', '*|ARCHIVE|*',
  ])('%s is fine', (href) => expect(check(href)).toBe('fine'));

  it.each([
    [null, 'empty'], ['', 'empty'], [' # ', 'empty'], ['#missing', 'anchor'],
    ['javascript:alert(1)', 'unsafe'], ['java\nscript:alert(1)', 'unsafe'], ['data:text/html,x', 'unsafe'],
    ['file:///Users/me/a.pdf', 'local'], ['C:\\docs\\a.docx', 'local'], ['http://localhost:3000/', 'local'], ['localhost:3000', 'local'], ['https://192.168.1.4/', 'local'], ['http://[::1]/', 'local'], ['http://intranet.local/', 'local'],
    ['https://example', 'address'], ['https://', 'address'], ['https://exa mple.com', 'address'], ['https://example..com', 'address'],
    ['www.example.com/a', 'address https://www.example.com/a'], ['example.com', 'address https://example.com'], ['ada@example.com', 'address mailto:ada@example.com'],
    ['htp://example.com', 'address http://example.com'], ['https//example.com', 'address https://example.com'], ['https:/example.com', 'address https://example.com'], ['https;//example.com', 'address https://example.com'],
    ['ttps://example.com', 'address https://example.com'], ['http://https://example.com/a', 'address https://example.com/a'], ['http://https//example.com', 'address https://example.com'],
    ['mailto:ada', 'contact'], ['mailto:', 'contact'], ['mailto:a@example.com, bob', 'contact'], ['tel:call-me', 'contact'], ['tel:', 'contact'],
  ])('%s: %s', (href, expected) => expect(check(href)).toBe(expected));
});

describe('webAddress', () => {
  it('is what a server can visit, without the part after #', () => {
    expect(webAddress('https://example.com/a#b')).toBe('https://example.com/a');
    expect(webAddress('//example.com')).toBe('https://example.com/');
    expect(webAddress('/a')).toBeNull();
    expect(webAddress('/a', 'https://example.com/docs/')).toBe('https://example.com/a');
    for (const href of ['#a', 'mailto:a@b.co', '{{url}}', 'javascript:1']) expect(webAddress(href, 'https://example.com')).toBeNull();
  });
});

describe('findLinkIssues', () => {
  it('leaves out anchors, deleted text on show and parts that write themselves', () => {
    const content = document.createElement('div');
    content.setAttribute('contenteditable', 'false');
    content.innerHTML = `
      <a id="spot"></a><a href="#x">a</a>
      <span data-track-change="delete" contenteditable="false"><a href="#x">b</a></span>
      <span data-track-change="insert" contenteditable="false"><a href="#x">c</a></span>
      <div class="rte-toc" contenteditable="false"><a href="#x">d</a></div>
      <figure contenteditable="false"><figcaption contenteditable="true"><a href="#x">e</a></figcaption></figure>`;
    expect(findLinkIssues(content).map(({ link }) => link.textContent)).toEqual(['a', 'c', 'e']);
  });
});
