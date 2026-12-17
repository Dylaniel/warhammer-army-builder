import React from 'react';
import type { ModelGroupWargearView, WargearAction } from '../utils/wargearSelection';
import WargearGroupBlock from './WargearGroupBlock';

interface WargearModelGroupBlockProps {
  view: ModelGroupWargearView;
  onChange: (modelGroupId: string, optionId: string, action: WargearAction) => void;
}

/** One model group with models and something to choose: its carried loadout, then its choice groups. */
export default function WargearModelGroupBlock({ view, onChange }: WargearModelGroupBlockProps) {
  return (
    <section className="space-y-2">
      <h3 className="font-bold text-sm text-white">
        {view.name} <span className="text-xs font-normal text-gray-400">x{view.models}</span>
      </h3>
      {view.defaultWargear.length > 0 && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-gray-400">Default Wargear</div>
          <p className="text-xs text-gray-300">{view.defaultWargear.join(', ')}</p>
        </div>
      )}
      {view.groups.map((group) => (
        <WargearGroupBlock
          key={group.id}
          group={group}
          onChange={(optionId, action) => onChange(view.id, optionId, action)}
        />
      ))}
    </section>
  );
}
