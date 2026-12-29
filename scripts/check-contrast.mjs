#!/usr/bin/env node
/**
 * WCAG 2.2 Level AA Contrast Audit Script for Share-Expense
 *
 * Validates:
 * - SC 1.4.3 Contrast (Minimum): >= 4.5:1 for normal text, >= 3.0:1 for large text
 * - SC 1.4.11 Non-text Contrast: >= 3.0:1 for interactive UI control boundaries and icons
 * - All exported light & dark semantic pairs in src/utils/theme.ts
 * - All default categoryColors in src/store/useStore.ts (solid cards and 10%/12% tint badges)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  lightThemeCache,
  darkThemeCache,
  DEFAULT_CATEGORY_COLORS,
  DARK_CATEGORY_COLORS,
  getAccessibleCategoryColor,
} from '../src/utils/theme.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function hexToRgb(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    throw new Error(`Invalid 6-digit hex color: ${JSON.stringify(hex)}`);
  }
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function srgbChannelToLinear(channel) {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function compositeOver(fgHex, bgHex, alpha) {
  const [fr, fg, fb] = hexToRgb(fgHex);
  const [br, bg, bb] = hexToRgb(bgHex);
  const r = Math.round(fr * alpha + br * (1 - alpha));
  const g = Math.round(fg * alpha + bg * (1 - alpha));
  const b = Math.round(fb * alpha + bb * (1 - alpha));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function buildThemeChecks(modeName, theme) {
  return [
    // Primary CTA, links, tabs, and surfaces
    { label: `${modeName}: onPrimary on primary (CTA text)`, fg: theme.onPrimary, bg: theme.primary, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: primary on surface (active tab/link)`, fg: theme.primary, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: primary on background`, fg: theme.primary, bg: theme.background, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: onPrimarySurface on primarySurface`, fg: theme.onPrimarySurface, bg: theme.primarySurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: primary on primarySurface (border/icon)`, fg: theme.primary, bg: theme.primarySurface, min: 3.0, sc: '1.4.11' },

    // Error
    { label: `${modeName}: onError on error`, fg: theme.onError, bg: theme.error, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: error on surface`, fg: theme.error, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: onErrorSurface on errorSurface`, fg: theme.onErrorSurface, bg: theme.errorSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: error on errorSurface (border/icon)`, fg: theme.error, bg: theme.errorSurface, min: 3.0, sc: '1.4.11' },

    // Warning
    { label: `${modeName}: onWarning on warning`, fg: theme.onWarning, bg: theme.warning, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: warning on surface`, fg: theme.warning, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: onWarningSurface on warningSurface`, fg: theme.onWarningSurface, bg: theme.warningSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: warning on warningSurface (border/icon)`, fg: theme.warning, bg: theme.warningSurface, min: 3.0, sc: '1.4.11' },

    // Info
    { label: `${modeName}: onInfo on info`, fg: theme.onInfo, bg: theme.info, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: info on surface`, fg: theme.info, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: onInfoSurface on infoSurface`, fg: theme.onInfoSurface, bg: theme.infoSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: info on infoSurface (border/icon)`, fg: theme.info, bg: theme.infoSurface, min: 3.0, sc: '1.4.11' },

    // Toast body & close button on all 4 semantic surfaces
    { label: `${modeName}: textPrimary on primarySurface (toast body)`, fg: theme.textPrimary, bg: theme.primarySurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textPrimary on errorSurface (toast body)`, fg: theme.textPrimary, bg: theme.errorSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textPrimary on warningSurface (toast body)`, fg: theme.textPrimary, bg: theme.warningSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textPrimary on infoSurface (toast body)`, fg: theme.textPrimary, bg: theme.infoSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textSecondary on primarySurface (toast/sub)`, fg: theme.textSecondary, bg: theme.primarySurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textSecondary on errorSurface (toast/sub)`, fg: theme.textSecondary, bg: theme.errorSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textSecondary on warningSurface (toast/sub)`, fg: theme.textSecondary, bg: theme.warningSurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textSecondary on infoSurface (toast/sub)`, fg: theme.textSecondary, bg: theme.infoSurface, min: 4.5, sc: '1.4.3' },

    // Cross-surface wallet sub-metrics (DashboardTab)
    { label: `${modeName}: error on primarySurface (wallet spent)`, fg: theme.error, bg: theme.primarySurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: onWarningSurface on primarySurface (wallet left)`, fg: theme.onWarningSurface, bg: theme.primarySurface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: error on warningSurface (collective spent)`, fg: theme.error, bg: theme.warningSurface, min: 4.5, sc: '1.4.3' },

    // Base text hierarchy
    { label: `${modeName}: textPrimary on surface`, fg: theme.textPrimary, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textPrimary on background`, fg: theme.textPrimary, bg: theme.background, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textPrimary on inputBg`, fg: theme.textPrimary, bg: theme.inputBg, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textSecondary on surface`, fg: theme.textSecondary, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textSecondary on background`, fg: theme.textSecondary, bg: theme.background, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textMuted on surface (inactive tab/placeholder)`, fg: theme.textMuted, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textMuted on background`, fg: theme.textMuted, bg: theme.background, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textMuted on inputBg (placeholder)`, fg: theme.textMuted, bg: theme.inputBg, min: 4.5, sc: '1.4.3' },

    // Deprecated aliases
    { label: `${modeName}: primaryDark on primaryLight (legacy alias)`, fg: theme.primaryDark, bg: theme.primaryLight, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: textTertiary on surface (legacy alias)`, fg: theme.textTertiary, bg: theme.surface, min: 4.5, sc: '1.4.3' },

    // Interactive UI control boundaries (SC 1.4.11 non-text contrast >= 3.0:1).
    // Decorative card outlines (`border`) and structural dividers (`divider`) are intentionally
    // exempt under WCAG 2.2 SC 1.4.11 so cards and lists retain a smooth, subtle appearance.
    { label: `${modeName}: inputBorder on surface`, fg: theme.inputBorder, bg: theme.surface, min: 3.0, sc: '1.4.11' },
    { label: `${modeName}: inputBorder on background`, fg: theme.inputBorder, bg: theme.background, min: 3.0, sc: '1.4.11' },
    { label: `${modeName}: inputBorder on inputBg`, fg: theme.inputBorder, bg: theme.inputBg, min: 3.0, sc: '1.4.11' },
    { label: `${modeName}: borderStrong on surface`, fg: theme.borderStrong, bg: theme.surface, min: 3.0, sc: '1.4.11' },
    { label: `${modeName}: borderStrong on background`, fg: theme.borderStrong, bg: theme.background, min: 3.0, sc: '1.4.11' },
    { label: `${modeName}: borderStrong on inputBg`, fg: theme.borderStrong, bg: theme.inputBg, min: 3.0, sc: '1.4.11' },

    // Brand CTA buttons
    { label: `${modeName}: onBrandWhatsApp on brandWhatsApp`, fg: theme.onBrandWhatsApp, bg: theme.brandWhatsApp, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: onBrandGoogle on brandGoogle`, fg: theme.onBrandGoogle, bg: theme.brandGoogle, min: 4.5, sc: '1.4.3' },

    // Financial semantic pairs
    { label: `${modeName}: financial.walletDeposit on surface`, fg: theme.financial.walletDeposit, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.walletDeposit on walletDepositLight`, fg: theme.financial.walletDeposit, bg: theme.financial.walletDepositLight, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.spent on surface`, fg: theme.financial.spent, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.spent on spentLight`, fg: theme.financial.spent, bg: theme.financial.spentLight, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.calculatedShare on surface`, fg: theme.financial.calculatedShare, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.calculatedShare on calculatedShareLight`, fg: theme.financial.calculatedShare, bg: theme.financial.calculatedShareLight, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.walletLeft on surface`, fg: theme.financial.walletLeft, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.walletLeft on walletLeftLight`, fg: theme.financial.walletLeft, bg: theme.financial.walletLeftLight, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.deficit on surface`, fg: theme.financial.deficit, bg: theme.surface, min: 4.5, sc: '1.4.3' },
    { label: `${modeName}: financial.deficit on deficitLight`, fg: theme.financial.deficit, bg: theme.financial.deficitLight, min: 4.5, sc: '1.4.3' },
  ];
}

function buildCategoryChecks() {
  const checks = [];
  const storeSource = fs.readFileSync(path.join(repoRoot, 'src/store/useStore.ts'), 'utf8');

  // Verify useStore.ts wires default categoryColors to DEFAULT_CATEGORY_COLORS (or literal hexes)
  for (const catKey of ['breakfast', 'lunch', 'dinner', 'utility']) {
    const literalMatch = storeSource.match(new RegExp(`${catKey}:\\s*'(#(?:[0-9a-fA-F]{6}))'`));
    const storeColor = literalMatch ? literalMatch[1] : DEFAULT_CATEGORY_COLORS[catKey];

    const lightColor = getAccessibleCategoryColor(catKey, storeColor, false);
    const darkColor = getAccessibleCategoryColor(catKey, storeColor, true);

    checks.push(
      { label: `Light category[${catKey}] on card surface`, fg: lightColor, bg: lightThemeCache.surface, min: 4.5, sc: '1.4.3' },
      { label: `Light category[${catKey}] on 10% tint badge (1A)`, fg: lightColor, bg: compositeOver(lightColor, lightThemeCache.surface, 0x1a / 255), min: 4.5, sc: '1.4.3' },
      { label: `Light category[${catKey}] icon on 12% tint circle (1F)`, fg: lightColor, bg: compositeOver(lightColor, lightThemeCache.surface, 0x1f / 255), min: 3.0, sc: '1.4.11' },
      { label: `Dark category[${catKey}] on card surface`, fg: darkColor, bg: darkThemeCache.surface, min: 4.5, sc: '1.4.3' },
      { label: `Dark category[${catKey}] on 10% tint badge (1A)`, fg: darkColor, bg: compositeOver(darkColor, darkThemeCache.surface, 0x1a / 255), min: 4.5, sc: '1.4.3' },
      { label: `Dark category[${catKey}] icon on 12% tint circle (1F)`, fg: darkColor, bg: compositeOver(darkColor, darkThemeCache.surface, 0x1f / 255), min: 3.0, sc: '1.4.11' }
    );
  }

  return checks;
}

const allChecks = [
  ...buildThemeChecks('Light', lightThemeCache),
  ...buildThemeChecks('Dark', darkThemeCache),
  ...buildCategoryChecks(),
];

let failures = 0;
for (const check of allChecks) {
  const ratio = contrastRatio(check.fg, check.bg);
  const passed = ratio >= check.min;
  if (!passed) failures++;
  const status = passed ? 'PASS' : 'FAIL';
  console.log(
    `[${status}] ${ratio.toFixed(2).padStart(5)}:1 (min ${check.min.toFixed(1)}:1, SC ${check.sc}) | ${check.fg} on ${check.bg} | ${check.label}`
  );
}

console.log(`\nAudited ${allChecks.length} color pairs: ${allChecks.length - failures} passed, ${failures} failed.`);

if (failures > 0) {
  process.exit(1);
}
