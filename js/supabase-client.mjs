import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';

// Miljön väljs efter webbplatsens adress (3.220). Bara adresserna i PRODUCTION_HOSTS använder produktionen.
// Alla andra (test.ldv.nu, förhandsversioner på pages.dev, lokalt) använder testmiljön.
// Nycklarna är Supabase publika nycklar, som är gjorda för webbläsaren. Behörighet styrs i databasen.
export const LDV_ENVIRONMENTS = {
  test: {name: 'Testmiljö', url: 'https://wtrrdxurgxyvfahhgbsh.supabase.co', key: 'sb_publishable_t1aodVfT9LFzjmaACGhyKw_y_YXEq5c'},
  production: {name: 'Produktion', url: 'https://hoisvaisfeptkdwmdlmg.supabase.co', key: 'sb_publishable_pA_qhdlvQ35sIdix1GEWfA_Vn-b5Pzi'}
};
// Produktionens adresser, bekräftade av Henrik 30 november 2026.
export const PRODUCTION_HOSTS = ['ldv.nu', 'www.ldv.nu'];

export function ldvEnvironment(host = location.hostname) {
  return PRODUCTION_HOSTS.includes(String(host).toLowerCase()) ? 'production' : 'test';
}

export function createLdvClient(options) {
  const env = ldvEnvironment();
  document.documentElement.dataset.ldvEnv = env;
  return createClient(LDV_ENVIRONMENTS[env].url, LDV_ENVIRONMENTS[env].key, options);
}

// Äldre namn, behålls för kompatibilitet.
export const createTestClient = createLdvClient;
