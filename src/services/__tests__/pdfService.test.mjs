import assert from 'node:assert/strict';
import module from 'node:module';
import { before, beforeEach, describe, it } from 'node:test';

let capturedPrintHtml = null;
let printCallCount = 0;

// Mock native Expo / React Native modules before importing pdfService
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === 'expo-print' ||
      specifier === 'expo-sharing' ||
      specifier === 'expo-file-system/legacy' ||
      specifier === 'react-native'
    ) {
      return { url: `mock:${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'mock:expo-print') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export async function printToFileAsync({ html }) {
            globalThis.__pdfTestOnPrint(html);
            return { uri: 'file:///tmp/mock-statement.pdf' };
          }
        `,
      };
    }
    if (url === 'mock:expo-sharing') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export async function isAvailableAsync() { return false; }
          export async function shareAsync() {}
        `,
      };
    }
    if (url === 'mock:expo-file-system/legacy') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export const documentDirectory = 'file:///tmp/';
          export const EncodingType = { UTF8: 'utf8', Base64: 'base64' };
          export async function writeAsStringAsync() {}
          export async function readAsStringAsync() { return ''; }
          export const StorageAccessFramework = {};
        `,
      };
    }
    if (url === 'mock:react-native') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export const Platform = { OS: 'ios' };
          export const Alert = { alert() {} };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

globalThis.__pdfTestOnPrint = (html) => {
  capturedPrintHtml = html;
  printCallCount += 1;
};

let escapeHtml;
let buildStatementHtml;
let pdfService;

before(async () => {
  const mod = await import('../pdfService.ts');
  escapeHtml = mod.escapeHtml;
  buildStatementHtml = mod.buildStatementHtml;
  pdfService = mod.pdfService;
});

beforeEach(() => {
  capturedPrintHtml = null;
  printCallCount = 0;
});

function makeUser(overrides = {}) {
  return {
    id: 'user-1',
    name: 'Alice',
    email: 'alice@example.com',
    phone: '1234567890',
    role: 'user',
    teamId: 'team-1',
    walletBalance: 5000,
    monthlyWallets: { '2026-12': 5000 },
    currency: 'PKR',
    createdAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

function makeExpense(overrides = {}) {
  return {
    id: 'exp-1',
    userId: 'user-1',
    userName: 'Alice',
    itemName: 'Groceries',
    quantity: '2',
    price: 500,
    category: 'lunch',
    date: new Date('2026-12-15T12:30:00Z'),
    teamId: 'team-1',
    isEdited: false,
    createdAt: new Date('2026-12-15T12:30:00Z'),
    ...overrides,
  };
}

describe('escapeHtml', () => {
  it('escapes all HTML special characters', () => {
    assert.equal(
      escapeHtml(`& < > " '`),
      '&amp; &lt; &gt; &quot; &#39;'
    );
  });

  it('returns empty string for null and undefined and stringifies non-strings', () => {
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
    assert.equal(escapeHtml(42), '42');
    assert.equal(escapeHtml(false), 'false');
  });

  it('escapes apostrophes and ampersands cleanly without double-escaping', () => {
    assert.equal(escapeHtml(`O'Brien & Co.`), 'O&#39;Brien &amp; Co.');
  });
});

describe('buildStatementHtml', () => {
  it('escapes HTML injection markers across all user, expense, team, and currency fields', () => {
    const inertMarker = '<b data-audit-marker="html-inj">MARKER</b>';
    const escapedMarker = '&lt;b data-audit-marker=&quot;html-inj&quot;&gt;MARKER&lt;/b&gt;';
    const escapedUpperMarker = '&lt;B DATA-AUDIT-MARKER=&quot;HTML-INJ&quot;&gt;MARKER&lt;/B&gt;';

    const html = buildStatementHtml({
      users: [makeUser({ name: inertMarker })],
      expenses: [
        makeExpense({
          itemName: inertMarker,
          quantity: `1 ${inertMarker}`,
          userName: inertMarker,
          category: inertMarker,
        }),
      ],
      dateRange: `Dec 2026 ${inertMarker}`,
      teamName: `Team ${inertMarker}`,
      currency: inertMarker,
      monthKey: '2026-12',
    });

    assert.equal(html.includes(inertMarker), false, 'raw HTML marker must not appear in HTML');
    assert.equal(html.includes(inertMarker.toUpperCase()), false, 'uppercased raw HTML marker must not appear in HTML');
    assert.equal(html.includes(escapedMarker), true, 'escaped HTML marker must appear in HTML');
    assert.equal(html.includes(escapedUpperMarker), true, 'uppercased category must be escaped with lowercase entities');
  });

  it('escapes individual reportTitle once without double-escaping ampersands or apostrophes', () => {
    const html = buildStatementHtml({
      users: [makeUser({ id: 'u-1', name: `O'Brien & Sons` })],
      expenses: [makeExpense({ userId: 'u-1', userName: `O'Brien & Sons`, itemName: `Chef's Salad & Soup` })],
      dateRange: 'Dec 2026',
      teamName: `House & Kitchen`,
      targetUserId: 'u-1',
      monthKey: '2026-12',
    });

    assert.equal(html.includes('O&#39;Brien &amp; Sons&#39;s Statement'), true);
    assert.equal(html.includes('Chef&#39;s Salad &amp; Soup'), true);
    assert.equal(html.includes('House &amp; Kitchen'), true);
    assert.equal(html.includes('&amp;amp;'), false, 'must not double-escape ampersands');
    assert.equal(html.includes('&amp;#39;'), false, 'must not double-escape apostrophes');
  });

  it('handles malformed null and undefined Firestore fields without throwing', () => {
    const html = buildStatementHtml({
      users: [makeUser({ name: undefined })],
      expenses: [
        makeExpense({
          itemName: null,
          quantity: undefined,
          category: null,
          userName: undefined,
        }),
      ],
      dateRange: undefined,
      teamName: null,
      targetUserId: 'user-1',
      monthKey: '2026-12',
    });

    assert.equal(typeof html, 'string');
    assert.equal(html.includes('undefined'), false);
    assert.equal(html.includes('null'), false);
  });
});

describe('pdfService.generatePdf', () => {
  it('escapes inert HTML marker before passing HTML to Print.printToFileAsync', async () => {
    const inertMarker = '<b data-audit-marker="html-inj">MARKER</b>';
    const escapedMarker = '&lt;b data-audit-marker=&quot;html-inj&quot;&gt;MARKER&lt;/b&gt;';

    const uri = await pdfService.generatePdf({
      users: [makeUser({ id: 'user-1', name: inertMarker })],
      expenses: [
        makeExpense({
          userId: 'user-1',
          itemName: inertMarker,
          userName: inertMarker,
          quantity: `2 ${inertMarker}`,
          category: inertMarker,
        }),
      ],
      dateRange: inertMarker,
      teamName: inertMarker,
      currency: inertMarker,
      targetUserId: 'user-1',
      skipShare: true,
      monthKey: '2026-12',
    });

    assert.equal(uri, 'file:///tmp/mock-statement.pdf');
    assert.equal(printCallCount, 1);
    assert.ok(capturedPrintHtml, 'Print.printToFileAsync should receive html');
    assert.equal(capturedPrintHtml.includes(inertMarker), false);
    assert.equal(capturedPrintHtml.includes(escapedMarker), true);
  });
});
