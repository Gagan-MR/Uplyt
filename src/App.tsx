import React, { useState } from 'react';
import { STARTER_TEMPLATES, StarterTemplate } from './engine/sheetPresets';
import { LandingView } from './components/LandingView';
import { StudioWorkspace } from './components/StudioWorkspace';

export function App() {
  const [activeTemplate, setActiveTemplate] = useState<StarterTemplate | null>(null);

  const handleOpenStudio = (template?: StarterTemplate, customBrand?: string) => {
    const base = template || STARTER_TEMPLATES[0];
    if (customBrand && customBrand.trim()) {
      setActiveTemplate({
        ...base,
        defaultData: {
          ...base.defaultData,
          brandName: customBrand.trim(),
        },
      });
    } else {
      setActiveTemplate(base);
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