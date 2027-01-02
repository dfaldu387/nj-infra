/** The company open in this browser tab. Each tab keeps its own, so two companies can be used side by side. */
const KEY = 'nj-company'
export const openCompany = () => sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY) ?? ''
export function rememberCompany(id: string) { sessionStorage.setItem(KEY, id); localStorage.setItem(KEY, id) }
export function forgetCompany() { sessionStorage.removeItem(KEY); localStorage.removeItem(KEY) }
/** Opens a company, or 'group'. A full page load guarantees nothing from the previous company stays on screen. */
export function switchCompany(id: number | 'group', to = '/erp/business') { rememberCompany(String(id)); window.location.assign(to) }
/** Downloads opened as plain links cannot send a header, so the company goes in the address. */
export const withCompany = (url: string) => `${url}${url.includes('?') ? '&' : '?'}company=${openCompany()}`
