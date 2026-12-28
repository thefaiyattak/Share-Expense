import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const writtenFiles = new Map();
const sharedFiles = [];

globalThis.__csvTestMocks = { writtenFiles, sharedFiles };

const MOCK_MODULES = {
  'expo-print': `
    export const printToFileAsync = async () => ({ uri: 'file:///tmp/mock.pdf' });
  `,
  'expo-sharing': `
    export const isAvailableAsync = async () => true;
    export const shareAsync = async (uri, options) => {
      globalThis.__csvTestMocks.sharedFiles.push({ uri, options });
    };
  `,
  'expo-file-system/legacy': `
    export const documentDirectory = 'file:///mock-docs/';
    export const EncodingType = { UTF8: 'utf8', Base64: 'base64' };
    export const writeAsStringAsync = async (uri, content) => {
      globalThis.__csvTestMocks.writtenFiles.set(uri, content);
    };
    export const readAsStringAsync = async (uri) =>
      globalThis.__csvTestMocks.writtenFiles.get(uri) ?? '';
    export const StorageAccessFramework = {
      requestDirectoryPermissionsAsync: async () => ({ granted: false }),
      createFileAsync: async () => '',
    };
  `,
  'react-native': `
    export const Platform = { OS: 'ios' };
    export const Alert = { alert: () => {} };
  `,
  './feedbackService': `
    export const feedbackService = {
      showError() {},
      showStatus() {},
      showDialog() {},
    };
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (Object.hasOwn(MOCK_MODULES, specifier)) {
      return {
        url: `mock:///${specifier}`,
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('mock:///')) {
      const specifier = url.slice('mock:///'.length);
      return {
        format: 'module',
        source: MOCK_MODULES[specifier],
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const { sanitizeCsvCell, pdfService } = await import('../pdfService.ts');

describe('sanitizeCsvCell', () => {
  it('neutralizes leading formula prefixes (=, +, -, @, tab, CR)', () => {
    assert.equal(sanitizeCsvCell('=1+1'), `"'=1+1"`);
    assert.equal(sanitizeCsvCell('+2+2'), `"'+2+2"`);
    assert.equal(sanitizeCsvCell('-3-3'), `"'-3-3"`);
    assert.equal(sanitizeCsvCell('-SUM(1,1)'), `"'-SUM(1,1)"`);
    assert.equal(sanitizeCsvCell('@SUM(1,1)'), `"'@SUM(1,1)"`);
    assert.equal(sanitizeCsvCell('\t=1+1'), `"'\t=1+1"`);
    assert.equal(sanitizeCsvCell('\r=1+1'), `"'\r=1+1"`);
    assert.equal(sanitizeCsvCell('\tplain'), `"'\tplain"`);
    assert.equal(sanitizeCsvCell('\rplain'), `"'\rplain"`);
    assert.equal(sanitizeCsvCell('   =1+1'), `"'   =1+1"`);
    assert.equal(sanitizeCsvCell(' \t+2+2'), `"' \t+2+2"`);
  });

  it('preserves normal text without trimming and handles empty/nullish values', () => {
    assert.equal(sanitizeCsvCell('Milk'), '"Milk"');
    assert.equal(sanitizeCsvCell('  Coffee  '), '"  Coffee  "');
    assert.equal(sanitizeCsvCell(''), '""');
    assert.equal(sanitizeCsvCell(null), '""');
    assert.equal(sanitizeCsvCell(undefined), '""');
  });

  it('preserves legitimate negative numbers while neutralizing negative formulas', () => {
    assert.equal(sanitizeCsvCell('-50'), '"-50"');
    assert.equal(sanitizeCsvCell('-12.50'), '"-12.50"');
    assert.equal(sanitizeCsvCell('0'), '"0"');
    assert.equal(sanitizeCsvCell('100'), '"100"');
    assert.equal(sanitizeCsvCell(' -50'), `"' -50"`);
    assert.equal(sanitizeCsvCell('-3-3'), `"'-3-3"`);
    assert.equal(sanitizeCsvCell('-1+1'), `"'-1+1"`);
  });

  it('escapes internal double quotes and wraps strings with commas', () => {
    assert.equal(sanitizeCsvCell('Tea "Special", 2 cups'), '"Tea ""Special"", 2 cups"');
    assert.equal(
      sanitizeCsvCell('=HYPERLINK("http://example.com","Click")'),
      `"'=HYPERLINK(""http://example.com"",""Click"")"`
    );
  });

  it('neutralizes formula prefixes after embedded newlines in multiline cells', () => {
    assert.equal(sanitizeCsvCell('Lunch\n=1+1'), `"Lunch\n'=1+1"`);
    assert.equal(sanitizeCsvCell('Lunch\r\n+2+2'), `"Lunch\r\n'+2+2"`);
    assert.equal(sanitizeCsvCell('Lunch\r-3-3'), `"Lunch\r'-3-3"`);
    assert.equal(sanitizeCsvCell('=1+1\n@SUM(1,1)'), `"'=1+1\n'@SUM(1,1)"`);
    assert.equal(sanitizeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
  });
});

describe('pdfService.generateCsv', () => {
  beforeEach(() => {
    writtenFiles.clear();
    sharedFiles.length = 0;
  });

  it('neutralizes formula payloads across itemName, quantity, category, and userName', async () => {
    const uri = await pdfService.generateCsv({
      expenses: [
        {
          id: 'exp-1',
          userId: 'user-1',
          itemName: '=1+1',
          quantity: '+2+2',
          price: 100,
          category: '-3-3',
          userName: '@SUM(1,1)',
          date: new Date('2026-08-01T10:00:00Z'),
          teamId: 'team-1',
          isEdited: false,
          createdAt: new Date('2026-08-01T10:00:00Z'),
        },
        {
          id: 'exp-2',
          userId: 'user-1',
          itemName: '\t=1+1',
          quantity: '\r=1+1',
          price: 50,
          category: 'lunch',
          userName: '  +cmd',
          date: new Date('2026-08-01T12:00:00Z'),
          teamId: 'team-1',
          isEdited: false,
          createdAt: new Date('2026-08-01T12:00:00Z'),
        },
      ],
      skipShare: true,
    });

    assert.match(uri, /^file:\/\/\/mock-docs\/ShareExpense_Collective_\d+\.csv$/);
    assert.equal(sharedFiles.length, 0);

    const csv = writtenFiles.get(uri);
    assert.ok(csv, 'Expected CSV content to be written');

    const lines = csv.split('\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[0], '"Date","Item","Qty/Desc","Price","Category","By"');

    // First row: '=1+1', '+2+2', price 100 * parseFloat('+2+2') = 200, '-3-3', '@SUM(1,1)'
    assert.ok(lines[1].includes(`"'=1+1"`), `Expected neutralized itemName in ${lines[1]}`);
    assert.ok(lines[1].includes(`"'+2+2"`), `Expected neutralized quantity in ${lines[1]}`);
    assert.ok(lines[1].includes(`"200"`), `Expected computed price 200 in ${lines[1]}`);
    assert.ok(lines[1].includes(`"'-3-3"`), `Expected neutralized category in ${lines[1]}`);
    assert.ok(lines[1].includes(`"'@SUM(1,1)"`), `Expected neutralized userName in ${lines[1]}`);

    // Second row: leading tab, CR, and whitespace + formula
    assert.ok(lines[2].includes(`"'\t=1+1"`), `Expected neutralized tab payload in ${lines[2]}`);
    assert.ok(lines[2].includes(`"'\r=1+1"`), `Expected neutralized CR payload in ${lines[2]}`);
    assert.ok(lines[2].includes(`"'  +cmd"`), `Expected neutralized spaced formula in ${lines[2]}`);
  });

  it('preserves normal text, negative numeric prices, quotes, and commas', async () => {
    const uri = await pdfService.generateCsv({
      expenses: [
        {
          id: 'exp-3',
          userId: 'user-2',
          itemName: 'Coffee, "Large"',
          quantity: '1',
          price: -25,
          category: 'breakfast',
          userName: 'Alice',
          date: new Date('2026-08-02T08:30:00Z'),
          teamId: 'team-1',
          isEdited: false,
          createdAt: new Date('2026-08-02T08:30:00Z'),
        },
      ],
      targetUserId: 'user-2',
      skipShare: false,
    });

    assert.match(uri, /^file:\/\/\/mock-docs\/ShareExpense_Individual_user-2_\d+\.csv$/);
    assert.equal(sharedFiles.length, 1);
    assert.equal(sharedFiles[0].uri, uri);

    const csv = writtenFiles.get(uri);
    const lines = csv.split('\n');
    assert.equal(lines.length, 2);
    assert.ok(lines[1].includes('"Coffee, ""Large"""'));
    assert.ok(lines[1].includes('"-25"'));
    assert.ok(lines[1].includes('"breakfast"'));
    assert.ok(lines[1].includes('"Alice"'));
  });
});
