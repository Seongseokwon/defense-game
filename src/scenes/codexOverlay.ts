import { COMBOS, comboProgress, comboVisibility, type Combo, type ComboId, type Ingredients } from '../sim/combinations.ts';
import { STATS } from '../sim/cards.ts';
import type { Meta } from '../save/meta.ts';
import lockUrl from '../../assets/sprites/ui/lock-32.png?url';
import './codexOverlay.css';

const EMBLEMS = import.meta.glob('../../assets/sprites/codex/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const GROUP = { tower: '타워', unit: '유닛', mixed: '혼합' } as const;

export function createCodexOverlay(close: () => void) {
  const dialog = document.createElement('dialog');
  dialog.className = 'codex-dialog';
  dialog.setAttribute('aria-labelledby', 'codex-title');
  dialog.innerHTML = `
    <header class="codex-header">
      <h2 id="codex-title">조합 도감</h2>
      <button type="button" class="codex-close" autofocus>닫기</button>
    </header>
    <p class="codex-error" role="status" hidden>도감 저장을 완료하지 못했습니다.</p>
    <div class="codex-content">
      <div class="codex-grid" aria-label="조합 목록"></div>
      <section class="codex-detail" aria-label="조합 상세" aria-live="polite"></section>
    </div>
  `;
  const header = dialog.querySelector('h2')!;
  const closeButton = dialog.querySelector<HTMLButtonElement>('.codex-close')!;
  const error = dialog.querySelector<HTMLElement>('.codex-error')!;
  const grid = dialog.querySelector<HTMLElement>('.codex-grid')!;
  const detail = dialog.querySelector<HTMLElement>('.codex-detail')!;
  const content = dialog.querySelector<HTMLElement>('.codex-content')!;
  let selected: ComboId | null = null;
  let meta: Meta;
  let ingredients: Ingredients | undefined;

  const renderDetail = (combo?: Combo) => {
    if (!combo) {
      detail.textContent = '엠블럼을 선택하세요.';
      return;
    }
    const group = GROUP[combo.group];
    const found = meta.discoveries[combo.id];
    if (found) {
      const recipe = combo.recipe.map(([key, amount]) => `${STATS[key].name} ${amount}★`).join('\n');
      const date = new Date(found.date).toLocaleDateString('ko-KR');
      detail.textContent = `${combo.name} · ${group}\n\n${recipe}\n\n효과 설계 · ${combo.ability}\n\n첫 발견 ${date} · 웨이브 ${found.wave}`;
    } else if (comboVisibility(combo, ingredients ?? {}, false) === 'hint') {
      detail.textContent = `??? · ${group}\n\n${combo.family} 계열 조합이 가까워졌습니다.`;
    } else {
      detail.textContent = `??? · ${group}\n\n${combo.family} 계열\n미발견`;
    }
  };

  const slots = COMBOS.map((combo) => {
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = 'codex-slot';
    slot.dataset.group = combo.group;
    const emblem = new Image();
    emblem.alt = '';
    emblem.className = 'codex-emblem';
    emblem.src = EMBLEMS[`../../assets/sprites/codex/${combo.id}-64.png`];
    const lock = new Image();
    lock.alt = '';
    lock.className = 'codex-lock';
    lock.src = lockUrl;
    const caption = document.createElement('span');
    slot.append(emblem, lock, caption);
    slot.addEventListener('click', () => {
      selected = combo.id;
      for (const entry of slots) entry.slot.setAttribute('aria-pressed', String(entry.combo.id === selected));
      renderDetail(combo);
      const body = content.getBoundingClientRect();
      const panel = detail.getBoundingClientRect();
      if (panel.bottom > body.bottom) {
        content.scrollTop += panel.height > body.height ? panel.top - body.top : panel.bottom - body.bottom;
      }
    });
    grid.append(slot);
    return { combo, slot, lock, caption };
  });

  closeButton.addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  document.body.append(dialog);

  return {
    show(currentMeta: Meta, currentIngredients: Ingredients | undefined, saveError: boolean) {
      const opening = !dialog.open;
      if (opening) selected = null;
      meta = currentMeta;
      ingredients = currentIngredients;
      header.textContent = `조합 도감 ${COMBOS.filter(({ id }) => meta.discoveries[id]).length}/${COMBOS.length}`;
      error.hidden = !saveError;
      for (const { combo, slot, lock, caption } of slots) {
        const found = !!meta.discoveries[combo.id];
        const visibility = comboVisibility(combo, ingredients ?? {}, found);
        const group = GROUP[combo.group];
        slot.dataset.visibility = visibility;
        slot.setAttribute('aria-pressed', String(combo.id === selected));
        slot.setAttribute('aria-label', found ? `${combo.name} · ${group}` : `${combo.family} 계열 · ${group} · ${visibility === 'hint' ? '힌트' : '미발견'}`);
        lock.hidden = visibility !== 'locked';
        const progress = comboProgress(combo, ingredients ?? {});
        caption.textContent = found ? (ingredients ? `${progress.matched}/${progress.total}★` : combo.name)
          : visibility === 'hint' ? `힌트 · ${group}` : `??? · ${group}`;
      }
      renderDetail(COMBOS.find(({ id }) => id === selected));
      if (opening) {
        dialog.showModal();
        content.scrollTop = 0;
      }
    },
    hide() {
      if (dialog.open) dialog.close();
    },
    destroy() {
      dialog.remove();
    },
  };
}
