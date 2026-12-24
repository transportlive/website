/**
 * The two forms of the page "join". Plain HTML, posted to the server of the app, which answers with a page of this site.
 *
 * The rules are those of backend-bus, src/modules/contributions/dto.rs: change both. The browser refuses what the server
 * would refuse, so that nobody leaves the page for a mistake. No autocomplete="off" on a field that people fill:
 * a browser then forgets the text when they come back.
 */
import { escape } from './blocks.mjs';

export const formAddress = (config) => `${config.apiUrl}/contributions`;

const GITHUB = '@?(?!.{40})[A-Za-z0-9]+(-[A-Za-z0-9]+)*';
const EMAIL = '.+@.+\\..+';
const NOT_BLANK = '.*\\S.*';

export function createForms({ config, texts, mail, privacyPath }) {
  function field(form, name, t, { hint, isRequired = true, ...attributes } = {}) {
    const id = `${form}-${name}`;
    const all = { id, name, type: 'text', ...attributes, ...(hint ? { 'aria-describedby': `${id}-hint`, title: hint } : {}) };
    const written = Object.entries(all).map(([key, value]) => ` ${key}="${escape(String(value))}"`).join('');
    return `<p class="field"><label for="${id}">${t.fields[name]}${isRequired ? '' : ` <span>${t.optional}</span>`}</label>`
      + `<input${written}${isRequired ? ' required' : ''}>${hint ? `<small id="${id}-hint">${hint}</small>` : ''}</p>`;
  }

  const boxes = (form, name, t) => `<fieldset><legend>${t.fields[name]} <span>${t.optional}</span></legend><ul class="boxes">${Object.entries(t[name])
    .map(([value, label]) => `<li><input type="checkbox" id="${form}-${name}-${value}" name="${name}" value="${value}"><label for="${form}-${name}-${value}">${label}</label></li>`).join('')}</ul></fieldset>`;

  const choice = (form, name, t) => `<p class="field"><label for="${form}-${name}">${t.fields[name]}</label><select id="${form}-${name}" name="${name}" required><option value="">${t.choose}</option>${Object.entries(t[name])
    .map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></p>`;

  const message = (form, t) => `<p class="field"><label for="${form}-message">${t.fields.message}</label><textarea id="${form}-message" name="message" rows="7" maxlength="2000" required aria-describedby="${form}-message-hint"></textarea><small id="${form}-message-hint">${t.messageHint[form]}</small></p>`;

  function fields(form, t) {
    const email = { type: 'email', maxlength: 254, pattern: EMAIL, autocomplete: 'email' };
    return form === 'person'
      ? [
        field(form, 'github', t, { hint: t.githubHint, pattern: GITHUB, maxlength: 40, autocapitalize: 'none', spellcheck: 'false', autocomplete: 'username' }),
        boxes(form, 'wishes', t),
        boxes(form, 'languages', t),
        field(form, 'email', t, { ...email, hint: t.emailHint, isRequired: false }),
        message(form, t),
      ]
      : [
        field(form, 'organisation', t, { maxlength: 120, pattern: NOT_BLANK, autocomplete: 'organization' }),
        choice(form, 'sector', t),
        field(form, 'contact', t, { maxlength: 80, pattern: NOT_BLANK, autocomplete: 'name' }),
        field(form, 'email', t, { ...email, hint: t.workEmailHint }),
        choice(form, 'request', t),
        message(form, t),
      ];
  }

  /** `form`: "person" or "institution". While the form is closed, what to write by e-mail instead. */
  return function render(form, language) {
    const t = texts[language].join;
    if (!config.contributionsOpen) return `<p>${t.closed} ${mail}. ${t.closedList[form]}</p>`;
    return `<form method="post" action="${formAddress(config)}">
<input type="hidden" name="kind" value="${form}"><input type="hidden" name="lang" value="${language}">
${fields(form, t).join('\n')}
<p class="trap" aria-hidden="true"><label for="${form}-leaveEmpty">${t.leaveEmpty}</label><input id="${form}-leaveEmpty" name="leaveEmpty" tabindex="-1" autocomplete="off"></p>
<p class="note">${t.notice} ${mail}. <a href="${privacyPath(language)}#join">${t.noticeLink}</a></p>
<button type="submit">${t.send}</button>
</form>`;
  };
}
