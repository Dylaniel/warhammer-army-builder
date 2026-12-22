import type { ReferenceGuide } from '../../../types/reference';

export const TENTH_REFERENCE: ReferenceGuide = {
  edition: '10th',
  sections: [
    {
      kind: 'text',
      id: 'turn-sequence',
      title: 'Turn Sequence (10th Ed)',
      entries: [
        {
          id: 'command-phase',
          heading: '1. Command Phase:',
          body: "Gain 1 CP. Resolve 'Command phase' rules. Take Battle-shock tests for units below Half-strength.",
        },
        {
          id: 'movement-phase',
          heading: '2. Movement Phase:',
          body: 'Move units (Normal, Advance, Fall Back). Arrive from Reserves.',
        },
        {
          id: 'shooting-phase',
          heading: '3. Shooting Phase:',
          body: 'Select eligible shooters, declare targets, resolve attacks. Cannot shoot if Advance/Fall Back.',
        },
        {
          id: 'charge-phase',
          heading: '4. Charge Phase:',
          body: 'Declare charges (2D6"). Must end within Engagement Range (1").',
        },
        {
          id: 'fight-phase',
          heading: '5. Fight Phase:',
          body: 'Fights First units, then alternating starting with defending player. Pile In (3"), Make Melee Attacks, Consolidate (3").',
        },
      ],
    },
    {
      kind: 'text',
      id: 'attack-sequence',
      title: 'Attack Sequence',
      entries: [
        {
          id: 'hit-roll',
          heading: '1. Hit Roll:',
          body: 'Roll 1D6. Compare to Weapon Skill (WS) or Ballistic Skill (BS). 1 always fails, 6 always hits.',
        },
        {
          id: 'wound-roll',
          heading: '2. Wound Roll:',
          body: 'Compare Strength (S) vs Toughness (T).',
          bullets: ['S >= 2x T: 2+', 'S > T: 3+', 'S = T: 4+', 'S < T: 5+', 'S <= 1/2 T: 6+'],
        },
        {
          id: 'saving-throw',
          heading: '3. Saving Throw:',
          body: 'Target rolls 1D6. Modify by AP. Compare to Save (Sv) or Invulnerable Save. 1 always fails.',
        },
        {
          id: 'inflict-damage',
          heading: '4. Inflict Damage:',
          body: "Subtract Damage (D) from model's Wounds. Damage does not spill over unless Mortal Wounds.",
        },
      ],
    },
    {
      kind: 'text',
      id: 'points-limits',
      title: 'Points & Limits',
      entries: [
        {
          id: 'army-size',
          heading: 'Army Size:',
          body: 'Incursion (1000 pts), Strike Force (2000 pts), Onslaught (3000 pts).',
        },
        {
          id: 'rule-of-3',
          heading: 'Rule of 3:',
          body: 'Max 3 of any unit datasheet, except BATTLELINE or DEDICATED TRANSPORT (max 6).',
        },
        {
          id: 'characters',
          heading: 'Characters:',
          body: 'Only 1 of each EPIC HERO allowed. Units can typically only have one Leader attached.',
        },
        {
          id: 'strategic-reserves',
          heading: 'Strategic Reserves:',
          body: 'Max 25% of points limit. Not allowed turn 1. Destroyed if not deployed by end of turn 3.',
        },
      ],
    },
    {
      kind: 'text',
      id: 'detachments',
      title: 'Detachment Rules Overview',
      entries: [
        {
          id: 'what-is-a-detachment',
          heading: 'What is a Detachment?',
          body: 'Dictates the flavor of your army. Provides a Detachment Rule, Enhancements, and Stratagems.',
        },
        {
          id: 'enhancements',
          heading: 'Enhancements:',
          body: 'Max 3 per army. Cannot be on Epic Heroes. Max 1 per character.',
        },
        {
          id: 'stratagems',
          heading: 'Stratagems:',
          body: '6 per detachment (plus Core Stratagems). Cost 1 or 2 CP to use.',
        },
      ],
      footnote: 'Check your codex for specific Detachment Rules.',
    },
  ],
};
