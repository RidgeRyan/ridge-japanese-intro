import { query, queryAll } from './dom';
import { toHiragana } from './kana';
import { KEYS, store } from './store';

/** Optional VOICEVOX clips from audio.js; without them the device's Japanese voice is used. */
const CLIPS: Record<string, string> = window.KANA_AUDIO || {};
const HAS_CLIPS = Object.keys(CLIPS).length > 0;
const HAS_SPEECH_SYNTHESIS = 'speechSynthesis' in window;
/** value of the voice menu option for the VOICEVOX clips */
const CLIPS_OPTION = 'voicevox';

let deviceVoices: SpeechSynthesisVoice[] = [];
let deviceVoice: SpeechSynthesisVoice | null = null;
let useClips = store.get(KEYS.voice, CLIPS_OPTION) === CLIPS_OPTION;
let playingClip: HTMLAudioElement | null = null;
let clipQueue: string[] = [];
let volume = Math.min(1, Math.max(0, store.get(KEYS.volume, 50) / 100));
let quizAutoPlay = store.get<boolean>(KEYS.quizAutoPlay, true);
let practiceAutoPlay = store.get<boolean>(KEYS.practiceAutoPlay, true);

/** No clips and no Japanese device voice, so prompts have to show the romaji. */
export function isSilent(): boolean {
  return !useClips && !deviceVoice;
}

/** Prefer the natural-sounding voices that some systems ship. */
function voiceRank(voice: SpeechSynthesisVoice): number {
  if (/natural|neural|online/i.test(voice.name)) return 4;
  if (/google/i.test(voice.name)) return 3;
  if (/premium|enhanced|kyoko|otoya|o-ren|hattori/i.test(voice.name)) return 2;
  return 1;
}

