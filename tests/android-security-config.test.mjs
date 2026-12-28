import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

test('main AndroidManifest.xml disables backups with tools:replace', () => {
  const manifest = readRepoFile('android/app/src/main/AndroidManifest.xml');
  const applicationTagMatch = manifest.match(/<application\b[^>]*>/);
  assert.ok(applicationTagMatch, 'Expected <application> tag in main AndroidManifest.xml');

  const applicationTag = applicationTagMatch[0];
  assert.match(
    applicationTag,
    /\bandroid:allowBackup="false"/,
    'Expected android:allowBackup="false" on <application>'
  );
  assert.doesNotMatch(
    applicationTag,
    /\bandroid:allowBackup="true"/,
    'Did not expect android:allowBackup="true" on <application>'
  );
  assert.match(
    applicationTag,
    /\btools:replace="[^"]*\bandroid:allowBackup\b[^"]*"/,
    'Expected tools:replace to include android:allowBackup on <application>'
  );
});

test('main AndroidManifest.xml omits unused high-risk permissions', () => {
  const manifest = readRepoFile('android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(
    manifest,
    /android\.permission\.RECORD_AUDIO/,
    'RECORD_AUDIO must not be declared in main AndroidManifest.xml'
  );
  assert.doesNotMatch(
    manifest,
    /android\.permission\.SYSTEM_ALERT_WINDOW/,
    'SYSTEM_ALERT_WINDOW must not be declared in main AndroidManifest.xml'
  );
});

test('debug Android manifests retain SYSTEM_ALERT_WINDOW for dev overlays', () => {
  for (const manifestPath of [
    'android/app/src/debug/AndroidManifest.xml',
    'android/app/src/debugOptimized/AndroidManifest.xml',
  ]) {
    const manifest = readRepoFile(manifestPath);
    assert.match(
      manifest,
      /android\.permission\.SYSTEM_ALERT_WINDOW/,
      `Expected SYSTEM_ALERT_WINDOW to remain in ${manifestPath}`
    );
  }
});

test('app.json blocks RECORD_AUDIO and SYSTEM_ALERT_WINDOW for expo prebuild', () => {
  const appConfig = JSON.parse(readRepoFile('app.json'));
  const blockedPermissions = appConfig?.expo?.android?.blockedPermissions;
  assert.ok(
    Array.isArray(blockedPermissions),
    'Expected expo.android.blockedPermissions to be an array in app.json'
  );
  assert.ok(
    blockedPermissions.includes('android.permission.RECORD_AUDIO'),
    'Expected android.permission.RECORD_AUDIO in expo.android.blockedPermissions'
  );
  assert.ok(
    blockedPermissions.includes('android.permission.SYSTEM_ALERT_WINDOW'),
    'Expected android.permission.SYSTEM_ALERT_WINDOW in expo.android.blockedPermissions'
  );
});

test('android/gradle.properties disables EX_DEV_CLIENT_NETWORK_INSPECTOR', () => {
  const gradleProperties = readRepoFile('android/gradle.properties');
  const activeLines = gradleProperties
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  assert.ok(
    activeLines.includes('EX_DEV_CLIENT_NETWORK_INSPECTOR=false'),
    'Expected EX_DEV_CLIENT_NETWORK_INSPECTOR=false in android/gradle.properties'
  );
  assert.ok(
    !activeLines.includes('EX_DEV_CLIENT_NETWORK_INSPECTOR=true'),
    'Did not expect EX_DEV_CLIENT_NETWORK_INSPECTOR=true in android/gradle.properties'
  );
});
