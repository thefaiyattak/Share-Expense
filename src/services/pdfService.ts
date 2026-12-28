import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { AppUser, Expense } from '../models/types';
import { feedbackService } from './feedbackService';
const NEGATIVE_NUMBER_PATTERN = /^-\d+(?:\.\d+)?$/;
const LEADING_FORMULA_PATTERN = /^[\t\r\n ]*[=+\-@]|^[\t\r]/;
const EMBEDDED_NEWLINE_FORMULA_PATTERN = /([\r\n]+)([\t ]*[=+\-@])/g;

export function sanitizeCsvCell(value: string): string {
  const raw = value == null ? '' : String(value);

  // Neutralize formula triggers on subsequent lines of multiline cell values
  let sanitized = raw.replace(
    EMBEDDED_NEWLINE_FORMULA_PATTERN,
    (match, newlineSeq: string, trigger: string, offset: number) =>
      /\S/.test(raw.slice(0, offset)) ? `${newlineSeq}'${trigger}` : match
  );

  // Neutralize leading formula triggers (=, +, -, @, tab, CR), preserving plain negative numbers
  if (!NEGATIVE_NUMBER_PATTERN.test(sanitized) && LEADING_FORMULA_PATTERN.test(sanitized)) {
    sanitized = `'${sanitized}`;
  }

  return `"${sanitized.replace(/"/g, '""')}"`;
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char]);
}

export interface StatementHtmlParams {
  users: AppUser[];
  expenses: Expense[];
  dateRange: string;
  teamName: string;
  currency?: string;
  targetUserId?: string;
  monthKey?: string;
}

export interface PdfStatementParams extends StatementHtmlParams {
  skipShare?: boolean;
}

