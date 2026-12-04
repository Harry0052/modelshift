// The demo runs the real engine on the bundle derived from HELM Lite by scripts/fetch-data.mjs.
// The copy is regenerated on every build and never edited by hand.
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('public/data', { recursive: true });
cpSync('../data/bundle/helm-lite.json', 'public/data/helm-lite.json');
console.log('copied data/bundle/helm-lite.json -> public/data/helm-lite.json');
