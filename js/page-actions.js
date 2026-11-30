document.addEventListener('click', event => { const trigger = event.target.closest('[data-ldv-show]'); if (trigger) window.show?.(trigger.dataset.ldvShow); });
