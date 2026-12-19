import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {YouTubeSeoView} from '../src/components/YouTubeSeoView';
import {createDefaultYoutubeSeoState} from '../src/utils/englishExport';

test('native documentary metadata draft renders prepared title but no unverified timeline or timed export', () => {
  const state=createDefaultYoutubeSeoState('Historical Doc');
  state.titles[0].title='Prepared historical documentary title';
  state.description='Prepared English description.';
  state.tagsString='history, documentary';
  const html=renderToStaticMarkup(<YouTubeSeoView metadataDraftOnly
    projectName="Synthetic fixture" scriptContext="Neutral fixture narrative, not a user scenario."
    narrativeScenes={[]} loopSlots={[]} externalChaptersTxt="00:07 Fictional timing must not be displayed"
    seoState={state} onNotify={()=>{}}/>);
  assert(html.includes(state.titles[0].title));
  assert(html.includes('CHAPTERS: PENDING VERIFIED MASTER TIMELINE (DRAFT ONLY)'));
  assert(!html.includes('Fictional timing must not be displayed'));
  assert(!html.includes('Construction of the High-Altitude Station'));
  assert(!html.includes('SHORT_9x16_01'));
  assert.match(html,/<textarea[^>]*disabled=""[^>]*placeholder="Ожидает проверенного master-WAV и тайминга"[^>]*><\/textarea>/);
  const buttons=html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)??[];
  for(const label of ['Скачать RELEASE_CARD.md','Скачать output_chapters.txt','Копировать таймкоды (Chapters)','Сформировать конфиг для Shorts (9:16)']){
    const button=buttons.find(b=>b.includes(label));assert(button, label);
    assert.match(button, /^<button\b[^>]*disabled=""/,label);
  }
});
