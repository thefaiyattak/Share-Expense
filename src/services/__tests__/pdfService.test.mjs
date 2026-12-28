import assert from 'node:assert/strict';
import module from 'node:module';
import { before, beforeEach, describe, it, test } from 'node:test';

let capturedPrintHtml = null;
let printCallCount = 0;

// Mock native Expo / React Native modules before importing pdfService
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === 'expo-print' ||
      specifier === 'expo-sharing' ||
      specifier === 'expo-file-system/legacy' ||
      specifier === 'react-native' ||
      specifier === './feedbackService'
    ) {
      return { url: `mock:${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'mock:./feedbackService') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export const feedbackService = {
            showError() {},
            showStatus() {},
            showDialog() {},
          };
        `,
      };
    }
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

const sampleUsers = [
  {
    id: 'u1',
    name: 'Alice Smith',
    email: 'alice@example.com',
    phone: '123',
    role: 'admin',
    teamId: 't1',
    walletBalance: 5000,
    monthlyWallets: { '2026-12': 5000 },
    currency: 'PKR',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  },
  {
    id: 'u2',
    name: 'Bob Jones',
    email: 'bob@example.com',
    phone: '456',
    role: 'user',
    teamId: 't1',
    walletBalance: 1000,
    monthlyWallets: { '2026-12': 1000 },
    currency: 'PKR',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  },
];

const sampleExpenses = [
  {
    id: 'e1',
    userId: 'u1',
    userName: 'Alice Smith',
    itemName: 'Groceries',
    quantity: '2',
    price: 1500,
    category: 'lunch',
    date: new Date('2026-12-15T12:30:00Z'),
    teamId: 't1',
    isEdited: false,
    createdAt: new Date('2026-12-15T12:30:00Z'),
  },
  {
    id: 'e2',
    userId: 'u2',
    userName: 'Bob Jones',
    itemName: 'Electricity Bill',
    quantity: '1',
    price: 2500,
    category: 'utility',
    date: new Date('2026-12-16T18:00:00Z'),
    teamId: 't1',
    isEdited: false,
    createdAt: new Date('2026-12-16T18:00:00Z'),
  },
];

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

