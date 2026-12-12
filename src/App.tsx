import React, { useEffect, useState } from 'react';
import { LabelData, SHEET_PRESETS, STARTER_TEMPLATES, StarterTemplate } from './engine/sheetPresets';
import { randomSampleForTemplate } from './engine/randomSamples';
import { decodeShareState, readShareParam } from './engine/shareState';
import { LandingView } from './components/LandingView';
import { StudioWorkspace } from './components/StudioWorkspace';
import { CropperView } from './components/CropperView';

export function App() {
  const [activeTemplate, setActiveTemplate] = useState<StarterTemplate | null>(null);
  const [autoPrint, setAutoPrint] = useState(false);
  const [showCropper, setShowCropper] = useState(false);

  // "Open on PC or Phone" restore: read ?s= on load and open that exact
  // sheet (zero login — URL state, not an account). Uploaded artwork is
  // never in the link, so a restored sheet simply has no logo.
  useEffect(() => {
    const param = readShareParam();
    if (!param) return;
    const state = decodeShareState(param);
    if (!state) return;
    const tpl = STARTER_TEMPLATES.find((t) => t.id === state.t);
    if (!tpl) return;
    const sheet = SHEET_PRESETS.find((s) => s.id === state.s);
    const base = { ...tpl.defaultData, ...state.d };
    setActiveTemplate({ ...tpl, defaultData: base, sheetId: sheet ? sheet.id : tpl.sheetId });
  }, []);

  const handleOpenStudio = (
    template?: StarterTemplate,
    customBrand?: string,
    customData?: Partial<LabelData>,
    printOnOpen = false
  ) => {
    setAutoPrint(printOnOpen);
    setShowCropper(false);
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

  if (showCropper) {
    return <CropperView onBackHome={() => setShowCropper(false)} onOpenStudio={handleOpenStudio} />;
  }

  if (activeTemplate) {
    return (
      <StudioWorkspace
        key={activeTemplate.id}
        initialTemplate={activeTemplate}
        autoPrint={autoPrint}
        onBackHome={() => {
          setAutoPrint(false);
          setActiveTemplate(null);
        }}
      />
    );
  }

  return <LandingView onOpenStudio={handleOpenStudio} onOpenCropper={() => setShowCropper(true)} />;
}

export default App;
