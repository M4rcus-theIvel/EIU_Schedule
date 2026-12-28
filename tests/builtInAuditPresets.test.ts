import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BUILT_IN_AUDIT_PRESETS,
  getBuiltInAuditProgram,
  normalizeCourseCode,
  suggestPresetIdFromStudentId,
} from '../src/registration/builtInAuditPresets.ts';

test('all 4 built-in CIT 180-credit presets satisfy credit totals and have valid prereq refs', () => {
  const expectedIds = [
    'cit-pm-k2023',
    'cit-mmt-net-k2023',
    'cit-mmt-sec-k2023',
    'cit-mmt-iot-k2023',
  ];

  for (const id of expectedIds) {
    const program = getBuiltInAuditProgram(id);
    assert.ok(program, `Missing preset ${id}`);
    assert.equal(program.totalRequiredCredits, 180);
    assert.equal(program.isReferenceOnly, true);

    const blockSum = program.blocks.reduce((sum, bl) => sum + bl.minCredits, 0);
    assert.equal(blockSum, 180, `${id} block sum should equal 180 credits, got ${blockSum}`);

    const seenCodes = new Set<string>();
    for (const bl of program.blocks) {
      for (const row of bl.courses) {
        assert.ok(row.credits > 0, `${id}: ${row.code} has invalid credits`);
        assert.equal(seenCodes.has(row.code), false, `${id}: duplicate course ${row.code}`);
        seenCodes.add(row.code);
      }
    }

    // Ensure PM electives retain Group 1, 2, 3 rule
    if (id === 'cit-pm-k2023') {
      const elec = program.blocks.find((b) => b.id === 'pm-adv-electives');
      assert.ok(elec);
      assert.deepEqual(elec.requiredSubGroups, ['Group 1', 'Group 2', 'Group 3']);
    }

    // Verify coupled `*` sequences exist for LNGS-J / LNGS-K / LNGS-C / MUSI-SEQ
    const seqGroups = new Set(
      program.blocks.flatMap((b) => b.courses.map((c) => c.coupledSequenceGroup).filter(Boolean)),
    );
    assert.ok(seqGroups.has('LNGS-J'));
    assert.ok(seqGroups.has('LNGS-K'));
    assert.ok(seqGroups.has('LNGS-C'));
    assert.ok(seqGroups.has('MUSI-SEQ'));

    // Key hub course CSE 201 must have positive transitiveUnlockCount
    const cse201 = program.blocks
      .flatMap((b) => b.courses)
      .find((c) => c.code === normalizeCourseCode('CSE 201'));
    assert.ok(cse201 && cse201.transitiveUnlockCount >= 5);
  }

  assert.ok(BUILT_IN_AUDIT_PRESETS.some((p) => p.id === 'aao-auto-ctdt'));
  assert.equal(suggestPresetIdFromStudentId('2131200001'), 'aao-auto-ctdt');
  assert.equal(suggestPresetIdFromStudentId('2431200001'), 'cit-pm-k2023');
});
