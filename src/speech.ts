import { $, $$ } from './dom';
import { toHira } from './kana';
import { store } from './store';

/** Optional VOICEVOX clips from audio.js; without them the device's Japanese voice is used. */
const AUDIO: Record<string, string> = window.KANA_AUDIO || {};
const HAS_CLIPS = Object.keys(AUDIO).length > 0;
const HAS_TTS = 'speechSynthesis' in window;

let voices: SpeechSynthesisVoice[] = [];
let voice: SpeechSynthesisVoice | null = null;
let useClips = store.get('kq.voice', 'vv') === 'vv';
let playing: HTMLAudioElement | null = null;
let queue: string[] = [];
let volume = Math.min(1, Math.max(0, store.get('kq.vol', 50) / 100));
let quizAutoPlay = store.get<boolean>('kq.noauto', false) !== true;
let practiceAutoPlay = store.get<boolean>('kq.pauto', true) !== false;

/** No clips and no Japanese device voice, so prompts have to show the romaji. */
export const isSilent = (): boolean => !useClips && !voice;

/** Prefer the natural-sounding voices that some systems ship. */
function voiceRank(v: SpeechSynthesisVoice): number {
  if (/natural|neural|online/i.test(v.name)) return 4;
  if (/google/i.test(v.name)) return 3;
  if (/premium|enhanced|kyoko|otoya|o-ren|hattori/i.test(v.name)) return 2;
  return 1;
}

function loadVoices(): void {
  voices = [];
  try {
    if (HAS_TTS) {
      voices = speechSynthesis
        .getVoices()
        .filter((v) => /^ja/i.test(v.lang))
        .sort((a, b) => voiceRank(b) - voiceRank(a));
    }
  } catch {
    /* some browsers throw before voices load */
  }
  const wanted = store.get('kq.voice', 'vv');
  voice = voices.find((v) => v.name === wanted) || voices[0] || null;

  if (!HAS_CLIPS) {
    useClips = false;
    // hide the VOICEVOX credit when there are no VOICEVOX clips
    for (const el of $$('.vvc')) el.hidden = true;
  }

  const select = $<HTMLSelectElement>('#voiceSel');
  const options = voices.map((v, i) => {
    const name = v.name.replace(/[&<>"']/g, '');
    return `<option value="${i}">Device: ${name}${voiceRank(v) >= 3 ? ' (natural)' : ''}</option>`;
  });
  if (HAS_CLIPS) options.unshift('<option value="vv">VOICEVOX:春日部つむぎ (natural)</option>');
  select.innerHTML = options.join('');

  if (HAS_CLIPS && (useClips || !voice)) select.value = 'vv';
  else select.value = voice ? String(voices.indexOf(voice)) : '';
  if (!voice && HAS_CLIPS) useClips = true;

  $('#voiceNote').textContent = '';
  $('#voiceWarn').classList.add('hide');
}

function playClip(kana: string): void {
  try {
    if (playing) {
      playing.pause();
      playing.onended = null;
    }
    playing = new Audio(AUDIO[kana]);
    playing.volume = volume;
    playing.onended = () => {
      const nextKana = queue.shift();
      if (nextKana) playClip(nextKana);
    };
    playing.play().catch(() => {});
  } catch {
    /* audio blocked */
  }
}

/** Say a kana (or a short string of kana). */
export function speak(text: string): void {
  const h = toHira(text);
  if (useClips) {
    if (HAS_TTS) speechSynthesis.cancel();
    if (AUDIO[h]) {
      queue = [];
      playClip(h);
      return;
    }
    // no clip for the whole string: play its kana one after another
    const parts = [...h].filter((c) => AUDIO[c]);
    if (parts.length) {
      queue = parts.slice(1);
      playClip(parts[0]);
      return;
    }
  }
  if (!HAS_TTS) return;
  try {
    playing?.pause();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(h);
    u.lang = 'ja-JP';
    if (voice) u.voice = voice;
    u.rate = 0.75;
    u.volume = volume;
    speechSynthesis.speak(u);
  } catch {
    /* speech unavailable */
  }
}

/** Speak at the start of a quiz question, unless auto-play is off. */
export function autoSpeak(h: string): void {
  if (quizAutoPlay) speak(h);
}

/** Speak when a kana is picked on the practice page, if that auto-play is on. */
export function practiceSpeak(h: string): void {
  if (practiceAutoPlay) speak(h);
}

function setVolume(percent: number): void {
  volume = percent / 100;
  store.set('kq.vol', percent);
  for (const slider of $$<HTMLInputElement>('.vol')) {
    slider.value = String(percent);
    slider.style.setProperty('--v', percent + '%');
  }
  if (playing) playing.volume = volume;
}

function setQuizAutoPlay(on: boolean): void {
  quizAutoPlay = on;
  store.set('kq.noauto', !on);
  $<HTMLInputElement>('#noAuto').checked = !on;
  const button = $('#qAuto');
  button.textContent = on ? 'Auto-play: on' : 'Auto-play: off';
  button.setAttribute('aria-pressed', String(on));
}

function setPracticeAutoPlay(on: boolean): void {
  practiceAutoPlay = on;
  store.set('kq.pauto', on);
  const button = $('#pAuto');
  button.textContent = on ? 'Auto-play: on' : 'Auto-play: off';
  button.setAttribute('aria-pressed', String(on));
}

export function initSpeech(): void {
  loadVoices();
  if (HAS_TTS) speechSynthesis.addEventListener('voiceschanged', loadVoices);

  $('#voiceSel').addEventListener('change', (e) => {
    e.stopPropagation(); // not part of the quiz settings form
    const value = (e.target as HTMLSelectElement).value;
    if (value === 'vv') {
      useClips = true;
      store.set('kq.voice', 'vv');
    } else {
      const v = voices[+value];
      if (v) {
        useClips = false;
        voice = v;
        store.set('kq.voice', v.name);
      }
    }
    loadVoices();
    speak('か');
  });
  $('#voiceTest').addEventListener('click', () => speak('あいうえお'));

  setVolume(Math.round(volume * 100));
  for (const slider of $$<HTMLInputElement>('.vol')) {
    slider.addEventListener('input', (e) => {
      e.stopPropagation();
      setVolume(+slider.value);
    });
    slider.addEventListener('change', (e) => {
      e.stopPropagation();
      speak('あ'); // let people hear the new level
    });
  }

  setQuizAutoPlay(quizAutoPlay);
  $('#noAuto').addEventListener('change', (e) => {
    e.stopPropagation();
    setQuizAutoPlay(!(e.target as HTMLInputElement).checked);
  });
  $('#qAuto').addEventListener('click', () => setQuizAutoPlay(!quizAutoPlay));

  setPracticeAutoPlay(practiceAutoPlay);
  $('#pAuto').addEventListener('click', () => setPracticeAutoPlay(!practiceAutoPlay));
}