export function buildStatementHtml(params: StatementHtmlParams): string {
  const currency = params.currency || 'PKR';

  // Filter by targetUserId if provided (for individual member report)
  const filteredExpenses = params.targetUserId
    ? params.expenses.filter((e) => e.userId === params.targetUserId)
    : params.expenses;
  const filteredUsers = params.targetUserId
    ? params.users.filter((u) => u.id === params.targetUserId)
    : params.users;

  const total = filteredExpenses.reduce(
    (sum, e) => sum + ((Number(e.price) || 0) * (parseFloat(e.quantity) || 1)),
    0
  );

  const formatter = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });
  const formatAmt = (num: number) => `${escapeHtml(currency)} ${formatter.format(num)}`;

  const currentKey =
    params.monthKey ||
    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const getUserMonthWallet = (u: AppUser) => {
    if (u?.monthlyWallets && u.monthlyWallets[currentKey] !== undefined) {
      return u.monthlyWallets[currentKey];
    }
    if (currentKey === '2026-08' && (!u?.monthlyWallets || Object.keys(u.monthlyWallets).length === 0)) {
      return u.walletBalance || 0;
    }
    return 0;
  };

  // Build Members Table HTML
  let membersRows = '';
  filteredUsers.forEach((u) => {
    const spent = filteredExpenses
      .filter((e) => e.userId === u.id)
      .reduce((sum, e) => sum + ((Number(e.price) || 0) * (parseFloat(e.quantity) || 1)), 0);
    const userWallet = getUserMonthWallet(u);
    const balance = userWallet - spent;
    membersRows += `
        <tr>
          <th scope="row">${escapeHtml(u.name)}</th>
          <td>${formatAmt(spent)}</td>
          <td>${formatAmt(userWallet)}</td>
          <td style="color: ${balance < 0 ? '#C62828' : '#2E7D32'}">${formatAmt(balance)}</td>
        </tr>
      `;
  });

  // Build Expenses Table HTML
  let expenseRows = '';
  filteredExpenses.forEach((e) => {
    const expDate = new Date(e.date);
    const datePart = expDate.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timePart = expDate.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    const dateStr = `${datePart} ${timePart}`;
    const categoryText = e.category === null || e.category === undefined ? '' : String(e.category).toUpperCase();
    expenseRows += `
        <tr>
          <td>${escapeHtml(dateStr)}</td>
          <td>${escapeHtml(e.itemName)}</td>
          <td>${escapeHtml(e.quantity)}</td>
          <td>${formatAmt((Number(e.price) || 0) * (parseFloat(e.quantity) || 1))}</td>
          <td>${escapeHtml(categoryText)}</td>
          <td>${escapeHtml(e.userName)}</td>
        </tr>
      `;
  });

  const reportTitle =
    params.targetUserId && filteredUsers.length > 0
      ? `${filteredUsers[0].name ?? ''}'s Statement`
      : 'Collective Statement';

  return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="utf-8">
        <title>${escapeHtml(params.teamName)} - ${escapeHtml(reportTitle)}</title>
        <style>
          body {
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
            color: #2D2D2D;
            margin: 0;
            padding: 20px;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #4CAF50;
            padding-bottom: 10px;
            margin-bottom: 20px;
          }
          .title {
            font-size: 20px;
            font-weight: bold;
            color: #2E7D32;
            margin: 0;
          }
          .subtitle {
            font-size: 12px;
            color: #757575;
            margin: 0;
          }
          .period {
            font-size: 10px;
            color: #595959;
            margin: 4px 0 0 0;
          }
          .stats-container {
            display: flex;
            justify-content: space-around;
            background-color: #E8F5E9;
            border-radius: 8px;
            padding: 15px;
            margin-bottom: 25px;
          }
          .stat-box {
            text-align: center;
          }
          .stat-val {
            font-size: 16px;
            font-weight: bold;
            color: #2E7D32;
          }
          .stat-lbl {
            font-size: 10px;
            color: #616161;
            margin-top: 4px;
          }
          h2 {
            font-size: 14px;
            font-weight: bold;
            margin: 16px 0 10px 0;
            border-left: 3px solid #4CAF50;
            padding-left: 8px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 25px;
            font-size: 11px;
          }
          caption {
            caption-side: top;
            text-align: left;
            font-size: 11px;
            color: #595959;
            margin-bottom: 6px;
          }
          th {
            background-color: #2E7D32;
            color: #FFFFFF;
            text-align: left;
            padding: 8px;
            font-weight: bold;
          }
          th[scope="row"] {
            background-color: transparent;
            color: #2D2D2D;
            font-weight: normal;
            border: 1px solid #EEEEEE;
          }
          td {
            border: 1px solid #EEEEEE;
            padding: 8px;
          }
          tr:nth-child(even) {
            background-color: #F9F9F9;
          }
          .footer {
            display: flex;
            justify-content: space-between;
            font-size: 9px;
            color: #595959;
            margin-top: 40px;
            border-top: 1px solid #EEEEEE;
            padding-top: 10px;
          }
        </style>
      </head>
      <body>
        <header class="header">
          <div>
            <h1 class="title">${escapeHtml(params.teamName)}</h1>
            <p class="period">Period: ${escapeHtml(params.dateRange)} | Run: ${escapeHtml(new Date().toLocaleDateString())}</p>
          </div>
          <p class="subtitle">${escapeHtml(reportTitle)}</p>
        </header>

        <main>
          <div class="stats-container">
            <div class="stat-box">
              <div class="stat-val">${formatAmt(total)}</div>
              <div class="stat-lbl">Total Spending</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">${filteredUsers.length}</div>
              <div class="stat-lbl">Members</div>
            </div>
            <div class="stat-box">
              <div class="stat-val">${filteredExpenses.length}</div>
              <div class="stat-lbl">Items Logged</div>
            </div>
          </div>

          ${filteredUsers.length > 0 ? `
            <h2>Members Summary</h2>
            <table>
              <caption>Members summary showing total spent, wallet balance, and net balance per member</caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Total Spent</th>
                  <th scope="col">Wallet Balance</th>
                  <th scope="col">Net Balance</th>
                </tr>
              </thead>
              <tbody>
                ${membersRows}
              </tbody>
            </table>

            <h2>Settlement Summary (Option 1: Wallet Pool Refund)</h2>
            <table>
              <caption>Settlement summary showing deposits, spending, equal share, and net settlement per member</caption>
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Deposit + Spent</th>
                  <th scope="col">Share</th>
                  <th scope="col">Net Settlement</th>
                </tr>
              </thead>
              <tbody>
                ${filteredUsers.map((u) => {
                  const spent = filteredExpenses
                    .filter((e) => e.userId === u.id)
                    .reduce((sum, e) => sum + ((Number(e.price) || 0) * (parseFloat(e.quantity) || 1)), 0);
                  const userWallet = getUserMonthWallet(u);
                  const totalContributed = userWallet + spent;
                  const net = totalContributed - Math.round(total / (filteredUsers.length || 1));
                  const isPos = net >= 0;
                  return `
                    <tr>
                      <th scope="row"><strong>${escapeHtml(u.name)}</strong></th>
                      <td>${formatAmt(totalContributed)} (${formatAmt(userWallet)} + ${formatAmt(spent)})</td>
                      <td>${formatAmt(Math.round(total / (filteredUsers.length || 1)))}</td>
                      <td style="color: ${isPos ? '#2E7D32' : '#C62828'}; font-weight: bold;">
                        ${isPos ? 'Receives +' : 'Owes -'}${formatAmt(Math.abs(net))}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          ` : ''}

          ${filteredExpenses.length > 0 ? `
            <h2>Detailed Expenses</h2>
            <table>
              <caption>Detailed expenses showing date, item, quantity, price, category, and payer</caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Item</th>
                  <th scope="col">Qty/Desc</th>
                  <th scope="col">Price</th>
                  <th scope="col">Category</th>
                  <th scope="col">Paid By</th>
                </tr>
              </thead>
              <tbody>
                ${expenseRows}
              </tbody>
            </table>
          ` : ''}
        </main>

        <footer class="footer">
          <div>Developed by DigitalAppsStudio</div>
          <div>React Native Edition</div>
        </footer>
      </body>
      </html>
    `;
}