describe('PDF semantic HTML & WCAG 2.2 AA structure', () => {
  test('sets html lang="en" and descriptive document title for collective statement', () => {
    const html = buildStatementHtml({
      users: sampleUsers,
      expenses: sampleExpenses,
      dateRange: 'December 2026',
      teamName: 'House 42',
      currency: 'PKR',
      monthKey: '2026-12',
    });

    assert.match(html, /<html\s+lang="en">/);
    assert.match(html, /<title>House 42 - Collective Statement<\/title>/);
  });

  test('sets individual report title when targetUserId is provided', () => {
    const html = buildStatementHtml({
      users: sampleUsers,
      expenses: sampleExpenses,
      dateRange: 'December 2026',
      teamName: 'House 42',
      currency: 'PKR',
      targetUserId: 'u1',
      monthKey: '2026-12',
    });

    assert.match(html, /<title>House 42 - Alice Smith&#39;s Statement<\/title>/);
    assert.match(html, /<p class="subtitle">Alice Smith&#39;s Statement<\/p>/);
  });

  test('uses semantic HTML5 landmarks and sequential heading hierarchy without h3', () => {
    const html = buildStatementHtml({
      users: sampleUsers,
      expenses: sampleExpenses,
      dateRange: 'December 2026',
      teamName: 'House 42',
      currency: 'PKR',
      monthKey: '2026-12',
    });

    assert.match(html, /<header class="header">[\s\S]*<\/header>/);
    assert.match(html, /<main>[\s\S]*<\/main>/);
    assert.match(html, /<footer class="footer">[\s\S]*<\/footer>/);

    assert.match(html, /<h1 class="title">House 42<\/h1>/);
    assert.match(html, /<p class="subtitle">Collective Statement<\/p>/);
    assert.match(html, /<h2>Members Summary<\/h2>/);
    assert.match(html, /<h2>Settlement Summary \(Option 1: Wallet Pool Refund\)<\/h2>/);
    assert.match(html, /<h2>Detailed Expenses<\/h2>/);
    assert.doesNotMatch(html, /<h3[\s>]/);

    // Verify heading order: h1 appears before all h2 headings
    const h1Index = html.indexOf('<h1');
    const firstH2Index = html.indexOf('<h2>');
    assert.ok(h1Index > 0 && firstH2Index > h1Index);
  });

  test('adds caption, scope="col", and scope="row" semantics to all tables', () => {
    const html = buildStatementHtml({
      users: sampleUsers,
      expenses: sampleExpenses,
      dateRange: 'December 2026',
      teamName: 'House 42',
      currency: 'PKR',
      monthKey: '2026-12',
    });

    const captions = html.match(/<caption>[^<]+<\/caption>/g) || [];
    assert.equal(captions.length, 3, 'All 3 tables must include a descriptive <caption>');

    // Every <th> inside <thead> must have scope="col"
    const theadBlocks = html.match(/<thead>[\s\S]*?<\/thead>/g) || [];
    assert.equal(theadBlocks.length, 3);
    for (const thead of theadBlocks) {
      const thTags = thead.match(/<th\b[^>]*>/g) || [];
      assert.ok(thTags.length > 0);
      for (const tag of thTags) {
        assert.match(tag, /scope="col"/, `Expected scope="col" on ${tag}`);
      }
    }

    // Member name cells in Members Summary and Settlement Summary use <th scope="row">
    assert.match(html, /<th scope="row">Alice Smith<\/th>/);
    assert.match(html, /<th scope="row">Bob Jones<\/th>/);
    assert.match(html, /<th scope="row"><strong>Alice Smith<\/strong><\/th>/);
    assert.match(html, /<th scope="row"><strong>Bob Jones<\/strong><\/th>/);

    // Row headers have explicit styling so they do not inherit the dark green th fill
    assert.match(html, /th\[scope="row"\]\s*\{[^}]*background-color:\s*transparent/);
  });

  test('uses WCAG AA contrast palette and removes failing contrast colors', () => {
    const html = buildStatementHtml({
      users: sampleUsers,
      expenses: sampleExpenses,
      dateRange: 'December 2026',
      teamName: 'House 42',
      currency: 'PKR',
      monthKey: '2026-12',
    });

    // Table header background is #2E7D32 with #FFFFFF text (5.13:1)
    assert.match(html, /th\s*\{[^}]*background-color:\s*#2E7D32[^}]*color:\s*#FFFFFF/);
    // .period and .footer use #595959 (7.00:1 on white)
    assert.match(html, /\.period\s*\{[^}]*color:\s*#595959/);
    assert.match(html, /\.footer\s*\{[^}]*color:\s*#595959/);
    // Negative balances use #C62828 (5.62:1 on white, 5.34:1 on #F9F9F9)
    assert.match(html, /color:\s*#C62828/);

    // Failing colors are no longer used
    assert.doesNotMatch(html, /#9E9E9E/i);
    assert.doesNotMatch(html, /#BDBDBD/i);
    assert.doesNotMatch(html, /#E53935/i);
    assert.doesNotMatch(html, /th\s*\{[^}]*#4CAF50/i);
  });

  test('escapes HTML special characters in teamName, member names, items, and payers', () => {
    assert.equal(escapeHtml(`A & B <script>"x"</script> 'y'`), 'A &amp; B &lt;script&gt;&quot;x&quot;&lt;/script&gt; &#39;y&#39;');

    const html = buildStatementHtml({
      users: [
        {
          ...sampleUsers[0],
          name: 'O\'Connor & <Team>',
        },
      ],
      expenses: [
        {
          ...sampleExpenses[0],
          itemName: 'Bread & "Jam" <1kg>',
          userName: 'O\'Connor & <Team>',
        },
      ],
      dateRange: 'Q1 & Q2 <2026>',
      teamName: 'R&D <Alpha> "HQ"',
      currency: 'PKR',
      monthKey: '2026-12',
    });

    assert.match(html, /<title>R&amp;D &lt;Alpha&gt; &quot;HQ&quot; - Collective Statement<\/title>/);
    assert.match(html, /<h1 class="title">R&amp;D &lt;Alpha&gt; &quot;HQ&quot;<\/h1>/);
    assert.match(html, /<th scope="row">O&#39;Connor &amp; &lt;Team&gt;<\/th>/);
    assert.match(html, /<td>Bread &amp; &quot;Jam&quot; &lt;1kg&gt;<\/td>/);
    assert.match(html, /<td>O&#39;Connor &amp; &lt;Team&gt;<\/td>/);
    assert.doesNotMatch(html, /<Alpha>/);
    assert.doesNotMatch(html, /<Team>/);
    assert.doesNotMatch(html, /<1kg>/);
  });
});
