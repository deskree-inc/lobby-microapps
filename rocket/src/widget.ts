// The board widget: a rocket icon. A click anywhere opens the game page.

import { icon } from './icons';

document.querySelector('.mark')!.append(icon('rocket', 28, 1.5));

document.addEventListener('click', () => {
  (window as unknown as { lobby?: { openPage?(): Promise<unknown> } }).lobby?.openPage?.().catch(() => undefined);
});
