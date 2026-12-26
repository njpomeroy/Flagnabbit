import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './ui/style.css';
import { render } from 'preact';
import { App } from './ui/app';

// Words on the board are drawn with these fonts, so they have to be ready first.
void Promise.allSettled([document.fonts.load('40px "Bowlby One"'), document.fonts.load('600 20px "Barlow Semi Condensed"')])
  .then(() => render(<App />, document.getElementById('app')!));
