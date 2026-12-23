/**
 * The conditions people write: `user.role == "admin" && !(order.total < 100 || user.tags contains "beta")`.
 * Read by a parser, never run as code.
 */
type Value = string | number | boolean | null | Value[];
type Test = (context: Record<string, unknown>) => boolean;
interface Token {
  kind: 'word' | 'value' | 'symbol';
  text: string;
  value?: Value;
}

const TOKEN = /\s*(?:("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(===|!==|==|!=|>=|<=|~=|&&|\|\||[><!()[\],])|([^\s"'!=<>~&|()[\],]+))/y;

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (source.slice(at).trim()) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(source);
    if (!match) throw new Error(`"${source.slice(at).trim().slice(0, 20)}" was not expected here.`);
    at = TOKEN.lastIndex;
    if (match[1]) tokens.push({ kind: 'value', text: match[1], value: match[1].slice(1, -1).replace(/\\(.)/g, '$1') });
    else if (match[2]) tokens.push({ kind: 'symbol', text: match[2] });
    else tokens.push({ kind: 'word', text: match[3] });
  }
  return tokens;
}

export function getPathValue(source: unknown, path: string): unknown {
  return path
    .split('.')
    .filter(Boolean)
    .reduce<unknown>((current, key) => {
      if (current === null || typeof current !== 'object') return undefined;
      return Object.prototype.hasOwnProperty.call(current, key) ? (current as Record<string, unknown>)[key] : undefined;
    }, source);
}

const wordValue = (word: string): Value => {
  if (word === 'true' || word === 'false') return word === 'true';
  if (word === 'null' || word === 'undefined') return null;
  return Number.isFinite(Number(word)) ? Number(word) : word;
};

function compare(operator: string, left: unknown, right: Value): boolean {
  switch (operator) {
    // Loose on purpose: a form or an API often gives "5" for 5.
    case '==':
    case '===':
      return left == right;
    case '!=':
    case '!==':
      return left != right;
    case '>':
      return Number(left) > Number(right);
    case '<':
      return Number(left) < Number(right);
    case '>=':
      return Number(left) >= Number(right);
    case '<=':
      return Number(left) <= Number(right);
    case 'in':
      return (Array.isArray(right) ? right : String(right).split(',').map((item) => item.trim())).some((item) => item == left);
    default: {
      const wanted = String(right).toLowerCase();
      if (Array.isArray(left)) return left.some((item) => String(item).toLowerCase() === wanted);
      return typeof left === 'string' && left.toLowerCase().includes(wanted);
    }
  }
}

function parse(source: string): Test {
  const tokens = tokenize(source);
  let at = 0;
  const isSymbol = (text: string) => tokens[at]?.kind === 'symbol' && tokens[at].text === text;
  const take = (text: string) => {
    if (!isSymbol(text)) throw new Error(tokens[at] ? `Expected ${text} before "${tokens[at].text}".` : `${text} is missing at the end.`);
    at += 1;
  };

  const value = (): Value => {
    const token = tokens[at];
    if (isSymbol('[')) {
      at += 1;
      const items: Value[] = [];
      while (!isSymbol(']')) {
        items.push(value());
        if (!isSymbol(']')) take(',');
      }
      at += 1;
      return items;
    }
    if (!token || token.kind === 'symbol') throw new Error('There is nothing to compare with.');
    at += 1;
    return token.kind === 'value' ? token.value! : wordValue(token.text);
  };

  const comparison = (): Test => {
    const token = tokens[at];
    if (!token) throw new Error('The condition is not finished.');
    if (token.kind !== 'word') throw new Error(`Expected a name before ${token.text}`);
    at += 1;
    const path = token.text;
    if (path === 'true' || path === 'false') return () => path === 'true';
    const next = tokens[at];
    const isWordOperator = next?.kind === 'word' && (next.text === 'in' || next.text === 'contains');
    if (!isWordOperator && !(next?.kind === 'symbol' && /^([=!]==?|[<>]=?|~=)$/.test(next.text))) {
      return (context) => Boolean(getPathValue(context, path));
    }
    at += 1;
    let right = value();
    // `user.role in admin, editor`
    if (next.text === 'in' && isSymbol(',')) {
      const items: Value[] = [right];
      while (isSymbol(',')) {
        at += 1;
        items.push(value());
      }
      right = items;
    }
    return (context) => compare(next.text, getPathValue(context, path), right);
  };

  const unary = (): Test => {
    if (isSymbol('!')) {
      at += 1;
      const inner = unary();
      return (context) => !inner(context);
    }
    if (isSymbol('(')) {
      at += 1;
      const inner = either();
      take(')');
      return inner;
    }
    return comparison();
  };

  const both = (): Test => {
    let left = unary();
    while (isSymbol('&&')) {
      at += 1;
      const first = left;
      const second = unary();
      left = (context) => first(context) && second(context);
    }
    return left;
  };

  function either(): Test {
    let left = both();
    while (isSymbol('||')) {
      at += 1;
      const first = left;
      const second = both();
      left = (context) => first(context) || second(context);
    }
    return left;
  }

  const test = either();
  if (tokens[at]) throw new Error(`"${tokens[at].text}" was not expected here.`);
  return test;
}

/** Why a condition cannot be read, or null when it can. An empty one is always met. */
export function conditionError(condition: string): string | null {
  if (!condition.trim()) return null;
  try {
    parse(condition);
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

/** A condition that cannot be read is not met: content meant for some is not shown to all. */
export function evaluateCondition(condition: string, context: Record<string, unknown>): boolean {
  if (!condition.trim()) return true;
  try {
    return parse(condition)(context);
  } catch {
    return false;
  }
}
