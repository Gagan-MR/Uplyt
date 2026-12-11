import React, { useState } from 'react';
import { LabelData, STARTER_TEMPLATES, StarterTemplate } from './engine/sheetPresets';
import { randomSampleForTemplate } from './engine/randomSamples';
import { LandingView } from './components/LandingView';
import { StudioWorkspace } from './components/StudioWorkspace';

export function App() {
  const [activeTemplate, setActiveTemplate] = useState<StarterTemplate | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);

  const handleOpenStudio = (
    template?: StarterTemplate,
    customBrand?: string,
    customData?: Partial<LabelData>,
    printOnOpen = false
  ) => {
    setAutoPrint(printOnOpen);
    const base = template || STARTER_TEMPLATES[0];
    const brand = typeof customBrand === 'string' ? customBrand.trim() : '';
    const overrides: Partial<LabelData> = { ...(customData || {}) };
    if (brand) overrides.brandName = brand;
    if (Object.keys(overrides).length === 0) {
      // No user input: open with the template's deterministic random
      // sample, never the fixed demo identity in defaultData.
      setActiveTemplate({ ...base, defaultData: randomSampleForTemplate(base) });
    } else {
      setActiveTemplate({
        ...base,
        defaultData: { ...base.defaultData, ...overrides },
      });
    }
  };

  if (activeTemplate) {
    return (
      <StudioWorkspace
        initialTemplate={activeTemplate}
        autoPrint={autoPrint}
        onBackHome={() => {
          setAutoPrint(false);
          setActiveTemplate(null);
        }}
      />
    );
  }

  return <LandingView onOpenStudio={handleOpenStudio} />;
}

export default App;