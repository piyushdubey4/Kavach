import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesSource = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8')) as {
  firestore: Record<string, unknown>;
};

describe('Firestore Hardened Security Rules & Dirty-Dozen Invariants', () => {
  it('passes @firebase/eslint-plugin-security-rules with zero warnings or errors', () => {
    const out = execSync('npx eslint firestore.rules', { encoding: 'utf-8' });
    assert.equal(out.trim(), '');
  });

  it('enforces global default-deny catch-all rule', () => {
    assert.match(rulesSource, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const expectedMatches = [
      'match /users/{uid}',
      'match /checks/{checkId}',
      'match /familyLinks/{linkId}',
      'match /familyAlerts/{alertId}',
    ];
    assert.equal(Object.keys(blueprint.firestore).length, expectedMatches.length);
    for (const m of expectedMatches) {
      assert.ok(rulesSource.includes(m), `Missing rules block: ${m}`);
    }
  });

  it('enforces email_verified, strict hasAll/hasOnly blueprints, and server timestamps', () => {
    assert.ok(
      rulesSource.includes('request.auth.token.email_verified == true'),
      'Verified email required for mutations'
    );
    assert.ok(rulesSource.includes('isValidUserProfile(incoming())'));
    assert.ok(rulesSource.includes('isValidScamCheck(incoming())'));
    assert.ok(rulesSource.includes('isValidFamilyLink(incoming())'));
    assert.ok(rulesSource.includes('isValidFamilyAlert(incoming())'));
    assert.ok(rulesSource.includes('incoming().createdAt == request.time'));
    assert.ok(rulesSource.includes('incoming().updatedAt == request.time'));
  });

  it('guards list queries with resource.data owner/participant checks and terminal revoked lock', () => {
    assert.ok(rulesSource.includes('allow list: if isSignedIn() && resource.data.uid == request.auth.uid;'));
    assert.ok(rulesSource.includes("existing().status != 'revoked'"));
    assert.ok(
      rulesSource.includes(
        "get(/databases/$(database)/documents/familyLinks/$(incoming().linkId)).data.status == 'active'"
      )
    );
  });
});
