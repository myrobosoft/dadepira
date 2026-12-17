import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getState, setState } from '../src/store/store';
import { checkSurveyRow, newProject, saveSurveyRow } from '../src/store/actions';
import type { Table } from '../src/core/types';

const answers = (): Table => ({
  name: 'Answers', pk: [],
  columns: [
    { name: 'Form', type: 'integer', spec: { unique: true, required: true } },
    { name: 'Age', type: 'integer', spec: { min: 0, max: 120 } },
    { name: 'Score', type: 'integer' },
  ],
  rows: [[1, 30, 4]],
});
const rows = () => getState().tables.find((t) => t.name === 'Answers')!.rows;
const setup = (lang: 'en' | 'fa' = 'en') => { newProject(); setState({ lang, hydrated: true, tables: [answers()] }); };

test('a survey form with a repeated unique value or a value out of range is refused', () => {
  setup();
  assert.match(checkSurveyRow('Answers', null, [1, 40, 3]) ?? '', /unique/);
  assert.match(checkSurveyRow('Answers', null, [2, 200, 3]) ?? '', /at most 120/);
  assert.equal(saveSurveyRow('Answers', null, [2, 200, 3]), -1);
  assert.equal(rows().length, 1, 'nothing was added');
});

test('a good form is saved and its row number returned', () => {
  setup();
  assert.equal(checkSurveyRow('Answers', null, [2, 41, 5]), null);
  assert.equal(saveSurveyRow('Answers', null, [2, 41, 5]), 1);
  assert.deepEqual(rows()[1], [2, 41, 5]);
});

test('editing a saved form checks the rules against the other rows only', () => {
  setup();
  saveSurveyRow('Answers', null, [2, 41, 5]);
  assert.equal(checkSurveyRow('Answers', 0, [1, 31, 4]), null, 'the row does not clash with itself');
  assert.match(checkSurveyRow('Answers', 0, [2, 31, 4]) ?? '', /unique/, 'but it may not take another row\'s number');
  assert.equal(saveSurveyRow('Answers', 0, [2, 31, 4]), -1);
  assert.deepEqual(rows()[0], [1, 30, 4]);
});

test('a table without any rules accepts every form, as before', () => {
  newProject();
  setState({ hydrated: true, tables: [{ name: 'Answers', pk: [], columns: [{ name: 'Form', type: 'integer' }, { name: 'Age', type: 'integer' }], rows: [[1, 30]] }] });
  assert.equal(saveSurveyRow('Answers', null, [1, 999]), 1);
  assert.equal(rows().length, 2);
});

test('the reason is written in the current language', () => {
  setup('fa');
  assert.match(checkSurveyRow('Answers', null, [2, 200, 3]) ?? '', /[؀-ۿ]/);
});
