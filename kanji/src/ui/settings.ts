import { query, queryAll } from '../dom';
import { changeSettings, settings, type LearningOrder } from '../store';
import type { QuestionKind } from '../types';
import { show } from '../view';

export function initSettings(): void {
  for (const input of queryAll<HTMLInputElement>('input[name=order]')) {
    input.checked = input.value === settings.order;
    input.addEventListener('change', () => changeSettings({ order: input.value as LearningOrder }));
  }
  for (const name of ['newKanjiPerDay', 'earlierPerQuiz'] as const) {
    for (const input of queryAll<HTMLInputElement>(`input[name=${name}]`)) {
      input.checked = Number(input.value) === settings[name];
      input.addEventListener('change', () => changeSettings({ [name]: Number(input.value) }));
    }
  }
  const kinds = queryAll<HTMLInputElement>('input[name=kinds]');
  for (const input of kinds) {
    input.checked = settings.kinds.includes(input.value as QuestionKind);
    input.addEventListener('change', () => {
      const chosen = kinds.filter((other) => other.checked).map((other) => other.value as QuestionKind);
      // a quiz needs at least one kind of question
      if (chosen.length) changeSettings({ kinds: chosen });
      else input.checked = true;
    });
  }
  const showAnswers = query<HTMLInputElement>('#showAnswers');
  showAnswers.checked = settings.showAnswers;
  showAnswers.addEventListener('change', () => changeSettings({ showAnswers: showAnswers.checked }));
  query('nav [data-tab=settings]').addEventListener('click', () => show('settings'));
  query('nav [data-tab=updates]').addEventListener('click', () => show('updates'));
}