function loadVoices(): void {
  deviceVoices = [];
  try {
    if (HAS_SPEECH_SYNTHESIS) {
      deviceVoices = speechSynthesis
        .getVoices()
        .filter((voice) => /^ja/i.test(voice.lang))
        .sort((first, second) => voiceRank(second) - voiceRank(first));
    }
  } catch {
    /* some browsers throw before voices load */
  }
  const wanted = store.get(KEYS.voice, CLIPS_OPTION);
  deviceVoice = deviceVoices.find((voice) => voice.name === wanted) || deviceVoices[0] || null;

  if (!HAS_CLIPS) {
    useClips = false;
    // hide the VOICEVOX credit when there are no VOICEVOX clips
    for (const credit of queryAll('.vvc')) credit.hidden = true;
  }

  const menu = query<HTMLSelectElement>('#voiceSel');
  const options = deviceVoices.map((voice, index) => {
    const name = voice.name.replace(/[&<>"']/g, '');
    return `<option value="${index}">Device: ${name}${voiceRank(voice) >= 3 ? ' (natural)' : ''}</option>`;
  });
  if (HAS_CLIPS) options.unshift(`<option value="${CLIPS_OPTION}">VOICEVOX:春日部つむぎ (natural)</option>`);
  menu.innerHTML = options.join('');

  if (HAS_CLIPS && (useClips || !deviceVoice)) menu.value = CLIPS_OPTION;
  else menu.value = deviceVoice ? String(deviceVoices.indexOf(deviceVoice)) : '';
  if (!deviceVoice && HAS_CLIPS) useClips = true;

  query('#voiceNote').textContent = '';
  query('#voiceWarn').classList.add('hide');
}

function playClip(kana: string): void {
  try {
    if (playingClip) {
      playingClip.pause();
      playingClip.onended = null;
    }
    playingClip = new Audio(CLIPS[kana]);
    playingClip.volume = volume;
    playingClip.onended = () => {
      const nextKana = clipQueue.shift();
      if (nextKana) playClip(nextKana);
    };
    playingClip.play().catch(() => {});
  } catch {
    /* audio blocked */
  }
}

/** Say a kana (or a short string of kana). */
export function speak(text: string): void {
  const hiragana = toHiragana(text);
  if (useClips) {
    if (HAS_SPEECH_SYNTHESIS) speechSynthesis.cancel();
    if (CLIPS[hiragana]) {
      clipQueue = [];
      playClip(hiragana);
      return;
    }
    // no clip for the whole string: play its kana one after another
    const parts = [...hiragana].filter((character) => CLIPS[character]);
    if (parts.length) {
      clipQueue = parts.slice(1);
      playClip(parts[0]);
      return;
    }
  }
  if (!HAS_SPEECH_SYNTHESIS) return;
  try {
    playingClip?.pause();
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(hiragana);
    utterance.lang = 'ja-JP';
    if (deviceVoice) utterance.voice = deviceVoice;
    utterance.rate = 0.75;
    utterance.volume = volume;
    speechSynthesis.speak(utterance);
  } catch {
    /* speech unavailable */
  }
}

/** Speak at the start of a quiz question, unless auto-play is off. */
export function autoSpeak(kana: string): void {
  if (quizAutoPlay) speak(kana);
}

/** Speak when a kana is picked on the practice page, if that auto-play is on. */
export function practiceSpeak(kana: string): void {
  if (practiceAutoPlay) speak(kana);
}

function setVolume(percent: number): void {
  volume = percent / 100;
  store.set(KEYS.volume, percent);
  for (const slider of queryAll<HTMLInputElement>('.vol')) slider.value = String(percent);
  if (playingClip) playingClip.volume = volume;
}

function setQuizAutoPlay(on: boolean): void {
  quizAutoPlay = on;
  store.set(KEYS.quizAutoPlay, on);
  query<HTMLInputElement>('#noAuto').checked = !on;
  const button = query('#qAuto');
  button.textContent = on ? 'Auto-play: on' : 'Auto-play: off';
  button.setAttribute('aria-pressed', String(on));
}

function setPracticeAutoPlay(on: boolean): void {
  practiceAutoPlay = on;
  store.set(KEYS.practiceAutoPlay, on);
  const button = query('#pAuto');
  button.textContent = on ? 'Auto-play: on' : 'Auto-play: off';
  button.setAttribute('aria-pressed', String(on));
}

export function initSpeech(): void {
  loadVoices();
  if (HAS_SPEECH_SYNTHESIS) speechSynthesis.addEventListener('voiceschanged', loadVoices);

  query('#voiceSel').addEventListener('change', (event) => {
    event.stopPropagation(); // not part of the quiz settings form
    const choice = (event.target as HTMLSelectElement).value;
    if (choice === CLIPS_OPTION) {
      useClips = true;
      store.set(KEYS.voice, CLIPS_OPTION);
    } else {
      const voice = deviceVoices[Number(choice)];
      if (voice) {
        useClips = false;
        deviceVoice = voice;
        store.set(KEYS.voice, voice.name);
      }
    }
    loadVoices();
    speak('か');
  });
  query('#voiceTest').addEventListener('click', () => speak('あいうえお'));

  setVolume(Math.round(volume * 100));
  for (const slider of queryAll<HTMLInputElement>('.vol')) {
    slider.addEventListener('input', (event) => {
      event.stopPropagation();
      setVolume(Number(slider.value));
    });
    slider.addEventListener('change', (event) => {
      event.stopPropagation();
      speak('あ'); // let people hear the new level
    });
  }

  setQuizAutoPlay(quizAutoPlay);
  query('#noAuto').addEventListener('change', (event) => {
    event.stopPropagation();
    setQuizAutoPlay(!(event.target as HTMLInputElement).checked);
  });
  query('#qAuto').addEventListener('click', () => setQuizAutoPlay(!quizAutoPlay));

  setPracticeAutoPlay(practiceAutoPlay);
  query('#pAuto').addEventListener('click', () => setPracticeAutoPlay(!practiceAutoPlay));
}
