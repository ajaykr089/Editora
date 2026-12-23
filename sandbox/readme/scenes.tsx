// The README pictures that show a product feature with sample data, not a quoted example.
// /readme/scenes.html?scene=comments (scripts/readme-examples/scenes.mjs drives them and takes the pictures.)
import React from 'react';
import { createRoot } from 'react-dom/client';

const scenes = import.meta.glob('./scenes/*.tsx') as Record<string, () => Promise<{ default: React.ComponentType<{ params: URLSearchParams }> }>>;
const params = new URLSearchParams(location.search);
const load = scenes[`./scenes/${params.get('scene')}.tsx`];
const shot = document.getElementById('shot') as HTMLElement;
if (!load) shot.textContent = `No such scene. Available: ${Object.keys(scenes).join(', ')}`;
else load().then(({ default: Scene }) => createRoot(shot).render(<Scene params={params} />));
