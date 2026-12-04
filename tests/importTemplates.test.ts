import test from 'node:test';
import assert from 'node:assert/strict';
import { matchTemplate, overlap } from '../src/core/importTemplates';
import type { ImportTemplate } from '../src/core/importTemplates';

const t = (name: string, headers: string[]): ImportTemplate => ({ name, delimiter: ';', hasHeader: true, skipLines: 3, headerRows: 2, headers, types: {} });
test('template matching by column names', () => {
  const all = [t('TGA', ['Temperature (°C)', 'Time (min)', 'Mass (mg)', 'DSC (mW)']), t('XRD', ['2theta', 'Intensity'])];
  assert.equal(matchTemplate(all, ['temperature (°C)', 'Time (min)', 'Mass (mg)', 'DSC (mW)', 'Segment'])?.name, 'TGA');
  assert.equal(matchTemplate(all, ['a', 'b']), null);
  assert.equal(overlap(all[1], ['2THETA']), 0.5);
});
