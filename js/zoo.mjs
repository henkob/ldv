import {mountZooGame} from '../prototypes/zoo-quiz.mjs?v=14';

export function initZoo({c}) {
  const zooMenu = document.getElementById('ldv-menu-zoo');
  window.ldvLoadZoo = mountZooGame(c, document.getElementById('zoo'));
  async function updateZooMenu(session) {
    zooMenu.hidden = true;
    if (!session) return;
    const {data, error} = await c.rpc('ldv_zoo_my_rounds');
    if (error) return;
    zooMenu.hidden = !data?.available;
  }
  c.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => updateZooMenu(session), 0);
  });
  const zooRulesToggle = document.getElementById('zoo-rules-toggle');
  const zooRules = document.getElementById('zoo-rules');
  zooRulesToggle.addEventListener('click', () => {
    const expanded = zooRules.toggleAttribute('data-open');
    zooRules.inert = !expanded;
    zooRulesToggle.setAttribute('aria-expanded', String(expanded));
  });
  return updateZooMenu;
}
