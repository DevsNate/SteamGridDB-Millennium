// The desktop window's Appearance setting (see desktop-window/appearance.ts for what each value does).
import { Dropdown, Field, PanelSection, PanelSectionRow } from '@decky/ui';
import { useEffect, useState } from 'react';
import { type AppearanceMode, appearanceSetting, readAppearance } from '../desktop-window/appearance';
import { onSettingChanged, writeSetting } from './store';

const options: Array<{ data: AppearanceMode; label: string }> = [
  { data: 'default', label: 'Default' },
  { data: 'fluent', label: 'Fluent' },
  { data: 'theme', label: 'Follow Theme' },
];

const descriptions: Record<AppearanceMode, string> = {
  default: 'Big Picture’s own colors.',
  fluent: 'Neutral grays and the Segoe font, to match Fluenty.',
  theme: 'Uses the file your theme provides for this window. With a theme that has none, the window looks like Default.',
};

export const AppearanceSettings = () => {
  const [mode, setMode] = useState(readAppearance);
  useEffect(() => onSettingChanged((key) => {
    if (key === appearanceSetting) setMode(readAppearance());
  }), []);

  return (
    <PanelSection title="Desktop Window">
      <PanelSectionRow>
        <Field label="Appearance" description={descriptions[mode]} childrenLayout="below">
          <Dropdown
            menuLabel="Appearance"
            rgOptions={options}
            selectedOption={mode}
            onChange={(option: { data: AppearanceMode }) => {
              setMode(option.data);
              void writeSetting(appearanceSetting, option.data);
            }}
          />
        </Field>
      </PanelSectionRow>
    </PanelSection>
  );
};
