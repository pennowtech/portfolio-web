import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeOptionalParamsNullable } from '../utils/ai/toolSchema.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('makeOptionalParamsNullable allows null only for optional fields without mutating source', () => {
  const source = {
    type: 'object',
    properties: {
      projectKey: { type: 'string' },
      title: { type: 'string' },
      description: { type: 'string' },
      assignee: { type: 'string' },
      storyPoints: { type: 'integer', minimum: 1, maximum: 21 },
      priority: { type: 'string', enum: ['high', 'medium', 'low'] }
    },
    required: ['projectKey', 'title'],
    additionalProperties: false
  };

  const result = makeOptionalParamsNullable(source);

  assert.equal(result.properties.projectKey.type, 'string');
  assert.equal(result.properties.title.type, 'string');
  assert.deepEqual(result.properties.description.type, ['string', 'null']);
  assert.deepEqual(result.properties.assignee.type, ['string', 'null']);
  assert.deepEqual(result.properties.storyPoints.type, ['integer', 'null']);
  assert.equal(result.properties.storyPoints.minimum, 1);
  assert.deepEqual(result.properties.priority.type, ['string', 'null']);
  assert.deepEqual(result.properties.priority.enum, ['high', 'medium', 'low', null]);

  // Original schema must remain untouched for other providers.
  assert.equal(source.properties.assignee.type, 'string');
  assert.deepEqual(source.properties.priority.enum, ['high', 'medium', 'low']);
});

test('makeOptionalParamsNullable recurses into nested arrays of objects', () => {
  const source = {
    type: 'object',
    properties: {
      parentIssueKey: { type: 'string' },
      subtasks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            priority: { type: 'string', enum: ['high', 'low'] }
          },
          required: ['title']
        }
      }
    },
    required: ['parentIssueKey', 'subtasks']
  };

  const result = makeOptionalParamsNullable(source);
  assert.equal(result.properties.subtasks.type, 'array');
  assert.equal(result.properties.subtasks.items.properties.title.type, 'string');
  assert.deepEqual(result.properties.subtasks.items.properties.description.type, ['string', 'null']);
  assert.deepEqual(result.properties.subtasks.items.properties.priority.enum, ['high', 'low', null]);
});

test('aiProviders applies nullableOptionals for groq and update_issue ignores null fields', () => {
  const aiProviders = read('utils/aiProviders.js');
  assert.match(aiProviders, /makeOptionalParamsNullable/);
  assert.match(aiProviders, /nullableOptionals:\s*provider === 'groq'/);

  const issueAiTools = read('utils/issueboard/issueAiTools.js');
  assert.match(issueAiTools, /args\.statusName != null/);
  assert.match(issueAiTools, /args\.title != null/);
  assert.match(issueAiTools, /args\.description != null/);
  assert.match(issueAiTools, /args\.priority != null/);
  assert.match(issueAiTools, /args\.assignee != null/);
});
