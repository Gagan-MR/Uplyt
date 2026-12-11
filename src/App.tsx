import React, { useState } from 'react';
import { LabelData, STARTER_TEMPLATES, StarterTemplate } from './engine/sheetPresets';
import { LandingView } from './components/LandingView';
import { StudioWorkspace } from './components/StudioWorkspace';

export function App() {
  const [activeTemplate, setActiveTemplate] = useState<StarterTemplate | null>(null);

  const handleOpenStudio = (
    template?: StarterTemplate,
    customBrand?: string,
    customData?: Partial<LabelData>
  ) => {
    const base = template || STARTER_TEMPLATES[0];
    const brand = typeof customBrand === 'string' ? customBrand.trim() : '';
    const overrides: Partial<LabelData> = { ...(customData || {}) };
    if (brand) overrides.brandName = brand;
    if (Object.keys(overrides).length === 0) {
      setActiveTemplate(base);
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
        onBackHome={() => setActiveTemplate(null)}
      />
    );
  }

  return <LandingView onOpenStudio={handleOpenStudio} />;
}

export default App;