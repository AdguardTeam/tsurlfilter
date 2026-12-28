/**
 * @file Form of a modifier value.
 *
 * The form tells where a regexp can start in the value and what can follow it.
 * The structural parser and the code that reads only the rule text use the same
 * list of names.
 */

/**
 * Form of a modifier value.
 */
export enum ModifierValueForm {
    /**
     * One item or items separated by `|`, e.g. `$domain=example.com|/a,b/`.
     */
    Standard = 'standard',

    /**
     * `name` or `name:value`, e.g. `$header=x-name:/a,b/`.
     */
    Header = 'header',

    /**
     * Steps separated by spaces, e.g. `$urlskip=/a,b/ +https`.
     */
    Steps = 'steps',

    /**
     * `/regexp/replacement/flags`, e.g. `$replace=/a,b/c/i`.
     */
    Replace = 'replace',
}

/**
 * Modifiers whose value does not have the standard form.
 */
const FORMS_BY_NAME: Readonly<Record<string, ModifierValueForm>> = {
    header: ModifierValueForm.Header,
    requestheader: ModifierValueForm.Header,
    responseheader: ModifierValueForm.Header,
    urlskip: ModifierValueForm.Steps,
    replace: ModifierValueForm.Replace,
    urltransform: ModifierValueForm.Replace,
    uritransform: ModifierValueForm.Replace,
};

const NAMES = Object.keys(FORMS_BY_NAME);

/**
 * Returns the form of the value of a modifier. Does not allocate.
 *
 * @param source Source text.
 * @param start Start of the modifier name.
 * @param end Exclusive end of the modifier name.
 *
 * @returns Form of the value.
 */
export function getModifierValueForm(source: string, start: number, end: number): ModifierValueForm {
    for (let i = 0; i < NAMES.length; i += 1) {
        const name = NAMES[i];
        if (name.length === end - start && source.startsWith(name, start)) {
            return FORMS_BY_NAME[name];
        }
    }

    return ModifierValueForm.Standard;
}