export const pdfService = {
  generatePdf: async (params: PdfStatementParams): Promise<string> => {
    const htmlContent = buildStatementHtml(params);

    const { uri } = await Print.printToFileAsync({ html: htmlContent });
    if (!params.skipShare && (await Sharing.isAvailableAsync())) {
      await Sharing.shareAsync(uri);
    }
    return uri;
  },

  generateCsv: async (params: {
    expenses: Expense[];
    currency?: string;
    targetUserId?: string;
    skipShare?: boolean;
    dateRange?: string;
    teamName?: string;
  }): Promise<string> => {
    const currency = params.currency || 'Rs.';
    const headers = ['Date', 'Item', 'Qty/Desc', 'Price', 'Category', 'By'];
    
    const filteredExpenses = params.targetUserId
      ? params.expenses.filter((e) => e.userId === params.targetUserId)
      : params.expenses;

    const rows = filteredExpenses.map((e) => {
      const expDate = e.date ? new Date(e.date) : new Date(0);
      const datePart = expDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const timePart = expDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      const dateStr = `${datePart} ${timePart}`;
      return [
        String(dateStr || ''),
        String(e.itemName || ''),
        String(e.quantity || ''),
        String((Number(e.price) || 0) * (parseFloat(e.quantity) || 1)),
        String(e.category || ''),
        String(e.userName || ''),
      ];
    });

    const csvContent = [
      headers.map(sanitizeCsvCell).join(','),
      ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
    ].join('\n');

    const reportLabel = params.targetUserId ? `Individual_${params.targetUserId}` : 'Collective';
    const filename = `${FileSystem.documentDirectory}ShareExpense_${reportLabel}_${Date.now()}.csv`;
    await FileSystem.writeAsStringAsync(filename, csvContent, { encoding: FileSystem.EncodingType.UTF8 });
    
    if (!params.skipShare && (await Sharing.isAvailableAsync())) {
      await Sharing.shareAsync(filename, { mimeType: 'text/csv', dialogTitle: 'Share CSV Statement' });
    }
    return filename;
  },

  shareFile: async (uri: string, mimeType: string, dialogTitle?: string): Promise<boolean> => {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType, dialogTitle: dialogTitle || 'Share Report' });
      return true;
    } else {
      feedbackService.showError('Error', 'Sharing is not available on this device.');
      return false;
    }
  },

  saveFileToDevice: async (localUri: string, fileName: string, mimeType: string): Promise<boolean> => {
    try {
      if (Platform.OS === 'android') {
        const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permissions.granted) {
          feedbackService.showError('Permission Denied', 'Storage directory permission is required to save reports.');
          return false;
        }

        let fileContent: string;
        let encoding: any;

        if (mimeType === 'application/pdf') {
          fileContent = await FileSystem.readAsStringAsync(localUri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          encoding = FileSystem.EncodingType.Base64;
        } else {
          fileContent = await FileSystem.readAsStringAsync(localUri, {
            encoding: FileSystem.EncodingType.UTF8,
          });
          encoding = FileSystem.EncodingType.UTF8;
        }

        const cleanFileName = fileName.replace(/\.(pdf|csv)$/i, '');
        const createdUri = await FileSystem.StorageAccessFramework.createFileAsync(
          permissions.directoryUri,
          cleanFileName,
          mimeType
        );

        await FileSystem.writeAsStringAsync(createdUri, fileContent, { encoding });
        feedbackService.showStatus('Success', 'Report saved directly to your selected folder!', { type: 'success' });
        return true;
      } else {
        // iOS provides native save to file options directly through the Sharing Sheet
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(localUri, { mimeType, dialogTitle: 'Save Report' });
          return true;
        } else {
          feedbackService.showError('Error', 'Saving is not available on this device.');
          return false;
        }
      }
    } catch (error: any) {
      feedbackService.showError('Error', `Failed to save file: ${error.message || error}`);
      return false;
    }
  }
};
