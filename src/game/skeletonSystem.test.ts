import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDamageToBox,
  chooseWeightedBoxIndex,
  computeBoxDamage,
  createSkeletonBoxStates,
  LARGE_BOX_COUNT,
  repairSkeletonBoxes,
  SMALL_BOX_COUNT,
  summarizeSkeleton,
  TITAN_ARMOR_BOX_SPECS,
  TOTAL_BOX_COUNT,
} from './skeletonSystem';

test('each titan skeleton has exactly 25 small boxes and 10 large boxes (35 total)', () => {
  const small = TITAN_ARMOR_BOX_SPECS.filter((b) => b.size === 'small');
  const large = TITAN_ARMOR_BOX_SPECS.filter((b) => b.size === 'large');
  assert.equal(small.length, SMALL_BOX_COUNT);
  assert.equal(small.length, 25);
  assert.equal(large.length, LARGE_BOX_COUNT);
  assert.equal(large.length, 10);
  assert.equal(TITAN_ARMOR_BOX_SPECS.length, TOTAL_BOX_COUNT);
  assert.equal(new Set(TITAN_ARMOR_BOX_SPECS.map((b) => b.id)).size, 35);
});

test('small guns damage small boxes more and large guns damage large boxes more, both damage both', () => {
  const base = 20;
  const smallVsSmall = computeBoxDamage(base, 'small', 'small');
  const smallVsLarge = computeBoxDamage(base, 'small', 'large');
  const largeVsLarge = computeBoxDamage(base, 'large', 'large');
  const largeVsSmall = computeBoxDamage(base, 'large', 'small');

  assert.ok(smallVsSmall > smallVsLarge, 'small gun should deal more damage to small boxes');
  assert.ok(largeVsLarge > largeVsSmall, 'large gun should deal more damage to large boxes');
  assert.ok(smallVsLarge > 0, 'small gun still damages large boxes');
  assert.ok(largeVsSmall > 0, 'large gun still damages small boxes');
  assert.ok(largeVsLarge > smallVsLarge, 'large gun damages large boxes more than small gun does');
  assert.ok(smallVsSmall > largeVsSmall, 'small gun damages small boxes more than large gun does');
});

test('destroying left arm boxes disables main weapon; destroying right arm boxes disables secondary big gun', () => {
  const boxes = createSkeletonBoxStates(120);
  let status = summarizeSkeleton(boxes, 0.55);
  assert.equal(status.leftArmDisabled, false);
  assert.equal(status.rightArmDisabled, false);

  // Break two small left-arm boxes
  const leftSmallIndices = boxes
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.zone === 'leftArm' && b.size === 'small')
    .map(({ i }) => i);

  // First hit chips a fresh armor plate without detaching it immediately
  const chipLeft0 = applyDamageToBox(boxes, leftSmallIndices[0], 100, 'small', 0.55);
  assert.equal(chipLeft0?.detachedNow, false);
  assert.ok(boxes[leftSmallIndices[0]].hp > 0 && boxes[leftSmallIndices[0]].hp < boxes[leftSmallIndices[0]].maxHp);
  // Second hit detaches the chipped box step by step
  const breakLeft0 = applyDamageToBox(boxes, leftSmallIndices[0], 100, 'small', 0.55);
  assert.equal(breakLeft0?.detachedNow, true);

  applyDamageToBox(boxes, leftSmallIndices[1], 100, 'small', 0.55);
  const resLeft = applyDamageToBox(boxes, leftSmallIndices[1], 100, 'small', 0.55);
  assert.equal(resLeft?.detachedNow, true);
  assert.equal(resLeft?.leftArmDisabled, true);
  assert.equal(resLeft?.rightArmDisabled, false);

  // Now chip and break two right-arm boxes
  const rightSmallIndices = boxes
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.zone === 'rightArm' && b.size === 'small')
    .map(({ i }) => i);

  applyDamageToBox(boxes, rightSmallIndices[0], 100, 'small', 0.55);
  applyDamageToBox(boxes, rightSmallIndices[0], 100, 'small', 0.55);
  applyDamageToBox(boxes, rightSmallIndices[1], 100, 'small', 0.55);
  const resRight = applyDamageToBox(boxes, rightSmallIndices[1], 100, 'small', 0.55);
  assert.equal(resRight?.rightArmDisabled, true);
  assert.equal(resRight?.rightArmJustDisabled, true);

  status = summarizeSkeleton(boxes, 0.55);
  assert.equal(status.smallIntact, 21);
  assert.equal(status.largeIntact, 10);
  assert.equal(status.zones.length, 6);
  const leftZone = status.zones.find((z) => z.zone === 'leftArm');
  assert.equal(leftZone?.disabled, true);
  const torsoZone = status.zones.find((z) => z.zone === 'torso');
  assert.equal(torsoZone?.hpPct, 100);

  // Repairing re-attaches boxes
  const restored = repairSkeletonBoxes(boxes, 80, true);
  assert.ok(restored.length >= 1);
});

test('weighted box selection biases toward matching gun/box size while honoring proximity', () => {
  const boxes = createSkeletonBoxStates(120);
  const smallIdx = boxes.findIndex((b) => b.size === 'small');
  const largeIdx = boxes.findIndex((b) => b.size === 'large');
  const dists = boxes.map(() => 99);
  dists[smallIdx] = 2.0;
  dists[largeIdx] = 2.0;

  assert.equal(chooseWeightedBoxIndex(boxes, dists, 'small'), smallIdx);
  assert.equal(chooseWeightedBoxIndex(boxes, dists, 'large'), largeIdx);

  // Direct point-blank hit on the other box wins cleanly
  dists[largeIdx] = 0.4;
  assert.equal(chooseWeightedBoxIndex(boxes, dists, 'small'), largeIdx);
});
